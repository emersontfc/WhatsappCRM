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
  const digestLines: string[] = [];
  let emailsSent = 0;
  let matchedUsers = 0;

  for (const u of users as any[]) {
    if (u.role === "admin" || u.role === "superadmin") continue;
    const planKey = String(u.plan || "free").trim().toLowerCase();
    if (!u.expires_at || planKey === "free" || planKey === "gratuito") continue;

    const daysLeft = diffDaysInMaputo(String(u.expires_at), now);
    if (daysLeft === null || !TARGET_STAGES.has(daysLeft)) continue;

    matchedUsers++;
    const planName = labelPlan(u.plan);
    const expiresLabel = formatExpiryLabel(String(u.expires_at));
    const displayName = String(u.name || "").trim() || "Cliente";

    const stageLabel =
      daysLeft < 0
        ? "expirou ontem"
        : daysLeft === 0
          ? "expira HOJE"
          : daysLeft === 1
            ? "expira amanhã"
            : `expira em ${daysLeft} dias`;

    digestLines.push(`• ${displayName} (${planName}) — *${stageLabel}* (${expiresLabel})`);

    const dedupKey = `${u.id}:${daysLeft}:${local.dateKey}`;
    if (!options.force && sentNotices.has(dedupKey)) continue;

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
      }
    }
  }

  let adminNotified = false;
  if (digestLines.length > 0 && (options.force || lastAdminSummaryDate !== local.dateKey)) {
    const summaryText = [
      `📅 *Alertas de Expiração de Planos (${local.dateKey})*`,
      "",
      ...digestLines,
      "",
      `Emails de aviso enviados: ${emailsSent}`,
      "— _AgentX 2.0_",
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
    }

    if (adminNotified) {
      lastAdminSummaryDate = local.dateKey;
      console.log(`[PlanExpiry] Admin WhatsApp summary sent (${digestLines.length} contas).`);
    }
  }

  return { emailsSent, adminNotified, matchedUsers };
}

export function startPlanExpiryScheduler() {
  // Check every 15 minutes (sends at most once per day at/after 09:00 Africa/Maputo)
  const timer = setInterval(() => {
    void processPlanExpiryAlerts().catch((err) =>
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
