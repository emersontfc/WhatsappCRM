import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { sendPlanExpiryEmail } from "./emailService.ts";
import { getLocalParts } from "./nicheReports.ts";

const TZ = "Africa/Maputo";
const TARGET_STAGES = new Set([7, 3, 1, 0, -1]);

const sentNotices = new Set<string>();
let lastAdminSummaryDate = "";

const PLAN_LABELS: Record<string, string> = {
  essential: "Essencial",
  starter: "Essencial",
  growth: "Crescimento",
  pro: "Crescimento",
  team: "Pacote Coletivo",
  premium: "Pacote Coletivo",
  enterprise: "Enterprise",
};

function labelPlan(raw?: string | null): string {
  const key = String(raw || "").trim().toLowerCase();
  return PLAN_LABELS[key] || (raw ? String(raw) : "Plano Pago");
}

function diffDaysInMaputo(expiresAtIso: string, now: Date): number | null {
  const exp = new Date(expiresAtIso);
  if (Number.isNaN(exp.getTime())) return null;
  const nowParts = getLocalParts(now, TZ);
  const expParts = getLocalParts(exp, TZ);
  const nowDayUtc = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
  const expDayUtc = Date.UTC(expParts.year, expParts.month - 1, expParts.day);
  return Math.round((expDayUtc - nowDayUtc) / (24 * 60 * 60 * 1000));
}

function formatExpiryLabel(expiresAtIso: string): string {
  try {
    return new Intl.DateTimeFormat("pt-MZ", {
      timeZone: TZ,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(expiresAtIso));
  } catch {
    return expiresAtIso;
  }
}

function parseAdminPhones(raw: unknown, fallbackPhone?: unknown): string[] {
  const set = new Set<string>();
  if (Array.isArray(raw)) {
    for (const p of raw) {
      const n = normalizeContactPhone(String(p || ""));
      if (n) set.add(n);
    }
  } else if (typeof raw === "string" && raw.trim()) {
    for (const p of raw.split(",")) {
      const n = normalizeContactPhone(p.trim());
      if (n) set.add(n);
    }
  }
  if (set.size === 0 && fallbackPhone) {
    const n = normalizeContactPhone(String(fallbackPhone));
    if (n) set.add(n);
  }
  return [...set];
}

async function hasLoggedToday(category: string, key: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("logs")
    .select("id")
    .eq("category", category)
    .eq("message", key)
    .limit(1)
    .maybeSingle();
  return Boolean(data?.id);
}

async function markLoggedToday(userId: string, category: string, key: string, details: Record<string, any> = {}): Promise<void> {
  try {
    await supabaseAdmin.from("logs").insert({
      user_id: userId,
      level: "info",
      source: "backend",
      category,
      message: key,
      details,
    });
  } catch {}
}

export async function autoDowngradeExpiredUsers(): Promise<number> {
  if (!supabaseAdmin) return 0;
  const nowIso = new Date().toISOString();
  const { data: users, error } = await supabaseAdmin
    .from("users")
    .select("id, role, plan, expires_at")
    .not("expires_at", "is", null)
    .lt("expires_at", nowIso);

  if (error || !users?.length) return 0;

  let downgraded = 0;
  for (const u of users as Array<{ id?: string; role?: string; plan?: string; expires_at?: string | null }>) {
    if (!u.id || u.role === "admin" || u.role === "superadmin") continue;
    const planKey = String(u.plan || "free").trim().toLowerCase();
    if (planKey === "free" || planKey === "gratuito") continue;

    try {
      const uid = String(u.id);
      await Promise.all([
        supabaseAdmin
          .from("users")
          .update({ plan: "free", expires_at: null })
          .eq("id", uid),
        supabaseAdmin
          .from("subscriptions")
          .update({ plan: "free", end_date: null, status: "expired" })
          .eq("user_id", uid),
        supabaseAdmin
          .from("organizations")
          .update({
            plan: "individual",
            billing_tier: "free",
            max_agents: 1,
            max_whatsapp_sessions: 1,
            monthly_ai_limit: 100,
            feature_overrides: {},
            updated_at: nowIso,
          })
          .eq("owner_user_id", uid),
      ]);
      await supabaseAdmin.from("logs").insert({
        user_id: uid,
        level: "info",
        category: "plan_auto_downgrade",
        message: `Plano "${planKey}" expirado — conta revertida automaticamente para Gratuito.`,
        metadata: { previous_plan: planKey, expired_at: u.expires_at },
      });
      downgraded++;
      console.log(`[PlanExpiry] Auto-downgraded expired user ${uid} (${planKey} -> free)`);
    } catch (err: any) {
      console.warn(`[PlanExpiry] Auto-downgrade failed for user ${u.id}:`, err?.message || err);
    }
  }
  return downgraded;
}

export async function processPlanExpiryAlerts(options: { force?: boolean } = {}): Promise<{
  emailsSent: number;
  adminNotified: boolean;
  matchedUsers: number;
}> {
  if (!supabaseAdmin) return { emailsSent: 0, adminNotified: false, matchedUsers: 0 };

  const now = new Date();
  const local = getLocalParts(now, TZ);

  // Only send automatically once per day starting at 09:00 Maputo time
  if (!options.force && local.hour < 9) {
    return { emailsSent: 0, adminNotified: false, matchedUsers: 0 };
  }

  const { data: users, error } = await supabaseAdmin
    .from("users")
    .select("id, email, name, role, plan, expires_at, admin_phones, phone");

  if (error || !users?.length) {
    if (error) console.warn("[PlanExpiry] Failed to read users:", error.message);
    return { emailsSent: 0, adminNotified: false, matchedUsers: 0 };
  }

  const admins = (users as any[]).filter((u) => u.role === "admin" || u.role === "superadmin");
  const matched: Array<{ name: string; planName: string; daysLeft: number; expiresLabel: string }> = [];
  const counts = { expired: 0, today: 0, tomorrow: 0, d3: 0, d7: 0 };
  let emailsSent = 0;

  for (const u of users as any[]) {
    if (u.role === "admin" || u.role === "superadmin") continue;
    const planKey = String(u.plan || "free").trim().toLowerCase();
    if (!u.expires_at || planKey === "free" || planKey === "gratuito") continue;

    const daysLeft = diffDaysInMaputo(String(u.expires_at), now);
    if (daysLeft === null || !TARGET_STAGES.has(daysLeft)) continue;

    const planName = labelPlan(u.plan);
    const expiresLabel = formatExpiryLabel(String(u.expires_at));
    const displayName = String(u.name || "").trim() || "Cliente";

    matched.push({ name: displayName, planName, daysLeft, expiresLabel });
    if (daysLeft < 0) counts.expired++;
    else if (daysLeft === 0) counts.today++;
    else if (daysLeft === 1) counts.tomorrow++;
    else if (daysLeft === 3) counts.d3++;
    else if (daysLeft === 7) counts.d7++;

    // Persistent DB dedup (survives Docker rebuilds & restarts!)
    const dedupKey = `plan_expiry:${u.id}:${daysLeft}:${local.dateKey}`;
    if (!options.force && (sentNotices.has(dedupKey) || await hasLoggedToday("plan_expiry_email", dedupKey))) {
      sentNotices.add(dedupKey);
      continue;
    }

    let email = typeof u.email === "string" && u.email.trim() ? u.email.trim() : null;
    if (!email) {
      try {
        const { data: authData } = await supabaseAdmin.auth.admin.getUserById(String(u.id));
        if (authData?.user?.email) email = String(authData.user.email).trim();
      } catch {}
    }

    if (email) {
      const ok = await sendPlanExpiryEmail({
        to: email,
        name: u.name ? String(u.name) : undefined,
        planName,
        daysLeft,
        expiresAtLabel: expiresLabel,
      });
      if (ok) {
        emailsSent++;
        sentNotices.add(dedupKey);
        await markLoggedToday(String(u.id), "plan_expiry_email", dedupKey, { daysLeft, plan: planName });
      }
    }
  }

  let adminNotified = false;
  const adminKey = `plan_expiry_admin:${local.dateKey}`;
  const alreadyNotifiedAdmin =
    !options.force &&
    (lastAdminSummaryDate === local.dateKey || await hasLoggedToday("plan_expiry_admin_summary", adminKey));

  if (matched.length > 0 && !alreadyNotifiedAdmin) {
    // Compact, scalable format even with 1,000+ clients
    matched.sort((a, b) => a.daysLeft - b.daysLeft);
    const statParts: string[] = [];
    if (counts.today) statParts.push(`Hoje: *${counts.today}*`);
    if (counts.tomorrow) statParts.push(`Amanhã: *${counts.tomorrow}*`);
    if (counts.d3) statParts.push(`3 dias: *${counts.d3}*`);
    if (counts.d7) statParts.push(`7 dias: *${counts.d7}*`);
    if (counts.expired) statParts.push(`Expirados ontem: *${counts.expired}*`);

    const topLines = matched.slice(0, 5).map((m) => {
      const lbl =
        m.daysLeft < 0 ? "expirou ontem" : m.daysLeft === 0 ? "expira hoje" : m.daysLeft === 1 ? "amanhã" : `em ${m.daysLeft}d`;
      return `• ${m.name} (${m.planName}) — ${lbl}`;
    });
    if (matched.length > 5) {
      topLines.push(`• _… e mais ${matched.length - 5} conta(s)_`);
    }

    const appUrl = (process.env.APP_URL || "https://agentx.kazix.site").replace(/\/+$/, "");
    const summaryText = [
      `📅 *Resumo de Expirações — ${local.dateKey}*`,
      statParts.join(" · "),
      "",
      ...topLines,
      "",
      `Emails enviados hoje: ${emailsSent}`,
      `Painel: ${appUrl}/admin/plans`,
    ].join("\n");

    for (const admin of admins) {
      const adminId = String(admin.id);
      if (whatsappManager.getSession(adminId)?.status !== "connected") continue;
      const phones = parseAdminPhones(admin.admin_phones, admin.phone);
      for (const phone of phones) {
        try {
          await whatsappManager.sendMessage(adminId, `${phone}@s.whatsapp.net`, summaryText);
          adminNotified = true;
        } catch (err) {
          console.warn("[PlanExpiry] Admin WhatsApp alert failed:", (err as Error)?.message || err);
        }
      }
      if (adminNotified) {
        lastAdminSummaryDate = local.dateKey;
        await markLoggedToday(adminId, "plan_expiry_admin_summary", adminKey, { matched: matched.length, emailsSent });
        console.log(`[PlanExpiry] Admin WhatsApp summary sent (${matched.length} contas).`);
        break;
      }
    }
  }

  return { emailsSent, adminNotified, matchedUsers: matched.length };
}

export function startPlanExpiryScheduler() {
  // Check every 15 minutes (sends at most once per day at/after 09:00 Africa/Maputo)
  const timer = setInterval(() => {
    void autoDowngradeExpiredUsers()
      .then(() => processPlanExpiryAlerts())
      .catch((err) =>
        console.warn("[PlanExpiry] Scheduler error:", (err as Error)?.message || err)
      );
  }, 15 * 60_000);
  if (typeof timer.unref === "function") timer.unref();
  console.log("[PlanExpiry] Monitor diário de expiração de planos ativo (09:00 Africa/Maputo).");
  return {
    stop() {
      clearInterval(timer);
    },
  };
}
