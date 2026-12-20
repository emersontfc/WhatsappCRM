import express from "express";
import type { AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import {
  ensureOpenCycle,
  markCyclePaid,
  normalizeDueTime,
  recordReminderMarker,
  sendSubscriptionReminder,
  type PaymentSubscriptionCycleRow,
  type PaymentSubscriptionRow,
  type SubscriptionFrequency,
  type SubscriptionStatus,
} from "../services/paymentSubscriptions.ts";

const router = express.Router();

const UUID_REGEX = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MZ_LOCAL_PHONE = /^8[2-7]\d{7}$/;
const VALID_FREQUENCIES = new Set<SubscriptionFrequency>(["weekly", "biweekly", "monthly", "custom"]);
const VALID_STATUSES = new Set<SubscriptionStatus>(["active", "paused", "completed", "cancelled"]);
const VALID_CURRENCIES = new Set(["MT", "MZN", "USD", "ZAR", "EUR"]);

function normalizeSubscriptionPhone(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const digitsOnly = input.replace(/\D/g, "");
  if (MZ_LOCAL_PHONE.test(digitsOnly)) {
    return `258${digitsOnly}`;
  }
  return normalizeContactPhone(input);
}

function parseReminderDays(input: unknown): number[] {
  if (Array.isArray(input)) {
    return Array.from(
      new Set(
        input
          .map((v) => Number(v))
          .filter((n) => Number.isInteger(n) && n >= 0 && n <= 60)
      )
    ).sort((a, b) => b - a);
  }
  if (typeof input === "string" && input.trim()) {
    return parseReminderDays(input.split(/[\s,;]+/));
  }
  return [2, 0];
}

function parseDueAtInput(dueDateIsoOrDate: unknown, dueTimeInput: unknown): string | null {
  const cleanTime = normalizeDueTime(typeof dueTimeInput === "string" ? dueTimeInput : "17:00");
  if (typeof dueDateIsoOrDate !== "string" || !dueDateIsoOrDate.trim()) return null;
  const raw = dueDateIsoOrDate.trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const dt = new Date(`${raw}T${cleanTime}:00+02:00`);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw)) {
    const dt = new Date(`${raw.slice(0, 16)}:00+02:00`);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  const dt = new Date(raw);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

function extractUserId(req: AuthRequest, res: express.Response): string | null {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, error: "Sessão inválida." });
    return null;
  }
  return userId;
}

router.get("/", async (req: AuthRequest, res) => {
  const userId = extractUserId(req, res);
  if (!userId) return;

  try {
    const [subsResult, cyclesResult] = await Promise.all([
      supabaseAdmin
        .from("payment_subscriptions")
        .select("*")
        .eq("user_id", userId)
        .order("next_due_at", { ascending: true }),
      supabaseAdmin
        .from("payment_subscription_cycles")
        .select("*")
        .eq("user_id", userId)
        .order("due_at", { ascending: false })
        .limit(500),
    ]);

    if (subsResult.error) throw subsResult.error;
    if (cyclesResult.error) throw cyclesResult.error;

    const cyclesBySub = new Map<string, PaymentSubscriptionCycleRow[]>();
    for (const cycle of (cyclesResult.data ?? []) as PaymentSubscriptionCycleRow[]) {
      const list = cyclesBySub.get(cycle.subscription_id) ?? [];
      list.push(cycle);
      cyclesBySub.set(cycle.subscription_id, list);
    }

    const enriched = ((subsResult.data ?? []) as PaymentSubscriptionRow[]).map((sub) => {
      const allCycles = cyclesBySub.get(sub.id) ?? [];
      const openCycles = allCycles
        .filter((c) => c.status === "pending" || c.status === "awaiting_proof" || c.status === "overdue")
        .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
      const recentPaid = allCycles.filter((c) => c.status === "paid").slice(0, 5);
      return {
        ...sub,
        current_cycle: openCycles[0] ?? null,
        cycles: [...openCycles, ...recentPaid],
      };
    });

    return res.json({
      success: true,
      data: enriched,
      whatsapp_connected: whatsappManager.getSessionStatus(userId) === "connected",
    });
  } catch (err: any) {
    console.error("[Subscriptions] GET error:", err?.code, err?.message || err);
    return res.status(503).json({
      success: false,
      error: "Não foi possível carregar as cobranças. Verifica se a migração 49_payment_subscriptions.sql já foi aplicada.",
    });
  }
});

router.post("/", async (req: AuthRequest, res) => {
  const userId = extractUserId(req, res);
  if (!userId) return;

  const body = req.body ?? {};
  const customerName = typeof body.customer_name === "string" ? body.customer_name.trim() : "";
  const customerPhone = normalizeSubscriptionPhone(body.customer_phone);
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() || null : null;
  const amount = Number(body.amount);
  const currencyRaw = typeof body.currency === "string" ? body.currency.trim().toUpperCase() : "MT";
  const currency = VALID_CURRENCIES.has(currencyRaw) ? currencyRaw : "MT";
  const frequency = typeof body.frequency === "string" ? body.frequency.trim() : "monthly";
  const dueTime = normalizeDueTime(body.due_time);
  const nextDueAt = parseDueAtInput(body.next_due_at, dueTime);
  const reminderDaysBefore = parseReminderDays(body.reminder_days_before);
  const reminderHourRaw = body.reminder_hour !== undefined ? Number(body.reminder_hour) : 9;
  const reminderHour = Number.isInteger(reminderHourRaw) && reminderHourRaw >= 0 && reminderHourRaw <= 23 ? reminderHourRaw : 9;
  const overdueAlertEnabled = body.overdue_alert_enabled !== false;
  const paymentInstructions =
    typeof body.payment_instructions === "string" ? body.payment_instructions.trim() || null : null;
  const contactId =
    typeof body.contact_id === "string" && UUID_REGEX.test(body.contact_id) ? body.contact_id : null;

  let customIntervalDays: number | null = null;
  if (frequency === "custom" && body.custom_interval_days !== undefined && body.custom_interval_days !== "" && body.custom_interval_days !== null) {
    const parsed = Number(body.custom_interval_days);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) {
      return res.status(400).json({ success: false, error: "O intervalo personalizado deve ser entre 1 e 3650 dias." });
    }
    customIntervalDays = parsed;
  }

  if (!customerName) {
    return res.status(400).json({ success: false, error: "Indica o nome do cliente." });
  }
  if (!customerPhone) {
    return res.status(400).json({ success: false, error: "Indica um número de WhatsApp válido (ex.: 841234567 ou 258841234567)." });
  }
  if (!title) {
    return res.status(400).json({ success: false, error: "Indica o título da cobrança (ex.: Mensalidade Ginásio)." });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ success: false, error: "Indica um valor maior que zero." });
  }
  if (!VALID_FREQUENCIES.has(frequency as SubscriptionFrequency)) {
    return res.status(400).json({ success: false, error: "Frequência inválida." });
  }
  if (!nextDueAt) {
    return res.status(400).json({ success: false, error: "Indica uma data e hora de vencimento válida." });
  }

  try {
    const nowIso = new Date().toISOString();
    const { data: created, error } = await supabaseAdmin
      .from("payment_subscriptions")
      .insert({
        user_id: userId,
        contact_id: contactId,
        customer_name: customerName,
        customer_phone: customerPhone,
        title,
        description,
        amount,
        currency,
        frequency,
        custom_interval_days: customIntervalDays,
        due_time: dueTime,
        reminder_days_before: reminderDaysBefore,
        reminder_hour: reminderHour,
        overdue_alert_enabled: overdueAlertEnabled,
        payment_instructions: paymentInstructions,
        next_due_at: nextDueAt,
        status: "active",
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select("*")
      .single();

    if (error) throw error;

    const initialCycle = await ensureOpenCycle(created as PaymentSubscriptionRow);
    return res.status(201).json({
      success: true,
      data: {
        ...created,
        current_cycle: initialCycle,
        cycles: [initialCycle],
      },
    });
  } catch (err: any) {
    console.error("[Subscriptions] POST error:", err?.code, err?.message || err);
    return res.status(503).json({ success: false, error: "Não foi possível criar a cobrança." });
  }
});

router.patch("/:id", async (req: AuthRequest, res) => {
  const userId = extractUserId(req, res);
  if (!userId) return;

  const { id } = req.params;
  if (!UUID_REGEX.test(id)) {
    return res.status(400).json({ success: false, error: "Identificador inválido." });
  }

  const body = req.body ?? {};
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (body.customer_name !== undefined) {
    const v = typeof body.customer_name === "string" ? body.customer_name.trim() : "";
    if (!v) return res.status(400).json({ success: false, error: "O nome do cliente não pode ficar vazio." });
    updates.customer_name = v;
  }

  if (body.customer_phone !== undefined) {
    const p = normalizeSubscriptionPhone(body.customer_phone);
    if (!p) return res.status(400).json({ success: false, error: "Número de WhatsApp inválido." });
    updates.customer_phone = p;
  }

  if (body.title !== undefined) {
    const v = typeof body.title === "string" ? body.title.trim() : "";
    if (!v) return res.status(400).json({ success: false, error: "O título não pode ficar vazio." });
    updates.title = v;
  }

  if (body.description !== undefined) {
    updates.description = typeof body.description === "string" ? body.description.trim() || null : null;
  }

  if (body.amount !== undefined) {
    const n = Number(body.amount);
    if (!Number.isFinite(n) || n <= 0) {
      return res.status(400).json({ success: false, error: "Valor inválido." });
    }
    updates.amount = n;
  }

  if (body.currency !== undefined) {
    const c = String(body.currency).trim().toUpperCase();
    updates.currency = VALID_CURRENCIES.has(c) ? c : "MT";
  }

  if (body.frequency !== undefined) {
    if (!VALID_FREQUENCIES.has(body.frequency)) {
      return res.status(400).json({ success: false, error: "Frequência inválida." });
    }
    updates.frequency = body.frequency;
  }

  if (body.custom_interval_days !== undefined) {
    if (body.custom_interval_days === null || body.custom_interval_days === "") {
      updates.custom_interval_days = null;
    } else {
      const parsed = Number(body.custom_interval_days);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) {
        return res.status(400).json({ success: false, error: "Intervalo personalizado inválido." });
      }
      updates.custom_interval_days = parsed;
    }
  }

  if (body.due_time !== undefined) {
    updates.due_time = normalizeDueTime(body.due_time);
  }

  if (body.next_due_at !== undefined) {
    const dt = parseDueAtInput(body.next_due_at, (updates.due_time as string) ?? body.due_time);
    if (!dt) return res.status(400).json({ success: false, error: "Data de vencimento inválida." });
    updates.next_due_at = dt;
  }

  if (body.reminder_days_before !== undefined) {
    updates.reminder_days_before = parseReminderDays(body.reminder_days_before);
  }

  if (body.reminder_hour !== undefined) {
    const h = Number(body.reminder_hour);
    if (!Number.isInteger(h) || h < 0 || h > 23) {
      return res.status(400).json({ success: false, error: "Hora do lembrete deve estar entre 0 e 23." });
    }
    updates.reminder_hour = h;
  }

  if (body.overdue_alert_enabled !== undefined) {
    updates.overdue_alert_enabled = Boolean(body.overdue_alert_enabled);
  }

  if (body.payment_instructions !== undefined) {
    updates.payment_instructions =
      typeof body.payment_instructions === "string" ? body.payment_instructions.trim() || null : null;
  }

  if (body.status !== undefined) {
    if (!VALID_STATUSES.has(body.status)) {
      return res.status(400).json({ success: false, error: "Estado inválido." });
    }
    updates.status = body.status;
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("payment_subscriptions")
      .update(updates)
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, error: "Subscrição não encontrada." });
    }

    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("[Subscriptions] PATCH error:", err?.code, err?.message || err);
    return res.status(503).json({ success: false, error: "Não foi possível atualizar a subscrição." });
  }
});

router.delete("/:id", async (req: AuthRequest, res) => {
  const userId = extractUserId(req, res);
  if (!userId) return;

  const { id } = req.params;
  if (!UUID_REGEX.test(id)) {
    return res.status(400).json({ success: false, error: "Identificador inválido." });
  }

  try {
    await supabaseAdmin
      .from("payment_subscription_cycles")
      .delete()
      .eq("subscription_id", id)
      .eq("user_id", userId);

    const { error } = await supabaseAdmin
      .from("payment_subscriptions")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);

    if (error) throw error;
    return res.json({ success: true, message: "Subscrição removida." });
  } catch (err: any) {
    console.error("[Subscriptions] DELETE error:", err?.code, err?.message || err);
    return res.status(503).json({ success: false, error: "Não foi possível remover a subscrição." });
  }
});

router.post("/:id/remind", async (req: AuthRequest, res) => {
  const userId = extractUserId(req, res);
  if (!userId) return;

  const { id } = req.params;
  if (!UUID_REGEX.test(id)) {
    return res.status(400).json({ success: false, error: "Identificador inválido." });
  }

  try {
    const { data: subRow, error } = await supabaseAdmin
      .from("payment_subscriptions")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;
    if (!subRow) {
      return res.status(404).json({ success: false, error: "Subscrição não encontrada." });
    }

    const sub = subRow as PaymentSubscriptionRow;
    const cycle = await ensureOpenCycle(sub);
    await sendSubscriptionReminder(userId, sub, cycle, "manual", whatsappManager);
    const updatedMarkers = await recordReminderMarker(userId, sub.id, cycle, "manual", true);

    return res.json({
      success: true,
      message: "Aviso enviado por WhatsApp.",
      data: { cycle_id: cycle.id, reminders_sent: updatedMarkers },
    });
  } catch (err: any) {
    const status = err?.statusCode || 503;
    console.error("[Subscriptions] REMIND error:", err?.message || err);
    return res.status(status).json({
      success: false,
      error: err?.message || "Não foi possível enviar o aviso por WhatsApp.",
    });
  }
});

router.post("/cycles/:cycleId/mark-paid", async (req: AuthRequest, res) => {
  const userId = extractUserId(req, res);
  if (!userId) return;

  const { cycleId } = req.params;
  if (!UUID_REGEX.test(cycleId)) {
    return res.status(400).json({ success: false, error: "Identificador de ciclo inválido." });
  }

  try {
    const result = await markCyclePaid(userId, cycleId, req.body?.payment_reference);
    return res.json({
      success: true,
      message: "Pagamento registado com sucesso.",
      data: result,
    });
  } catch (err: any) {
    const status = err?.statusCode || 503;
    console.error("[Subscriptions] MARK-PAID error:", err?.message || err);
    return res.status(status).json({
      success: false,
      error: err?.message || "Não foi possível marcar o ciclo como pago.",
    });
  }
});

export default router;
