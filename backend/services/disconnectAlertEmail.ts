import { supabaseAdmin } from "../supabaseAdmin.ts";

const COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours per disconnect incident
const lastSentAt = new Map<string, number>();
let missingKeyWarned = false;

export function clearDisconnectAlert(userId: string): void {
  lastSentAt.delete(userId);
}

async function sendResendEmail(to: string, subject: string, html: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    if (!missingKeyWarned) {
      missingKeyWarned = true;
      console.warn("[DisconnectAlert] RESEND_API_KEY não configurada — alertas por email desativados até definir a chave no .env.");
    }
    return false;
  }

  const from = process.env.ALERT_EMAIL_FROM?.trim() || "AgentX <alertas@agentx.kazix.site>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, html }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.warn("[DisconnectAlert] Resend API error:", res.status, body.slice(0, 200));
    return false;
  }
  return true;
}

export async function notifyWhatsAppDisconnected(userId: string, statusLabel = "disconnected"): Promise<boolean> {
  const now = Date.now();
  const prev = lastSentAt.get(userId);
  if (prev && now - prev < COOLDOWN_MS) return false;

  const { data: userRow, error } = await supabaseAdmin
    .from("users")
    .select("email, name")
    .eq("id", userId)
    .maybeSingle();

  if (error || !userRow?.email) return false;

  const appUrl = (process.env.APP_URL || "https://agentx.kazix.site").replace(/\/+$/, "");
  const name = userRow.name ? ` ${userRow.name}` : "";
  const timeStr = new Date(now).toLocaleString("pt-MZ", { timeZone: "Africa/Maputo" });
  const subject = "⚠️ O teu WhatsApp desligou-se no AgentX";
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #b45309;">⚠️ WhatsApp desconectado</h2>
      <p>Olá${name},</p>
      <p>Detetámos que a tua ligação do WhatsApp no <strong>AgentX</strong> ficou offline (${statusLabel}) em <strong>${timeStr}</strong> (hora de Maputo).</p>
      <p>Enquanto estiver desligado, os clientes não recebem respostas automáticas nem confirmações de pedidos.</p>
      <p style="margin: 24px 0;">
        <a href="${appUrl}/dashboard" style="background: #059669; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">
          Reconectar WhatsApp agora
        </a>
      </p>
      <p style="font-size: 12px; color: #64748b;">Não receberás outro alerta deste incidente durante as próximas 6 horas. Assim que reconectares, o monitor volta a ficar ativo.</p>
    </div>
  `.trim();

  // Set cooldown only after a successful send (or if key is missing, skip silently until configured)
  const sent = await sendResendEmail(userRow.email, subject, html);
  if (sent) {
    lastSentAt.set(userId, now);
    console.log(`[DisconnectAlert] Email sent to ${userRow.email} for user ${userId}`);
  }
  return sent;
}

export async function processWhatsAppDisconnectAlerts(): Promise<void> {
  if (!process.env.RESEND_API_KEY?.trim()) return;
  const { data: sessions, error } = await supabaseAdmin
    .from("whatsapp_sessions")
    .select("user_id, status");

  if (error || !sessions?.length) return;
  for (const s of sessions as Array<{ user_id: string; status: string }>) {
    const uid = String(s.user_id || "");
    if (!uid) continue;
    const st = String(s.status || "").toLowerCase();
    if (st === "connected") {
      clearDisconnectAlert(uid);
    } else if (st === "disconnected" || st === "close" || st === "logged_out" || st === "error") {
      await notifyWhatsAppDisconnected(uid, st);
    }
  }
}
