import { supabaseAdmin } from "../supabaseAdmin.ts";

// In-memory deduplication so each order gets at most one expiry warning per runtime
const remindedReservationOrders = new Set<string>();

type ReminderTransport = {
  getSessionStatus(userId: string): string;
  sendMessage(userId: string, jid: string, text: string): Promise<unknown>;
};

export async function processExpiringReservationReminders(
  transport: ReminderTransport,
  now = new Date()
): Promise<number> {
  const nowIso = now.toISOString();
  const soonIso = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

  const { data: expiringOrders, error } = await supabaseAdmin
    .from("orders")
    .select("id, user_id, order_number, customer_phone, total_amount, currency, reservation_expires_at")
    .in("status", ["created", "awaiting_payment"])
    .not("reservation_expires_at", "is", null)
    .gt("reservation_expires_at", nowIso)
    .lte("reservation_expires_at", soonIso)
    .limit(20);

  if (error || !expiringOrders || expiringOrders.length === 0) return 0;

  let sentCount = 0;
  for (const order of expiringOrders) {
    if (!order.id || remindedReservationOrders.has(order.id)) continue;
    const cleanPhone = String(order.customer_phone || "").replace(/\D/g, "");
    if (!cleanPhone || cleanPhone.length < 8) {
      remindedReservationOrders.add(order.id);
      continue;
    }

    if (transport.getSessionStatus(order.user_id) !== "connected") continue;

    const minsLeft = Math.max(
      1,
      Math.round((new Date(order.reservation_expires_at).getTime() - now.getTime()) / 60_000)
    );
    const msg = `⏳ *Lembrete de Reserva — Pedido ${order.order_number}*\n\nA reserva do teu pedido de *${order.total_amount} ${order.currency || "MT"}* expira em cerca de *${minsLeft} minuto(s)*.\n\nSe já efetuaste o pagamento, envia o comprovativo por aqui para mantermos o stock reservado.`;

    try {
      await transport.sendMessage(order.user_id, `${cleanPhone}@s.whatsapp.net`, msg);
      remindedReservationOrders.add(order.id);
      sentCount++;
    } catch {
      // Retry on next tick if transient transport error
    }
  }

  return sentCount;
}
