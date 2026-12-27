import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { isUserPlanActive } from "../middleware/planGuard.ts";
import { checkProactivePacing, recordPacingLedger } from "./pacingIntegration.ts";

export const DEFAULT_RECOVERY_TEMPLATE =
  "Olá {{nome}}! Notámos que o teu pedido {{pedido}} ({{valor}}) ficou em aberto. Precisas de alguma ajuda para concluir? Se já não tiveres interesse, basta responder PARAR.";

export interface RecoverySettings {
  user_id: string;
  enabled: boolean;
  delay_hours: number;
  vip_threshold: number;
  message_template: string;
  updated_at?: string;
}

export function formatRecoveryMessage(
  template: string | null | undefined,
  vars: { name?: string | null; orderNumber?: string | null; totalAmount?: number | string | null; currency?: string | null }
): string {
  const base = (template && template.trim()) || DEFAULT_RECOVERY_TEMPLATE;
  const name = (vars.name && vars.name.trim() && vars.name.trim() !== "Cliente de balcão")
    ? vars.name.trim().split(/\s+/)[0]
    : "cliente";
  const orderNumber = (vars.orderNumber || "").trim() || "pendente";
  const amountNum = Number(vars.totalAmount ?? 0);
  const currency = (vars.currency || "MT").trim() || "MT";
  const valor = Number.isFinite(amountNum) && amountNum > 0
    ? `${amountNum.toLocaleString("pt-MZ")} ${currency}`
    : "em aberto";

  return base
    .replace(/\{\{\s*nome\s*\}\}/gi, name)
    .replace(/\{\{\s*pedido\s*\}\}/gi, orderNumber)
    .replace(/\{\{\s*valor\s*\}\}/gi, valor);
}

export async function runAbandonedRecoveryForUser(settings: RecoverySettings): Promise<{
  checked: number;
  sent: number;
  skippedOptOut: number;
  skippedPacing: number;
}> {
  const stats = { checked: 0, sent: 0, skippedOptOut: 0, skippedPacing: 0 };
  if (!settings.enabled) return stats;

  const active = await isUserPlanActive(settings.user_id).catch(() => false);
  if (!active) return stats;
  if (whatsappManager.getSession(settings.user_id)?.status !== "connected") return stats;

  const delayMs = Math.max(1, Math.min(72, Number(settings.delay_hours) || 2)) * 60 * 60 * 1000;
  const olderThanIso = new Date(Date.now() - delayMs).toISOString();
  const notOlderThanIso = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();

  const { data: orders, error } = await supabaseAdmin
    .from("orders")
    .select("id, order_number, customer_name, customer_phone, total_amount, currency, created_at")
    .eq("user_id", settings.user_id)
    .in("status", ["pending", "awaiting_payment", "pending_payment"])
    .is("recovery_sent_at", null)
    .lte("created_at", olderThanIso)
    .gte("created_at", notOlderThanIso)
    .order("created_at", { ascending: true })
    .limit(10);

  if (error || !orders?.length) return stats;

  for (const order of orders as any[]) {
    stats.checked++;
    const phone = normalizeContactPhone(String(order.customer_phone || ""));
    if (!phone) continue;

    // Respeitar opt-out (is_blocked = true)
    const { data: contact } = await supabaseAdmin
      .from("contacts")
      .select("id, is_blocked")
      .eq("user_id", settings.user_id)
      .ilike("phone", `%${phone.slice(-9)}%`)
      .limit(1)
      .maybeSingle();

    if (contact?.is_blocked === true) {
      stats.skippedOptOut++;
      // Marca como tratado para não reavaliar contacto bloqueado
      await supabaseAdmin
        .from("orders")
        .update({ recovery_sent_at: new Date().toISOString(), recovery_attempts: 0 })
        .eq("id", order.id)
        .eq("user_id", settings.user_id);
      continue;
    }

    const message = formatRecoveryMessage(settings.message_template, {
      name: order.customer_name,
      orderNumber: order.order_number,
      totalAmount: order.total_amount,
      currency: order.currency,
    });

    // Respeitar pacing anti-ban e spinning
    const pacing = await checkProactivePacing({ userId: settings.user_id, message });
    if (pacing.allowed === false) {
      stats.skippedPacing++;
      continue;
    }

    try {
      await whatsappManager.sendMessage(settings.user_id, `${phone}@s.whatsapp.net`, message);
      void recordPacingLedger({
        userId: settings.user_id,
        organizationId: pacing.organizationId,
        resposta: false,
        abordagem: true,
      });
      await supabaseAdmin
        .from("orders")
        .update({
          recovery_sent_at: new Date().toISOString(),
          recovery_attempts: 1,
        })
        .eq("id", order.id)
        .eq("user_id", settings.user_id);
      stats.sent++;
    } catch (err: any) {
      console.warn(`[Recovery] Falha ao enviar follow-up do pedido ${order.order_number}:`, err?.message || err);
    }
  }

  return stats;
}

let runningTick = false;

async function tickAbandonedRecovery() {
  if (runningTick) return;
  runningTick = true;
  try {
    const { data, error } = await supabaseAdmin
      .from("abandoned_recovery_settings")
      .select("*")
      .eq("enabled", true);

    if (error) {
      if (!["42P01", "PGRST205"].includes(String(error.code || ""))) {
        console.warn("[Recovery] Query error:", error.message);
      }
      return;
    }

    for (const settings of (data ?? []) as RecoverySettings[]) {
      await runAbandonedRecoveryForUser(settings);
    }
  } catch (err: any) {
    console.warn("[Recovery] Scheduler tick failed:", err?.message || err);
  } finally {
    runningTick = false;
  }
}

export function startAbandonedRecoveryScheduler() {
  const interval = setInterval(() => {
    void tickAbandonedRecovery();
  }, 10 * 60 * 1000);
  if (typeof interval.unref === "function") interval.unref();
  return { stop: () => clearInterval(interval) };
}
