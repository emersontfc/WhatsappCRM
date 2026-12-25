import express from "express";
import { toZonedTime, fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { type AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";

const router = express.Router();
const MAPUTO_TZ = "Africa/Maputo";

type Period = "day" | "week" | "month";

function normalizePeriod(raw: unknown): Period {
  const s = String(raw || "week").toLowerCase();
  if (s === "day" || s === "dia" || s === "today" || s === "hoje") return "day";
  if (s === "month" || s === "mes" || s === "mês" || s === "30d") return "month";
  return "week";
}

function getPeriodStartIso(period: Period, now = new Date()): string {
  const zoned = toZonedTime(now, MAPUTO_TZ);
  const start = new Date(zoned);
  start.setHours(0, 0, 0, 0);
  if (period === "week") start.setDate(start.getDate() - 6);
  if (period === "month") start.setDate(start.getDate() - 29);
  return fromZonedTime(start, MAPUTO_TZ).toISOString();
}

function dayKey(iso: string): string {
  return formatInTimeZone(new Date(iso), MAPUTO_TZ, "dd/MM");
}

function buildDayBuckets(period: Period, now = new Date()): string[] {
  const count = period === "day" ? 1 : period === "week" ? 7 : 10;
  const stepDays = period === "month" ? 3 : 1;
  const zoned = toZonedTime(now, MAPUTO_TZ);
  const buckets: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(zoned);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i * stepDays);
    buckets.push(formatInTimeZone(fromZonedTime(d, MAPUTO_TZ), MAPUTO_TZ, "dd/MM"));
  }
  return buckets;
}

async function computeNicheAnalytics(userId: string, period: Period) {
  const sinceIso = getPeriodStartIso(period);
  const [ordersRes, productsRes, appointmentsRes, messagesRes, leadsRes, contactsRes] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select("id,status,total_amount,currency,created_at,order_items(product_name,quantity,total_price)")
      .eq("user_id", userId)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("products")
      .select("id,name,stock,price,currency,is_active")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("stock", { ascending: true })
      .limit(50),
    supabaseAdmin
      .from("appointments")
      .select("id,status,service_name,created_at,appointment_date")
      .eq("user_id", userId)
      .gte("created_at", sinceIso),
    supabaseAdmin
      .from("messages")
      .select("id,created_at,direction,from_me")
      .eq("user_id", userId)
      .gte("created_at", sinceIso),
    supabaseAdmin
      .from("leads")
      .select("id,status,created_at")
      .eq("user_id", userId)
      .gte("created_at", sinceIso),
    supabaseAdmin
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
  ]);

  const orders = ordersRes.data ?? [];
  const products = productsRes.data ?? [];
  const appointments = appointmentsRes.data ?? [];
  const messages = messagesRes.data ?? [];
  const leads = leadsRes.data ?? [];

  let approvedOrders = 0;
  let pendingOrders = 0;
  let cancelledOrders = 0;
  let revenueMt = 0;
  const productTotals = new Map<string, { name: string; quantity: number; revenue: number }>();

  const buckets = buildDayBuckets(period);
  const salesBucketMap = new Map<string, number>(buckets.map((b) => [b, 0]));
  const bookingBucketMap = new Map<string, number>(buckets.map((b) => [b, 0]));
  const msgBucketMap = new Map<string, number>(buckets.map((b) => [b, 0]));

  for (const order of orders as any[]) {
    const status = String(order.status || "");
    const amount = Number(order.total_amount) || 0;
    const isApproved = status === "paid" || status === "fulfilled" || status === "completed" || status === "delivered";
    const isCancelled = status === "cancelled" || status === "rejected" || status === "expired";

    if (isApproved) {
      approvedOrders++;
      revenueMt += amount;
      const k = dayKey(order.created_at);
      if (salesBucketMap.has(k)) salesBucketMap.set(k, (salesBucketMap.get(k) || 0) + amount);
    } else if (isCancelled) {
      cancelledOrders++;
    } else {
      pendingOrders++;
    }

    if (!isCancelled) {
      for (const item of order.order_items || []) {
        const name = String(item.product_name || "Produto");
        const qty = Number(item.quantity) || 0;
        const total = Number(item.total_price) || 0;
        const prev = productTotals.get(name) || { name, quantity: 0, revenue: 0 };
        prev.quantity += qty;
        prev.revenue += total;
        productTotals.set(name, prev);
      }
    }
  }

  const topProducts = Array.from(productTotals.values())
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 5);

  const lowStock = products
    .filter((p: any) => Number(p.stock) <= 10)
    .slice(0, 5)
    .map((p: any) => ({
      id: p.id,
      name: p.name,
      stock: Number(p.stock) || 0,
      price: Number(p.price) || 0,
      currency: p.currency || "MT",
    }));

  const stockSnapshot = products.slice(0, 5).map((p: any) => ({
    id: p.id,
    name: p.name,
    stock: Number(p.stock) || 0,
    price: Number(p.price) || 0,
    currency: p.currency || "MT",
  }));

  let confirmedBookings = 0;
  let completedBookings = 0;
  let cancelledBookings = 0;
  const serviceCounts = new Map<string, number>();

  for (const appt of appointments as any[]) {
    const status = String(appt.status || "");
    if (status === "confirmed") confirmedBookings++;
    else if (status === "completed") completedBookings++;
    else if (status === "cancelled" || status === "no_show") cancelledBookings++;
    const sName = String(appt.service_name || "Serviço");
    serviceCounts.set(sName, (serviceCounts.get(sName) || 0) + 1);
    const k = dayKey(appt.created_at);
    if (bookingBucketMap.has(k)) bookingBucketMap.set(k, (bookingBucketMap.get(k) || 0) + 1);
  }

  const topServices = Array.from(serviceCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  let messagesReceived = 0;
  for (const m of messages as any[]) {
    const isIncoming = m.direction === "inbound" || m.from_me === false;
    if (isIncoming) {
      messagesReceived++;
      const k = dayKey(m.created_at);
      if (msgBucketMap.has(k)) msgBucketMap.set(k, (msgBucketMap.get(k) || 0) + 1);
    }
  }

  const convertedLeads = leads.filter((l: any) =>
    ["won", "converted", "closed_won", "paid"].includes(String(l.status || "").toLowerCase())
  ).length;

  return {
    period,
    timezone: MAPUTO_TZ,
    sinceIso,
    sales: {
      totalOrders: orders.length,
      approvedOrders,
      pendingOrders,
      cancelledOrders,
      revenueMt,
      topProducts,
      lowStock,
      stockSnapshot,
      series: buckets.map((label) => ({ label, value: salesBucketMap.get(label) || 0 })),
    },
    bookings: {
      total: appointments.length,
      confirmed: confirmedBookings,
      completed: completedBookings,
      cancelled: cancelledBookings,
      topServices,
      series: buckets.map((label) => ({ label, value: bookingBucketMap.get(label) || 0 })),
    },
    general: {
      messagesReceived,
      newLeads: leads.length,
      convertedLeads,
      totalContacts: contactsRes.count || 0,
      series: buckets.map((label) => ({ label, value: msgBucketMap.get(label) || 0 })),
    },
  };
}

function formatReportMessage(data: Awaited<ReturnType<typeof computeNicheAnalytics>>, niche: string): string {
  const periodLabel = data.period === "day" ? "Hoje" : data.period === "week" ? "Últimos 7 dias" : "Últimos 30 dias";
  const lines = [`*📊 Relatório AgentX — ${periodLabel}*`, ""];

  if (niche === "retail" || niche === "restaurant" || niche === "pharmacy") {
    lines.push(`• Vendas aprovadas: *${data.sales.approvedOrders}* (${data.sales.revenueMt.toLocaleString("pt-MZ")} MT)`);
    lines.push(`• Pedidos pendentes: *${data.sales.pendingOrders}*`);
    lines.push(`• Cancelados: *${data.sales.cancelledOrders}*`);
    if (data.sales.topProducts.length) {
      lines.push("", "*Top produtos:*");
      data.sales.topProducts.forEach((p, i) => {
        lines.push(`${i + 1}. ${p.name} — ${p.quantity} un (${p.revenue.toLocaleString("pt-MZ")} MT)`);
      });
    }
    if (data.sales.lowStock.length) {
      lines.push("", "*⚠️ Stock baixo:*");
      data.sales.lowStock.forEach((p) => {
        lines.push(`• ${p.name}: *${p.stock} un*`);
      });
    }
  } else if (niche === "clinic" || niche === "services" || niche === "salon" || niche === "auto") {
    lines.push(`• Total de marcações: *${data.bookings.total}*`);
    lines.push(`• Confirmadas: *${data.bookings.confirmed}*`);
    lines.push(`• Concluídas: *${data.bookings.completed}*`);
    lines.push(`• Canceladas: *${data.bookings.cancelled}*`);
    if (data.bookings.topServices.length) {
      lines.push("", "*Serviços mais procurados:*");
      data.bookings.topServices.forEach((s, i) => {
        lines.push(`${i + 1}. ${s.name} — ${s.count}`);
      });
    }
  } else {
    lines.push(`• Mensagens recebidas: *${data.general.messagesReceived}*`);
    lines.push(`• Novos leads: *${data.general.newLeads}*`);
    lines.push(`• Leads convertidos: *${data.general.convertedLeads}*`);
    lines.push(`• Total de contactos: *${data.general.totalContacts}*`);
  }

  return lines.join("\n");
}

router.get("/niche", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
  const period = normalizePeriod(req.query.period);
  try {
    const data = await computeNicheAnalytics(userId, period);
    return res.set("Cache-Control", "no-store").json({ success: true, data });
  } catch (err) {
    console.error("[Analytics] Failed to compute niche analytics:", err);
    return res.status(503).json({ success: false, error: "Não foi possível carregar as estatísticas." });
  }
});

router.post("/niche/send-report", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
  const period = normalizePeriod(req.body?.period);
  const niche = String(req.body?.niche || "general").toLowerCase();
  try {
    const { data: userRow } = await supabaseAdmin
      .from("users")
      .select("admin_phones, phone")
      .eq("id", userId)
      .maybeSingle();

    const rawTargets = String(userRow?.admin_phones || userRow?.phone || "")
      .split(/[\n,;]+/)
      .map((s) => normalizeContactPhone(s))
      .filter((s): s is string => Boolean(s));

    const uniqueTargets = Array.from(new Set(rawTargets));
    if (!uniqueTargets.length) {
      return res.status(400).json({
        success: false,
        error: "Configura o teu número de administrador em Configurações → Meu Perfil para receber relatórios no WhatsApp.",
      });
    }

    const stats = await computeNicheAnalytics(userId, period);
    const message = formatReportMessage(stats, niche);

    let sent = 0;
    for (const phone of uniqueTargets) {
      try {
        await whatsappManager.sendMessage(userId, `${phone}@s.whatsapp.net`, message);
        sent++;
      } catch (sendErr) {
        console.warn("[Analytics] Failed to send report to admin phone:", phone, sendErr);
      }
    }
    if (!sent) {
      return res.status(503).json({ success: false, error: "Não foi possível enviar o relatório. Verifica se o WhatsApp está ligado." });
    }
    return res.json({ success: true, sent, preview: message });
  } catch (err) {
    console.error("[Analytics] send-report failed:", err);
    return res.status(503).json({ success: false, error: "Erro ao enviar relatório." });
  }
});

const lastDailyReportSentDay = new Map<string, string>();

export async function runDailyWhatsAppReports(now = new Date()): Promise<void> {
  const hour = Number(formatInTimeZone(now, MAPUTO_TZ, "HH"));
  if (hour !== 20) return;
  const todayKey = formatInTimeZone(now, MAPUTO_TZ, "yyyy-MM-dd");

  const { data: users } = await supabaseAdmin
    .from("users")
    .select("id, admin_phones, phone")
    .or("admin_phones.not.is.null,phone.not.is.null");

  const { generateNicheReport } = await import("../services/nicheReports.ts");
  const { isUserPlanActive } = await import("../middleware/planGuard.ts");

  for (const userRow of users || []) {
    const userId = String(userRow.id || "");
    if (!userId || lastDailyReportSentDay.get(userId) === todayKey) continue;

    // Skip legacy report if user configured the new Niche Reports scheduler
    const { data: nicheCfg } = await supabaseAdmin
      .from("niche_report_settings")
      .select("enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (nicheCfg?.enabled === true) {
      lastDailyReportSentDay.set(userId, todayKey);
      continue;
    }

    // Persistent DB dedup (survives Docker rebuilds & restarts!)
    const dedupKey = `daily_report:${userId}:${todayKey}`;
    const { data: alreadyLogged } = await supabaseAdmin
      .from("logs")
      .select("id")
      .eq("category", "daily_report_sent")
      .eq("message", dedupKey)
      .limit(1)
      .maybeSingle();
    if (alreadyLogged?.id) {
      lastDailyReportSentDay.set(userId, todayKey);
      continue;
    }

    const targets = Array.from(new Set(
      String(userRow.admin_phones || userRow.phone || "")
        .split(/[\n,;]+/)
        .map((s) => normalizeContactPhone(s))
        .filter((s): s is string => Boolean(s))
    ));
    if (!targets.length) continue;
    if (whatsappManager.getSession(userId)?.status !== "connected") continue;

    try {
      if (!(await isUserPlanActive(userId))) continue;
      const { data: company } = await supabaseAdmin
        .from("company_profile")
        .select("type")
        .eq("user_id", userId)
        .maybeSingle();
      const rawType = String(company?.type || "general").toLowerCase();
      const niche = (["retail", "restaurant", "clinic", "services", "general"].includes(rawType)
        ? rawType
        : "general") as "retail" | "restaurant" | "clinic" | "services" | "general";

      const report = await generateNicheReport({
        userId,
        reportType: "daily",
        niche,
        timezone: MAPUTO_TZ,
        includeStockAlerts: true,
        includeChannelSplit: true,
      });
      for (const phone of targets) {
        await whatsappManager.sendMessage(userId, `${phone}@s.whatsapp.net`, report.message);
      }
      lastDailyReportSentDay.set(userId, todayKey);
      await supabaseAdmin.from("logs").insert({
        user_id: userId,
        level: "info",
        source: "backend",
        category: "daily_report_sent",
        message: dedupKey,
        details: { dateKey: todayKey, niche },
      });
    } catch (err) {
      console.warn("[Analytics] Daily report failed for user:", userId, err);
    }
  }
}

export default router;
