import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { sellerSettings } from "./sellerWorkspace.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { sellerMethodKeys, type SellerSettings } from "../../shared/seller.ts";
import { canUsePlanFeature } from "../middleware/planGuard.ts";

export type SubscriptionFrequency = "weekly" | "biweekly" | "monthly" | "custom";
export type SubscriptionStatus = "active" | "paused" | "completed" | "cancelled";
export type CycleStatus = "pending" | "awaiting_proof" | "paid" | "overdue" | "cancelled";

export interface ReminderMarker {
  kind: string;
  sent_at: string;
  manual?: boolean;
}

export interface PaymentSubscriptionRow {
  id: string;
  user_id: string;
  contact_id: string | null;
  customer_name: string;
  customer_phone: string;
  title: string;
  description: string | null;
  amount: number;
  currency: string;
  frequency: SubscriptionFrequency;
  custom_interval_days: number | null;
  due_time: string;
  reminder_days_before: number[];
  reminder_hour: number;
  overdue_alert_enabled: boolean;
  payment_instructions: string | null;
  next_due_at: string;
  status: SubscriptionStatus;
  last_reminded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentSubscriptionCycleRow {
  id: string;
  subscription_id: string;
  user_id: string;
  due_at: string;
  amount: number;
  currency: string;
  status: CycleStatus;
  payment_reference: string | null;
  proof_text: string | null;
  reminders_sent: ReminderMarker[];
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export type ReminderTransport = {
  getSessionStatus(userId: string): string;
  sendMessage(userId: string, jid: string, text: string): Promise<unknown>;
};

const MAPUTO_TZ = "Africa/Maputo";
const MAPUTO_OFFSET = "+02:00";

const pad2 = (n: number) => String(Math.trunc(n)).padStart(2, "0");

export function normalizeDueTime(input?: string | null): string {
  const raw = String(input || "").trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!match) return "17:00";
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return "17:00";
  return `${pad2(hh)}:${pad2(mm)}`;
}

export function getMaputoParts(dateInput: Date | string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MAPUTO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

export function formatMaputoDateTime(iso: string): string {
  const p = getMaputoParts(iso);
  return `${pad2(p.day)}/${pad2(p.month)}/${p.year} ${pad2(p.hour)}:${pad2(p.minute)}`;
}

function buildMaputoIso(year: number, month: number, day: number, dueTime: string): string {
  const cleanTime = normalizeDueTime(dueTime);
  const candidate = new Date(`${year}-${pad2(month)}-${pad2(day)}T${cleanTime}:00${MAPUTO_OFFSET}`);
  return candidate.toISOString();
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function calendarDayDiff(fromIso: Date | string, toIso: Date | string): number {
  const a = getMaputoParts(fromIso);
  const b = getMaputoParts(toIso);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}

export function computeNextDueAt(
  currentIso: string,
  frequency: SubscriptionFrequency,
  customIntervalDays?: number | null,
  dueTime = "17:00"
): string | null {
  const baseDate = new Date(currentIso);
  if (Number.isNaN(baseDate.getTime())) {
    throw new Error("Data de vencimento inválida.");
  }

  const parts = getMaputoParts(baseDate);
  const cleanTime = normalizeDueTime(dueTime);

  if (frequency === "weekly" || frequency === "biweekly") {
    const addDays = frequency === "weekly" ? 7 : 14;
    const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + addDays));
    return buildMaputoIso(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate(), cleanTime);
  }

  if (frequency === "monthly") {
    const targetYear = parts.month === 12 ? parts.year + 1 : parts.year;
    const targetMonth = parts.month === 12 ? 1 : parts.month + 1;
    const maxDay = daysInMonth(targetYear, targetMonth);
    const targetDay = Math.min(parts.day, maxDay);
    return buildMaputoIso(targetYear, targetMonth, targetDay, cleanTime);
  }

  const interval = Number(customIntervalDays);
  if (!Number.isInteger(interval) || interval <= 0) {
    return null;
  }
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + interval));
  return buildMaputoIso(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate(), cleanTime);
}

function formatAmount(amount: number, currency: string): string {
  const num = Number(amount || 0);
  const formatted = Number.isInteger(num)
    ? num.toLocaleString("pt-PT")
    : num.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${formatted} ${currency || "MT"}`;
}

function formatSellerMethodLabel(method: string): string {
  if (method === "mpesa") return "M-Pesa";
  if (method === "emola") return "e-Mola";
  if (method === "bank_transfer") return "Transferência Bancária";
  return method;
}

function buildPaymentInstructionsFromSettings(settings: SellerSettings | null): string {
  if (!settings) return "";
  const lines: string[] = [];
  const destinations = settings.payment_destinations;

  if (destinations && typeof destinations === "object") {
    for (const key of sellerMethodKeys) {
      const dest = destinations[key];
      if (!dest?.recipient) continue;
      lines.push(`• ${formatSellerMethodLabel(key)}: ${dest.recipient}${dest.name ? ` (${dest.name})` : ""}`);
    }
  }

  if (lines.length === 0 && settings.payment_method && settings.payment_recipient) {
    lines.push(
      `• ${formatSellerMethodLabel(settings.payment_method)}: ${settings.payment_recipient}${
        settings.recipient_name ? ` (${settings.recipient_name})` : ""
      }`
    );
  }

  return lines.join("\n");
}

function parseRemindersSent(raw: unknown): ReminderMarker[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is ReminderMarker => !!item && typeof item === "object" && typeof (item as any).kind === "string");
}

export async function ensureOpenCycle(sub: PaymentSubscriptionRow): Promise<PaymentSubscriptionCycleRow> {
  const { data: existing, error: selectError } = await supabaseAdmin
    .from("payment_subscription_cycles")
    .select("*")
    .eq("subscription_id", sub.id)
    .eq("user_id", sub.user_id)
    .in("status", ["pending", "awaiting_proof", "overdue"])
    .order("due_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (selectError) throw selectError;
  if (existing) {
    return { ...existing, reminders_sent: parseRemindersSent(existing.reminders_sent) } as PaymentSubscriptionCycleRow;
  }

  const nowIso = new Date().toISOString();
  const initialStatus: CycleStatus = new Date(sub.next_due_at).getTime() < Date.now() ? "overdue" : "pending";

  const { data: created, error: insertError } = await supabaseAdmin
    .from("payment_subscription_cycles")
    .insert({
      subscription_id: sub.id,
      user_id: sub.user_id,
      due_at: sub.next_due_at,
      amount: sub.amount,
      currency: sub.currency || "MT",
      status: initialStatus,
      reminders_sent: [],
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select("*")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      const { data: retry, error: retryError } = await supabaseAdmin
        .from("payment_subscription_cycles")
        .select("*")
        .eq("subscription_id", sub.id)
        .eq("user_id", sub.user_id)
        .eq("due_at", sub.next_due_at)
        .maybeSingle();
      if (retryError || !retry) throw insertError;
      return { ...retry, reminders_sent: parseRemindersSent(retry.reminders_sent) } as PaymentSubscriptionCycleRow;
    }
    throw insertError;
  }

  return { ...created, reminders_sent: parseRemindersSent(created.reminders_sent) } as PaymentSubscriptionCycleRow;
}

export async function sendSubscriptionReminder(
  userId: string,
  sub: PaymentSubscriptionRow,
  cycle: PaymentSubscriptionCycleRow,
  kind: string,
  transport: ReminderTransport = whatsappManager
): Promise<void> {
  const cleanPhone = normalizeContactPhone(sub.customer_phone);
  if (!cleanPhone) {
    throw new Error("Número de WhatsApp do cliente inválido.");
  }

  if (transport.getSessionStatus(userId) !== "connected") {
    const err = new Error("O teu WhatsApp não está ligado neste momento.");
    (err as any).statusCode = 409;
    throw err;
  }

  let instructions = (sub.payment_instructions || "").trim();
  if (!instructions) {
    try {
      const settings = await sellerSettings(userId);
      instructions = buildPaymentInstructionsFromSettings(settings);
    } catch {
      // ignore if seller settings unavailable
    }
  }

  const firstName = (sub.customer_name || "").trim().split(/\s+/)[0] || "cliente";
  const amountText = formatAmount(cycle.amount ?? sub.amount, cycle.currency || sub.currency || "MT");
  const dueText = formatMaputoDateTime(cycle.due_at || sub.next_due_at);

  let header = `🔔 *Lembrete de pagamento — ${sub.title}*`;
  let intro = `Olá ${firstName}! Passando para te lembrar da tua cobrança *${sub.title}*.`;

  if (kind === "overdue") {
    header = `⚠️ *Pagamento em atraso — ${sub.title}*`;
    intro = `Olá ${firstName}! Ainda não identificámos o pagamento de *${sub.title}*, que venceu em *${dueText}*.`;
  } else if (kind === "days_before:0") {
    header = `⏰ *Vence hoje — ${sub.title}*`;
    intro = `Olá ${firstName}! A tua cobrança *${sub.title}* vence *hoje (${dueText})*.`;
  } else if (kind.startsWith("days_before:")) {
    const days = Number(kind.split(":")[1]);
    const label = days === 1 ? "amanhã" : `em ${days} dias`;
    intro = `Olá ${firstName}! A tua cobrança *${sub.title}* vence ${label} (*${dueText}*).`;
  } else if (kind === "manual") {
    header = `💬 *Aviso de pagamento — ${sub.title}*`;
    intro = `Olá ${firstName}! Este é um lembrete sobre o pagamento de *${sub.title}*.`;
  }

  const lines = [
    header,
    "",
    intro,
    "",
    `💰 *Valor:* ${amountText}`,
    `📅 *Vencimento:* ${dueText} (Maputo)`,
  ];

  if (instructions) {
    lines.push("", "📲 *Dados para pagamento:*", instructions);
  }

  lines.push(
    "",
    "Assim que fizeres o pagamento, *cola aqui o texto do SMS de confirmação* (M-Pesa, e-Mola ou banco) para registarmos mais depressa. Não precisas de enviar foto.",
    "",
    "Obrigado pela preferência! 🙌"
  );

  const result = (await transport.sendMessage(userId, `${cleanPhone}@s.whatsapp.net`, lines.join("\n"))) as
    | { key?: { id?: string } }
    | undefined;

  if (result && "key" in result && !result.key?.id) {
    throw new Error("O WhatsApp não confirmou o envio do lembrete.");
  }
}

export async function recordReminderMarker(
  userId: string,
  subId: string,
  cycle: PaymentSubscriptionCycleRow,
  kind: string,
  manual = false
): Promise<ReminderMarker[]> {
  const nowIso = new Date().toISOString();
  const nextMarkers: ReminderMarker[] = [
    ...parseRemindersSent(cycle.reminders_sent),
    { kind, sent_at: nowIso, manual },
  ];

  const { error: cycleErr } = await supabaseAdmin
    .from("payment_subscription_cycles")
    .update({
      reminders_sent: nextMarkers,
      updated_at: nowIso,
    })
    .eq("id", cycle.id)
    .eq("user_id", userId);

  if (cycleErr) throw cycleErr;

  await supabaseAdmin
    .from("payment_subscriptions")
    .update({ last_reminded_at: nowIso, updated_at: nowIso })
    .eq("id", subId)
    .eq("user_id", userId);

  return nextMarkers;
}

export async function processPaymentSubscriptions(
  transport: ReminderTransport = whatsappManager,
  now = new Date()
): Promise<{ checked: number; sent: number; markedOverdue: number }> {
  const { data: subs, error } = await supabaseAdmin
    .from("payment_subscriptions")
    .select("*")
    .eq("status", "active")
    .order("next_due_at", { ascending: true })
    .limit(200)
    .abortSignal(AbortSignal.timeout(10_000));

  if (error) throw error;
  if (!subs || subs.length === 0) {
    return { checked: 0, sent: 0, markedOverdue: 0 };
  }

  const nowParts = getMaputoParts(now);
  let sent = 0;
  let markedOverdue = 0;

  for (const rawSub of subs) {
    const sub = rawSub as PaymentSubscriptionRow;
    try {
      const cycle = await ensureOpenCycle(sub);
      const sentKinds = new Set(parseRemindersSent(cycle.reminders_sent).map((m) => m.kind));
      const dueMs = new Date(cycle.due_at).getTime();
      const daysRemaining = calendarDayDiff(now, cycle.due_at);

      if (now.getTime() > dueMs && (cycle.status === "pending" || cycle.status === "awaiting_proof")) {
        const { error: overdueErr } = await supabaseAdmin
          .from("payment_subscription_cycles")
          .update({ status: "overdue", updated_at: now.toISOString() })
          .eq("id", cycle.id)
          .eq("user_id", sub.user_id);

        if (!overdueErr) {
          cycle.status = "overdue";
          markedOverdue++;
        }
      }

      if (transport.getSessionStatus(sub.user_id) !== "connected") continue;
      try {
        const access = await canUsePlanFeature(sub.user_id, "billing_subscriptions");
        if (!access.allowed) continue;
      } catch {}

      if (now.getTime() > dueMs) {
        if (sub.overdue_alert_enabled && !sentKinds.has("overdue")) {
          await sendSubscriptionReminder(sub.user_id, sub, cycle, "overdue", transport);
          await recordReminderMarker(sub.user_id, sub.id, cycle, "overdue", false);
          sent++;
        }
        continue;
      }

      const daysBeforeList = Array.isArray(sub.reminder_days_before) ? sub.reminder_days_before : [];
      const reminderHour = Number.isInteger(sub.reminder_hour) ? sub.reminder_hour : 9;

      if (daysBeforeList.includes(daysRemaining) && nowParts.hour >= reminderHour) {
        const marker = `days_before:${daysRemaining}`;
        if (!sentKinds.has(marker)) {
          await sendSubscriptionReminder(sub.user_id, sub, cycle, marker, transport);
          await recordReminderMarker(sub.user_id, sub.id, cycle, marker, false);
          sent++;
        }
      }
    } catch (err: any) {
      console.warn(`[Subscriptions] Failed processing subscription ${sub.id}:`, err?.message || err);
    }
  }

  return { checked: subs.length, sent, markedOverdue };
}

export async function markCyclePaid(
  userId: string,
  cycleId: string,
  paymentReference?: string | null
): Promise<{
  cycle: PaymentSubscriptionCycleRow;
  subscription: PaymentSubscriptionRow;
  nextCycle: PaymentSubscriptionCycleRow | null;
}> {
  const { data: cycleRow, error: cycleErr } = await supabaseAdmin
    .from("payment_subscription_cycles")
    .select("*")
    .eq("id", cycleId)
    .eq("user_id", userId)
    .maybeSingle();

  if (cycleErr) throw cycleErr;
  if (!cycleRow) {
    const err = new Error("Ciclo de pagamento não encontrado.");
    (err as any).statusCode = 404;
    throw err;
  }

  if (cycleRow.status === "paid") {
    const err = new Error("Este ciclo já foi marcado como pago.");
    (err as any).statusCode = 409;
    throw err;
  }

  const { data: subRow, error: subErr } = await supabaseAdmin
    .from("payment_subscriptions")
    .select("*")
    .eq("id", cycleRow.subscription_id)
    .eq("user_id", userId)
    .maybeSingle();

  if (subErr) throw subErr;
  if (!subRow) {
    const err = new Error("Subscrição não encontrada.");
    (err as any).statusCode = 404;
    throw err;
  }

  const nowIso = new Date().toISOString();
  const cleanRef = typeof paymentReference === "string" ? paymentReference.trim().slice(0, 120) : null;

  const { data: updatedCycle, error: updateCycleErr } = await supabaseAdmin
    .from("payment_subscription_cycles")
    .update({
      status: "paid",
      paid_at: nowIso,
      payment_reference: cleanRef || cycleRow.payment_reference || null,
      updated_at: nowIso,
    })
    .eq("id", cycleId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (updateCycleErr) throw updateCycleErr;

  const sub = subRow as PaymentSubscriptionRow;
  const nextDueAt = computeNextDueAt(
    cycleRow.due_at,
    sub.frequency,
    sub.custom_interval_days,
    sub.due_time
  );

  let updatedSub = sub;
  let nextCycle: PaymentSubscriptionCycleRow | null = null;

  if (!nextDueAt && sub.frequency === "custom") {
    const { data: completedSub, error: completeErr } = await supabaseAdmin
      .from("payment_subscriptions")
      .update({ status: "completed", updated_at: nowIso })
      .eq("id", sub.id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (completeErr) throw completeErr;
    updatedSub = completedSub as PaymentSubscriptionRow;
  } else if (nextDueAt && sub.status !== "cancelled" && sub.status !== "completed") {
    const { data: advancedSub, error: advanceErr } = await supabaseAdmin
      .from("payment_subscriptions")
      .update({ next_due_at: nextDueAt, updated_at: nowIso })
      .eq("id", sub.id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (advanceErr) throw advanceErr;
    updatedSub = advancedSub as PaymentSubscriptionRow;

    if (updatedSub.status === "active") {
      nextCycle = await ensureOpenCycle(updatedSub);
    }
  }

  return {
    cycle: { ...updatedCycle, reminders_sent: parseRemindersSent(updatedCycle.reminders_sent) } as PaymentSubscriptionCycleRow,
    subscription: updatedSub,
    nextCycle,
  };
}
