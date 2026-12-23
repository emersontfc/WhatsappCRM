import crypto from "node:crypto";
import { supabaseAdmin } from "../supabaseAdmin.ts";

export const WEBHOOK_EVENTS = [
  "order.created",
  "order.paid",
  "lead.created",
  "appointment.booked",
] as const;

export type WebhookEventName = (typeof WEBHOOK_EVENTS)[number];

export interface WebhookRow {
  id: string;
  user_id: string;
  url: string;
  secret: string;
  events: string[];
  is_active: boolean;
  last_status: number | null;
  last_error: string | null;
  last_triggered_at: string | null;
  created_at?: string;
}

export function isAllowedWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host === "0.0.0.0" || host === "::1" || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    // Block IPv4 private/loopback/link-local ranges
    const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (ipv4) {
      const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
      if (a === 10 || a === 127 || a === 0) return false;
      if (a === 169 && b === 254) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      if (a === 192 && b === 168) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function signWebhookPayload(secret: string, body: string): string {
  return crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

export async function deliverWebhook(
  webhook: Pick<WebhookRow, "id" | "user_id" | "url" | "secret">,
  event: string,
  data: Record<string, unknown>
): Promise<{ ok: boolean; status: number | null; error: string | null }> {
  if (!isAllowedWebhookUrl(webhook.url)) {
    return { ok: false, status: null, error: "URL bloqueada por segurança." };
  }
  const timestamp = new Date().toISOString();
  const body = JSON.stringify({ event, timestamp, data });
  const signature = signWebhookPayload(webhook.secret, body);

  let status: number | null = null;
  let errorMsg: string | null = null;
  let ok = false;

  try {
    const res = await fetch(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "AgentX-Webhook/2.0",
        "X-AgentX-Event": event,
        "X-AgentX-Timestamp": timestamp,
        "X-AgentX-Signature": `sha256=${signature}`,
      },
      body,
      signal: AbortSignal.timeout(5_000),
    });
    status = res.status;
    ok = res.ok;
    if (!res.ok) errorMsg = `HTTP ${res.status}`;
  } catch (err) {
    errorMsg = err instanceof Error ? err.message.slice(0, 180) : "Falha de rede.";
  }

  try {
    await supabaseAdmin
      .from("user_webhooks")
      .update({
        last_status: status,
        last_error: errorMsg,
        last_triggered_at: timestamp,
        updated_at: timestamp,
      })
      .eq("id", webhook.id)
      .eq("user_id", webhook.user_id);
  } catch {
    // Non-fatal
  }

  return { ok, status, error: errorMsg };
}

export function emitWebhookEvent(userId: string, event: WebhookEventName, data: Record<string, unknown>): void {
  void (async () => {
    try {
      const { data: hooks, error } = await supabaseAdmin
        .from("user_webhooks")
        .select("id, user_id, url, secret, events, is_active")
        .eq("user_id", userId)
        .eq("is_active", true);
      if (error || !hooks?.length) return;
      for (const hook of hooks as WebhookRow[]) {
        if (!Array.isArray(hook.events) || !hook.events.includes(event)) continue;
        await deliverWebhook(hook, event, data);
      }
    } catch {
      // Never break core CRM flows if webhook table is missing or unreachable
    }
  })();
}
