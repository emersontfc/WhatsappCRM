import { supabaseAdmin } from "../supabaseAdmin.ts";

export type ReportType = "daily" | "weekly" | "monthly";
export type ReportNiche = "retail" | "restaurant" | "clinic" | "services" | "general";

export interface NicheReportSettings {
  user_id: string;
  niche: ReportNiche;
  enabled: boolean;
  send_hour: number;
  send_minute: number;
  timezone: string;
  daily_enabled: boolean;
  weekly_enabled: boolean;
  weekly_day: number;
  monthly_enabled: boolean;
  monthly_day: number;
  recipient_phone: string | null;
  include_stock_alerts: boolean;
  include_channel_split: boolean;
  last_daily_sent_at: string | null;
  last_weekly_sent_at: string | null;
  last_monthly_sent_at: string | null;
}

export const DEFAULT_REPORT_SETTINGS = (userId: string): NicheReportSettings => ({
  user_id: userId,
  niche: "retail",
  enabled: false,
  send_hour: 20,
  send_minute: 0,
  timezone: "Africa/Maputo",
  daily_enabled: true,
  weekly_enabled: true,
  weekly_day: 0,
  monthly_enabled: true,
  monthly_day: 1,
  recipient_phone: null,
  include_stock_alerts: true,
  include_channel_split: true,
  last_daily_sent_at: null,
  last_weekly_sent_at: null,
  last_monthly_sent_at: null,
});

const METHOD_LABELS: Record<string, string> = {
  mpesa: "M-Pesa",
  emola: "e-Mola",
  cash: "Dinheiro",
  card: "Cartão",
  transfer: "Transferência",
  reference: "Referência",
  other: "Outro",
};

const NICHE_TITLES: Record<ReportNiche, string> = {
  retail: "Loja & Comércio",
  restaurant: "Restaurante & Takeaway",
  clinic: "Clínica & Saúde",
  services: "Serviços",
  general: "Geral",
};

const TYPE_LABELS: Record<ReportType, string> = {
  daily: "Diário",
  weekly: "Semanal",
  monthly: "Mensal",
};

function formatMT(val: number): string {
  return `${Math.round(Number(val || 0)).toLocaleString("pt-MZ")} MT`;
}

function safeTimezone(tz?: string | null): string {
  const candidate = (tz || "Africa/Maputo").trim();
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return "Africa/Maputo";
  }
}

export function getLocalParts(date: Date, timeZone: string) {
  const tz = safeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour === "24" ? 0 : map.hour),
    minute: Number(map.minute),
    weekday: weekdayMap[map.weekday] ?? 0,
    dateKey: `${map.year}-${map.month}-${map.day}`,
    tz,
  };
}

function periodBounds(type: ReportType, now = new Date()): {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
} {
  const end = now;
  const days = type === "daily" ? 1 : type === "weekly" ? 7 : 30;
  const ms = days * 24 * 60 * 60 * 1000;
  const start = new Date(end.getTime() - ms);
  const prevEnd = start;
  const prevStart = new Date(prevEnd.getTime() - ms);
  return { start, end, prevStart, prevEnd };
}

function formatDateShort(date: Date, tz: string): string {
  return new Intl.DateTimeFormat("pt-MZ", {
    timeZone: safeTimezone(tz),
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

function formatPctDelta(current: number, previous: number): string {
  if (previous <= 0) return current > 0 ? "+100% vs anterior" : "estável";
  const delta = ((current - previous) / previous) * 100;
  const sign = delta >= 0 ? "+" : "";
  return `${sign}${delta.toFixed(0)}% vs anterior`;
}

export interface GeneratedReport {
  reportType: ReportType;
  niche: ReportNiche;
  periodStart: string;
  periodEnd: string;
  message: string;
  metrics: Record<string, any>;
}

export async function generateNicheReport(params: {
  userId: string;
  reportType: ReportType;
  niche?: ReportNiche;
  timezone?: string;
  includeStockAlerts?: boolean;
  includeChannelSplit?: boolean;
}): Promise<GeneratedReport> {
  const { userId, reportType } = params;
  const niche: ReportNiche = params.niche || "retail";
  const tz = safeTimezone(params.timezone);
  const includeStock = params.includeStockAlerts !== false;
  const includeChannels = params.includeChannelSplit !== false;

  const { start, end, prevStart, prevEnd } = periodBounds(reportType);
  const since30d = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [
    { data: orders },
    { data: prevOrders },
    { data: appointments },
    { data: products },
    { data: movementsPeriod },
    { data: movements30d },
  ] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select("id, total_amount, status, channel, payment_method, payment_status, created_at, order_items(product_name, quantity, total_price)")
      .eq("user_id", userId)
      .gte("created_at", start.toISOString())
      .lte("created_at", end.toISOString()),
    supabaseAdmin
      .from("orders")
      .select("total_amount, status, payment_status")
      .eq("user_id", userId)
      .gte("created_at", prevStart.toISOString())
      .lt("created_at", prevEnd.toISOString()),
    niche === "clinic" || niche === "services" || niche === "general"
      ? supabaseAdmin
          .from("appointments")
          .select("id, status, service_name, starts_at")
          .eq("user_id", userId)
          .gte("starts_at", start.toISOString())
          .lte("starts_at", end.toISOString())
      : Promise.resolve({ data: [] as any[] }),
    includeStock
      ? supabaseAdmin
          .from("products")
          .select("id, name, stock, min_stock, unit_cost, track_stock")
          .eq("user_id", userId)
          .eq("is_active", true)
      : Promise.resolve({ data: [] as any[] }),
    includeStock
      ? supabaseAdmin
          .from("stock_movements")
          .select("movement_type, quantity_delta")
          .eq("user_id", userId)
          .in("movement_type", ["restock", "shrinkage", "adjustment", "return"])
          .gte("created_at", start.toISOString())
          .lte("created_at", end.toISOString())
      : Promise.resolve({ data: [] as any[] }),
    includeStock
      ? supabaseAdmin
          .from("stock_movements")
          .select("product_id, quantity_delta")
          .eq("user_id", userId)
          .in("movement_type", ["whatsapp_sale", "pos_sale"])
          .gte("created_at", since30d)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const currentOrders = (orders ?? []).filter((o: any) => o.status !== "cancelled" && o.status !== "expired");
  const validPrevOrders = (prevOrders ?? []).filter((o: any) => o.status !== "cancelled" && o.status !== "expired");

  let totalRevenue = 0;
  let paidCount = 0;
  let pendingCount = 0;
  const channelRevenue: Record<string, { count: number; total: number }> = {
    whatsapp: { count: 0, total: 0 },
    pos: { count: 0, total: 0 },
    other: { count: 0, total: 0 },
  };
  const paymentBreakdown: Record<string, number> = {};
  const productAgg = new Map<string, { qty: number; revenue: number }>();
  const hourCount = new Map<number, number>();

  for (const o of currentOrders as any[]) {
    const amount = Number(o.total_amount ?? 0);
    totalRevenue += amount;

    const isPaid = o.payment_status === "paid" || o.status === "paid" || o.status === "fulfilled";
    if (isPaid) paidCount++;
    else pendingCount++;

    const ch = o.channel === "pos" ? "pos" : o.channel === "whatsapp" ? "whatsapp" : "other";
    channelRevenue[ch].count++;
    channelRevenue[ch].total += amount;

    const pm = String(o.payment_method || "other").toLowerCase();
    paymentBreakdown[pm] = (paymentBreakdown[pm] ?? 0) + amount;

    const hour = getLocalParts(new Date(o.created_at), tz).hour;
    hourCount.set(hour, (hourCount.get(hour) ?? 0) + 1);

    for (const item of o.order_items ?? []) {
      const name = String(item.product_name || "Item");
      const cur = productAgg.get(name) ?? { qty: 0, revenue: 0 };
      cur.qty += Number(item.quantity ?? 0);
      cur.revenue += Number(item.total_price ?? 0);
      productAgg.set(name, cur);
    }
  }

  const prevRevenue = validPrevOrders.reduce((acc: number, o: any) => acc + Number(o.total_amount ?? 0), 0);
  const orderCount = currentOrders.length;
  const avgTicket = orderCount > 0 ? totalRevenue / orderCount : 0;
  const deltaText = formatPctDelta(totalRevenue, prevRevenue);

  const topItems = [...productAgg.entries()]
    .map(([name, stats]) => ({ name, qty: stats.qty, revenue: stats.revenue }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  let peakHour: number | null = null;
  let peakHourOrders = 0;
  for (const [h, cnt] of hourCount.entries()) {
    if (cnt > peakHourOrders) {
      peakHourOrders = cnt;
      peakHour = h;
    }
  }

  // Appointment metrics (clinic/services)
  const apptRows = appointments ?? [];
  const apptCompleted = apptRows.filter((a: any) => a.status === "completed" || a.status === "confirmed").length;
  const apptCancelled = apptRows.filter((a: any) => a.status === "cancelled").length;

  // Smart stock metrics
  let tiedUpValue = 0;
  const lowStockList: Array<{ name: string; stock: number; minStock: number; daysLeft: number | null }> = [];
  if (includeStock) {
    const sold30 = new Map<string, number>();
    for (const m of movements30d ?? []) {
      const pid = String((m as any).product_id || "");
      sold30.set(pid, (sold30.get(pid) ?? 0) + Math.abs(Number((m as any).quantity_delta || 0)));
    }
    for (const p of products ?? []) {
      const row = p as any;
      if (row.track_stock === false) continue;
      const stock = Number(row.stock ?? 0);
      const minStock = Number(row.min_stock ?? 0);
      const cost = Number(row.unit_cost ?? 0);
      tiedUpValue += Math.max(stock, 0) * (Number.isFinite(cost) ? cost : 0);
      const vel = (sold30.get(String(row.id)) ?? 0) / 30;
      const daysLeft = vel > 0 ? (stock <= 0 ? 0 : Math.round(stock / vel)) : null;
      if (stock <= minStock) {
        lowStockList.push({ name: String(row.name), stock, minStock, daysLeft });
      }
    }
  }

  const restockUnits = (movementsPeriod ?? [])
    .filter((m: any) => m.movement_type === "restock")
    .reduce((acc: number, m: any) => acc + Math.abs(Number(m.quantity_delta || 0)), 0);
  const shrinkageUnits = (movementsPeriod ?? [])
    .filter((m: any) => m.movement_type === "shrinkage")
    .reduce((acc: number, m: any) => acc + Math.abs(Number(m.quantity_delta || 0)), 0);

  // Build crisp WhatsApp message in pt-MZ
  const periodLabel =
    reportType === "daily"
      ? formatDateShort(end, tz)
      : `${formatDateShort(start, tz)} – ${formatDateShort(end, tz)}`;

  const lines: string[] = [
    `📊 *Relatório ${TYPE_LABELS[reportType]} — ${NICHE_TITLES[niche]}*`,
    `Período: ${periodLabel} (${tz})`,
    "",
    `💰 *Faturação:* ${formatMT(totalRevenue)} (${deltaText})`,
    `🧾 *Pedidos:* ${orderCount} (${paidCount} pagos · ${pendingCount} pendentes)`,
    `🎯 *Ticket médio:* ${formatMT(avgTicket)}`,
  ];

  if (niche === "clinic" || niche === "services") {
    lines.push(
      `📅 *Marcações:* ${apptRows.length} total (${apptCompleted} concluídas/confirmadas · ${apptCancelled} canceladas)`
    );
  }

  if (niche === "restaurant" && peakHour !== null) {
    lines.push(`⏰ *Horário de pico:* ${String(peakHour).padStart(2, "0")}h (${peakHourOrders} pedidos)`);
  }

  if (includeChannels && orderCount > 0) {
    lines.push(
      "",
      "*Canais de venda*",
      `• WhatsApp: ${channelRevenue.whatsapp.count} (${formatMT(channelRevenue.whatsapp.total)})`,
      `• Balcão / PDV: ${channelRevenue.pos.count} (${formatMT(channelRevenue.pos.total)})`
    );
    if (channelRevenue.other.count > 0) {
      lines.push(`• Outros: ${channelRevenue.other.count} (${formatMT(channelRevenue.other.total)})`);
    }
  }

  const pmEntries = Object.entries(paymentBreakdown).sort((a, b) => b[1] - a[1]);
  if (pmEntries.length > 0) {
    lines.push("", "*Métodos de pagamento*");
    for (const [k, amt] of pmEntries) {
      lines.push(`• ${METHOD_LABELS[k] || k}: ${formatMT(amt)}`);
    }
  }

  if (topItems.length > 0) {
    const label = niche === "restaurant" ? "Top pratos/itens" : niche === "clinic" ? "Serviços mais procurados" : "Top 5 mais vendidos";
    lines.push("", `*${label}*`);
    topItems.forEach((it, idx) => {
      lines.push(`${idx + 1}. ${it.name} — ${it.qty} un (${formatMT(it.revenue)})`);
    });
  }

  if (includeStock) {
    lines.push("", "*Stock Inteligente*");
    lines.push(`• Valor imobilizado: ${formatMT(tiedUpValue)}`);
    if (restockUnits > 0 || shrinkageUnits > 0) {
      lines.push(`• Movimentos: +${restockUnits} reposição · -${shrinkageUnits} quebras`);
    }
    if (lowStockList.length > 0) {
      lines.push(`• ⚠️ *Stock crítico (${lowStockList.length}):*`);
      for (const s of lowStockList.slice(0, 6)) {
        const forecast = s.daysLeft !== null ? ` · dura ~${s.daysLeft}d` : "";
        lines.push(`  - ${s.name}: ${s.stock} un (mín. ${s.minStock})${forecast}`);
      }
    } else {
      lines.push("• Sem alertas de stock crítico neste período.");
    }
  }

  lines.push("", "— _Enviado automaticamente pelo AgentX 2.0_");

  const metrics = {
    total_revenue: Number(totalRevenue.toFixed(2)),
    previous_revenue: Number(prevRevenue.toFixed(2)),
    order_count: orderCount,
    paid_count: paidCount,
    pending_count: pendingCount,
    avg_ticket: Number(avgTicket.toFixed(2)),
    channel_split: channelRevenue,
    payment_breakdown: paymentBreakdown,
    top_items: topItems,
    peak_hour: peakHour,
    appointments: { total: apptRows.length, completed: apptCompleted, cancelled: apptCancelled },
    stock: {
      tied_up_value: Number(tiedUpValue.toFixed(2)),
      low_stock_count: lowStockList.length,
      restock_units: restockUnits,
      shrinkage_units: shrinkageUnits,
    },
  };

  return {
    reportType,
    niche,
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    message: lines.join("\n"),
    metrics,
  };
}
