import express from "express";
import type { AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";

const router = express.Router();

type Period = "day" | "week" | "month";

function getRange(period: string | undefined): { period: Period; sinceIso: string; days: number } {
  const p: Period = period === "day" || period === "month" ? period : "week";
  const now = new Date();
  const days = p === "day" ? 1 : p === "week" ? 7 : 30;
  const since = new Date(now.getTime() - (days - 1) * 86_400_000);
  since.setHours(0, 0, 0, 0);
  return { period: p, sinceIso: since.toISOString(), days };
}

function dayKey(iso: string) {
  return String(iso || "").slice(0, 10);
}

function csvCell(v: unknown) {
  const s = String(v ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

async function buildSummary(userId: string, rawPeriod?: string) {
  const { period, sinceIso, days } = getRange(rawPeriod);

  const [productsRes, ordersRes, apptsRes] = await Promise.all([
    supabaseAdmin
      .from("products")
      .select("id,name,price,currency,stock,category,is_active")
      .eq("user_id", userId)
      .order("stock", { ascending: true })
      .limit(200),
    supabaseAdmin
      .from("orders")
      .select("*")
      .eq("user_id", userId)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(500),
    supabaseAdmin
      .from("appointments")
      .select("*")
      .eq("user_id", userId)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  const products = (productsRes.data ?? []) as any[];
  const orders = (ordersRes.data ?? []) as any[];
  const appointments = (apptsRes.data ?? []) as any[];

  // Tenta ler order_items se a tabela existir
  const orderIds = orders.map((o) => o.id).filter(Boolean);
  let orderItems: any[] = [];
  if (orderIds.length) {
    const itemsRes = await supabaseAdmin
      .from("order_items")
      .select("*")
      .in("order_id", orderIds.slice(0, 300));
    if (!itemsRes.error && itemsRes.data) orderItems = itemsRes.data;
  }

  const productById = new Map(products.map((p) => [p.id, p]));
  const salesByProduct = new Map<string, { name: string; units: number; revenue: number; stock: number }>();

  for (const p of products) {
    salesByProduct.set(p.id, { name: p.name, units: 0, revenue: 0, stock: Number(p.stock ?? 0) });
  }

  const paidOrders = orders.filter((o) => !["cancelled", "rejected"].includes(String(o.status || "").toLowerCase()));
  let revenue = 0;
  let totalUnits = 0;

  for (const o of paidOrders) {
    const amt = Number(o.total_amount ?? o.amount ?? o.total ?? 0);
    if (Number.isFinite(amt)) revenue += amt;
  }

  if (orderItems.length) {
    for (const it of orderItems) {
      const qty = Math.max(1, Number(it.quantity ?? it.qty ?? 1));
      const price = Number(it.unit_price ?? it.price ?? 0);
      const pid = it.product_id || "";
      const name = it.product_name || productById.get(pid)?.name || "Produto";
      const cur = salesByProduct.get(pid) ?? { name, units: 0, revenue: 0, stock: Number(productById.get(pid)?.stock ?? 0) };
      cur.units += qty;
      cur.revenue += qty * price;
      salesByProduct.set(pid || name, cur);
      totalUnits += qty;
    }
  } else {
    for (const o of paidOrders) {
      const qty = Math.max(1, Number(o.quantity ?? 1));
      const pid = o.product_id || "";
      const name = o.product_name || productById.get(pid)?.name || "Pedido";
      const amt = Number(o.total_amount ?? o.amount ?? o.total ?? 0);
      const cur = salesByProduct.get(pid || name) ?? { name, units: 0, revenue: 0, stock: Number(productById.get(pid)?.stock ?? 0) };
      cur.units += qty;
      cur.revenue += amt;
      salesByProduct.set(pid || name, cur);
      totalUnits += qty;
    }
  }

  // Série temporal por dia
  const buckets = new Map<string, { date: string; label: string; orders: number; revenue: number; appointments: number }>();
  const start = new Date(sinceIso);
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("pt-MZ", { day: "2-digit", month: "2-digit" });
    buckets.set(key, { date: key, label, orders: 0, revenue: 0, appointments: 0 });
  }
  for (const o of paidOrders) {
    const b = buckets.get(dayKey(o.created_at));
    if (b) {
      b.orders += 1;
      b.revenue += Number(o.total_amount ?? o.amount ?? o.total ?? 0) || 0;
    }
  }
  for (const a of appointments) {
    const b = buckets.get(dayKey(a.created_at));
    if (b) b.appointments += 1;
  }

  const topProducts = [...salesByProduct.values()]
    .filter((x) => x.units > 0 || x.revenue > 0)
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
    .slice(0, 8);

  const stockLevels = products
    .filter((p) => p.is_active !== false)
    .slice(0, 12)
    .map((p) => ({ id: p.id, name: p.name, stock: Number(p.stock ?? 0), price: Number(p.price ?? 0), currency: p.currency || "MT" }));

  const transactions = [
    ...orders.map((o) => ({
      date: o.created_at,
      type: "venda",
      reference: o.order_number || String(o.id || "").slice(0, 8),
      customer: o.customer_name || o.customer_phone || "Cliente",
      item: o.product_name || productById.get(o.product_id)?.name || "Pedido",
      quantity: Number(o.quantity ?? 1),
      amount: Number(o.total_amount ?? o.amount ?? o.total ?? 0) || 0,
      status: o.status || "pending",
    })),
    ...appointments.map((a) => ({
      date: a.created_at,
      type: "atendimento",
      reference: String(a.id || "").slice(0, 8),
      customer: a.customer_name || a.customer_phone || "Cliente",
      item: a.service_name || a.title || "Marcação",
      quantity: 1,
      amount: Number(a.price ?? 0) || 0,
      status: a.status || "scheduled",
    })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return {
    period,
    sinceIso,
    totals: {
      revenue,
      ordersCount: paidOrders.length,
      appointmentsCount: appointments.length,
      totalUnitsSold: totalUnits,
      activeProducts: products.filter((p) => p.is_active !== false).length,
      lowStockCount: products.filter((p) => p.is_active !== false && Number(p.stock ?? 0) <= 5).length,
    },
    series: [...buckets.values()],
    topProducts,
    stockLevels,
    transactions: transactions.slice(0, 50),
  };
}

router.get("/niche-summary", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Não autenticado." });
  try {
    const data = await buildSummary(userId, String(req.query.period || "week"));
    return res.set("Cache-Control", "no-store").json({ success: true, data });
  } catch (err) {
    console.error("[Analytics] Erro:", err);
    return res.status(503).json({ error: "Não foi possível carregar as estatísticas." });
  }
});

router.get("/report.csv", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Não autenticado." });
  try {
    const summary = await buildSummary(userId, String(req.query.period || "week"));
    const header = ["Data", "Tipo", "Referencia", "Cliente", "Item", "Qtd", "Valor_MT", "Estado"].join(",");
    const lines = summary.transactions.map((t) =>
      [t.date, t.type, t.reference, t.customer, t.item, t.quantity, t.amount, t.status].map(csvCell).join(",")
    );
    const csv = [header, ...lines].join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="relatorio-agentx-${summary.period}.csv"`);
    return res.send("\uFEFF" + csv);
  } catch (err) {
    console.error("[Analytics] Erro CSV:", err);
    return res.status(503).json({ error: "Falha ao exportar relatório." });
  }
});

export default router;
