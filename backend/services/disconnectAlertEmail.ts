import { supabaseAdmin } from "../supabaseAdmin.ts";
import { renderAgentXEmail, sendResendEmail } from "./emailService.ts";

const COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours per disconnect incident
const lastSentAt = new Map<string, number>();

export function clearDisconnectAlert(userId: string): void {
  lastSentAt.delete(userId);
}

export async function notifyWhatsAppDisconnected(userId: string, statusLabel = "disconnected"): Promise<boolean> {
  const now = Date.now();
  const prev = lastSentAt.get(userId);
  if (prev && now - prev < COOLDOWN_MS) {
    console.log(`[DisconnectAlert] Skipped (cooldown ativo) for user ${userId}`);
    return false;
  }

  let email: string | null = null;
  let displayName = "";

  const { data: userRow, error } = await supabaseAdmin
    .from("users")
    .select("email, name")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.warn("[DisconnectAlert] Error querying public.users:", error.message);
  }
  if (userRow?.email) {
    email = String(userRow.email).trim();
    displayName = userRow.name ? String(userRow.name).trim() : "";
  }

  // Fallback to auth.users in case public.users lacks email
  if (!email) {
    try {
      const { data: authData } = await supabaseAdmin.auth.admin.getUserById(userId);
      if (authData?.user?.email) {
        email = String(authData.user.email).trim();
        displayName = displayName || String((authData.user.user_metadata as any)?.name || "").trim();
      }
    } catch (authErr) {
      console.warn("[DisconnectAlert] auth.admin.getUserById failed:", (authErr as Error)?.message || authErr);
    }
  }

  if (!email) {
    console.warn(`[DisconnectAlert] No email found for user ${userId} — skipping alert.`);
    return false;
  }

  const appUrl = (process.env.APP_URL || "https://agentx.kazix.site").replace(/\/+$/, "");
  const name = displayName ? ` ${displayName}` : "";
  const timeStr = new Date(now).toLocaleString("pt-MZ", { timeZone: "Africa/Maputo" });
  const subject = "⚠️ O teu WhatsApp desligou-se no AgentX";
  const html = renderAgentXEmail({
    preheader: `O teu WhatsApp ficou offline (${statusLabel}) em ${timeStr}. Reconecta para não perder clientes.`,
    badge: "Alerta de Ligação",
    badgeColor: "#b45309",
    badgeBg: "#fef3c7",
    title: "WhatsApp desconectado",
    greeting: `Olá<strong>${name}</strong>,`,
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Detetámos que a tua ligação do WhatsApp no <strong>AgentX</strong> ficou offline (<strong>${statusLabel}</strong>) em <strong>${timeStr}</strong> (hora de Maputo).</p>
      <p style="margin:0;">Enquanto estiver desligado, os clientes não recebem respostas automáticas nem confirmações de pedidos.</p>
    `,
    ctaLabel: "Reconectar WhatsApp agora",
    ctaUrl: `${appUrl}/dashboard`,
    expiryNote: "Não receberás outro alerta deste incidente durante as próximas 6 horas.",
    securityNote: "Assim que voltares a ligar o WhatsApp, o monitor de alertas é reativado automaticamente.",
  });

  const sent = await sendResendEmail({
    to: email,
    subject,
    html,
    text: `Olá${name}, o teu WhatsApp no AgentX ficou offline (${statusLabel}) em ${timeStr}. Reconecta em: ${appUrl}/dashboard`,
  });
  if (sent) {
    lastSentAt.set(userId, now);
    console.log(`[DisconnectAlert] Email sent to ${email} for user ${userId}`);
  }
  return sent;
}

export async function processWhatsAppDisconnectAlerts(): Promise<void> {
  if (!process.env.RESEND_API_KEY?.trim()) return;
  const { data: sessions, error } = await supabaseAdmin
    .from("whatsapp_sessions")
    .select("user_id");

  if (error || !sessions?.length) return;
  const { whatsappManager } = await import("../whatsappManager.ts");
  for (const s of sessions as Array<{ user_id: string }>) {
    const uid = String(s.user_id || "");
    if (!uid) continue;
    const st = String(whatsappManager.getSessionStatus(uid) || "").toLowerCase();
    if (st === "connected") {
      clearDisconnectAlert(uid);
    } else if (st === "disconnected" || st === "close" || st === "logged_out" || st === "error") {
      await notifyWhatsAppDisconnected(uid, st);
    }
  }
}
