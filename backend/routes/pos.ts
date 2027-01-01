import express from "express";
import { randomBytes } from "node:crypto";
import { loadCommerceScope, requireCommerceRole, type CommerceRequest } from "../middleware/commerceScope.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { sendOrderReceiptViaWhatsApp } from "./receipts.ts";
import { evaluateAndTagVip } from "../services/vipAutoTag.ts";

const router = express.Router();
router.use(loadCommerceScope);

const salesTeam = requireCommerceRole("owner", "operator");
const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const VALID_PAYMENT_METHODS = new Set(["cash", "mpesa", "emola", "card", "transfer", "other"]);
const VALID_MANUAL_MOVEMENTS = new Set(["restock", "shrinkage", "adjustment", "return"]);
const ALL_MOVEMENT_TYPES = new Set([
  "whatsapp_sale",
  "pos_sale",
  "restock",
  "shrinkage",
  "adjustment",
  "return",
]);

interface PosItemInput {
  product_id: string;
  quantity: number;
}

interface PosSaleResult {
  order_id: string;
  order_number: string;
  product_id: string;
  product_name?: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  previous_stock: number;
  new_stock: number;
  movement_id: string | null;
  channel: string;
  payment_method: string;
  payment_status: string;
}

async function executePosSaleItem(params: {
  accountId: string;
  actorId: string;
  productId: string;
  quantity: number;
  paymentMethod: string;
  posNote: string | null;
  allowNegative: boolean;
}): Promise<PosSaleResult> {
  const { accountId, actorId, productId, quantity, paymentMethod, posNote, allowNegative } = params;

  // Try atomic RPC first
  const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc("record_pos_sale", {
    p_user_id: accountId,
    p_product_id: productId,
    p_quantity: quantity,
    p_payment_method: paymentMethod,
    p_pos_note: posNote,
    p_allow_negative: allowNegative,
    p_recorded_by: actorId,
  });

  if (!rpcError && rpcData && typeof rpcData === "object") {
    const r = rpcData as Record<string, any>;
    return {
      order_id: String(r.order_id ?? ""),
      order_number: String(r.order_number ?? ""),
      product_id: String(r.product_id ?? productId),
      product_name: r.product_name ? String(r.product_name) : undefined,
      quantity: Number(r.quantity ?? quantity),
      unit_price: Number(r.unit_price ?? 0),
      total_amount: Number(r.total_amount ?? 0),
      previous_stock: Number(r.previous_stock ?? 0),
      new_stock: Number(r.new_stock ?? 0),
      movement_id: r.movement_id ? String(r.movement_id) : null,
      channel: String(r.channel ?? "pos"),
      payment_method: String(r.payment_method ?? paymentMethod),
      payment_status: String(r.payment_status ?? "paid"),
    };
  }

  // Propagate business validation errors directly (e.g., insufficient stock, product not found)
  const rpcCode = String((rpcError as any)?.code || "");
  const rpcMsg = String((rpcError as any)?.message || "");
  const isSignatureMismatch =
    rpcCode === "PGRST202" ||
    /could not find the function|function public\.record_pos_sale/i.test(rpcMsg);

  if (!isSignatureMismatch && rpcError) {
    const err = new Error(rpcMsg || "Não foi possível registar a venda.");
    (err as any).status = /stock|estoque|insuficiente|insufficient/i.test(rpcMsg)
      ? 409
      : /not found|não encontrado/i.test(rpcMsg)
        ? 404
        : 400;
    throw err;
  }

  console.warn("[POS] record_pos_sale RPC signature mismatch — using fallback:", rpcMsg);

  // Fallback path (preserves all migration 62 columns safely)
  const { data: product, error: prodErr } = await supabaseAdmin
    .from("products")
    .select("id, name, price, currency, stock, unit_cost, track_stock")
    .eq("id", productId)
    .eq("user_id", accountId)
    .maybeSingle();

  if (prodErr || !product) {
    const err = new Error("Produto não encontrado.");
    (err as any).status = 404;
    throw err;
  }

  const trackStock = product.track_stock !== false;
  const previousStock = Number(product.stock ?? 0);
  const newStock = trackStock ? previousStock - quantity : previousStock;

  if (trackStock && !allowNegative && newStock < 0) {
    const err = new Error(
      `Stock insuficiente para "${product.name}". Disponível: ${previousStock} un.`
    );
    (err as any).status = 409;
    throw err;
  }

  const unitPrice = Number(product.price ?? 0);
  const totalAmount = Number((unitPrice * quantity).toFixed(2));
  const orderNumber = `PDV-${randomBytes(4).toString("hex").toUpperCase()}`;

  if (trackStock) {
    const { error: updErr } = await supabaseAdmin
      .from("products")
      .update({ stock: newStock, updated_at: new Date().toISOString() })
      .eq("id", productId)
      .eq("user_id", accountId);
    if (updErr) throw updErr;
  }

  const { data: order, error: ordErr } = await supabaseAdmin
    .from("orders")
    .insert({
      user_id: accountId,
      order_number: orderNumber,
      customer_name: "Cliente de balcão",
      customer_phone: "",
      total_amount: totalAmount,
      currency: product.currency || "MT",
      status: "paid",
      channel: "pos",
      payment_method: paymentMethod,
      payment_status: "paid",
      pos_note: posNote,
      recorded_by: actorId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select("id, order_number")
    .single();
  if (ordErr || !order) throw ordErr || new Error("Falha ao criar pedido PDV.");

  await supabaseAdmin.from("order_items").insert({
    order_id: order.id,
    product_id: productId,
    product_name: product.name,
    quantity,
    unit_price: unitPrice,
    total_price: totalAmount,
  });

  let movementId: string | null = null;
  if (trackStock) {
    const { data: mov } = await supabaseAdmin
      .from("stock_movements")
      .insert({
        user_id: accountId,
        product_id: productId,
        movement_type: "pos_sale",
        quantity_delta: -quantity,
        previous_stock: previousStock,
        new_stock: newStock,
        unit_cost: product.unit_cost ?? null,
        unit_price: unitPrice,
        order_id: order.id,
        note: posNote || `Venda de balcão ${order.order_number}`,
        created_by: actorId,
      })
      .select("id")
      .maybeSingle();
    movementId = mov?.id ? String(mov.id) : null;
  }

  return {
    order_id: String(order.id),
    order_number: String(order.order_number),
    product_id: productId,
    product_name: product.name,
    quantity,
    unit_price: unitPrice,
    total_amount: totalAmount,
    previous_stock: previousStock,
    new_stock: newStock,
    movement_id: movementId,
    channel: "pos",
    payment_method: paymentMethod,
    payment_status: "paid",
  };
}

async function executePosMultiItemSale(params: {
  accountId: string;
  actorId: string;
  items: PosItemInput[];
  paymentMethod: string;
  posNote: string | null;
  customerPhone: string | null;
  allowNegative: boolean;
}) {
  const { accountId, actorId, items, paymentMethod, posNote, customerPhone, allowNegative } = params;

  // Consolidate duplicate product IDs
  const qtyByProduct = new Map<string, number>();
  for (const it of items) {
    qtyByProduct.set(it.product_id, (qtyByProduct.get(it.product_id) ?? 0) + it.quantity);
  }
  const productIds = [...qtyByProduct.keys()];

  const { data: products, error: prodErr } = await supabaseAdmin
    .from("products")
    .select("id, name, price, currency, stock, unit_cost, track_stock")
    .eq("user_id", accountId)
    .in("id", productIds);

  if (prodErr) throw prodErr;
  const prodMap = new Map<string, any>();
  for (const p of products ?? []) prodMap.set(String((p as any).id), p);

  // Validate ALL items before writing anything
  const plan: Array<{
    product: any;
    quantity: number;
    previousStock: number;
    newStock: number;
    unitPrice: number;
    lineTotal: number;
    trackStock: boolean;
  }> = [];

  for (const [productId, quantity] of qtyByProduct.entries()) {
    const product = prodMap.get(productId);
    if (!product) {
      const err = new Error("Um dos produtos selecionados não foi encontrado.");
      (err as any).status = 404;
      throw err;
    }
    const trackStock = product.track_stock !== false;
    const previousStock = Number(product.stock ?? 0);
    const newStock = trackStock ? previousStock - quantity : previousStock;
    if (trackStock && !allowNegative && newStock < 0) {
      const err = new Error(
        `Stock insuficiente para "${product.name}". Disponível: ${previousStock} un.`
      );
      (err as any).status = 409;
      throw err;
    }
    const unitPrice = Number(product.price ?? 0);
    plan.push({
      product,
      quantity,
      previousStock,
      newStock,
      unitPrice,
      lineTotal: Number((unitPrice * quantity).toFixed(2)),
      trackStock,
    });
  }

  const totalAmount = Number(plan.reduce((acc, row) => acc + row.lineTotal, 0).toFixed(2));
  const currency = String(plan[0]?.product?.currency || "MT");
  const orderNumber = `PDV-${randomBytes(4).toString("hex").toUpperCase()}`;

  // Deduct stock per item
  const nowIso = new Date().toISOString();
  for (const row of plan) {
    if (!row.trackStock) continue;
    const { error: updErr } = await supabaseAdmin
      .from("products")
      .update({ stock: row.newStock, updated_at: nowIso })
      .eq("id", row.product.id)
      .eq("user_id", accountId);
    if (updErr) throw updErr;
  }

  // Create 1 consolidated order so 1 PDF receipt lists ALL items
  const { data: order, error: ordErr } = await supabaseAdmin
    .from("orders")
    .insert({
      user_id: accountId,
      order_number: orderNumber,
      customer_name: "Cliente de balcão",
      customer_phone: customerPhone || "",
      total_amount: totalAmount,
      currency,
      status: "paid",
      channel: "pos",
      payment_method: paymentMethod,
      payment_status: "paid",
      pos_note: posNote,
      recorded_by: actorId,
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select("id, order_number")
    .single();
  if (ordErr || !order) throw ordErr || new Error("Falha ao criar pedido PDV.");

  await supabaseAdmin.from("order_items").insert(
    plan.map((row) => ({
      order_id: order.id,
      product_id: row.product.id,
      product_name: row.product.name,
      quantity: row.quantity,
      unit_price: row.unitPrice,
      total_price: row.lineTotal,
    }))
  );

  for (const row of plan) {
    if (!row.trackStock) continue;
    await supabaseAdmin.from("stock_movements").insert({
      user_id: accountId,
      product_id: row.product.id,
      movement_type: "pos_sale",
      quantity_delta: -row.quantity,
      previous_stock: row.previousStock,
      new_stock: row.newStock,
      unit_cost: row.product.unit_cost ?? null,
      unit_price: row.unitPrice,
      order_id: order.id,
      note: posNote || `Venda de balcão ${order.order_number}`,
      created_by: actorId,
    });
  }

  return {
    order_id: String(order.id),
    order_number: String(order.order_number),
    total_amount: totalAmount,
    currency,
    payment_method: paymentMethod,
    payment_status: "paid",
    channel: "pos",
    items: plan.map((row) => ({
      product_id: String(row.product.id),
      product_name: String(row.product.name),
      quantity: row.quantity,
      unit_price: row.unitPrice,
      total_amount: row.lineTotal,
      previous_stock: row.previousStock,
      new_stock: row.newStock,
    })),
  };
}

// POST /api/pos/sales — Regista venda de balcão paga (1 item ou carrinho multi-item consolidado)
router.post(["/pos/sales", "/sales"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId, actorId } = req.commerce!;
  const body = req.body ?? {};

  const paymentMethodRaw = String(body.payment_method || "cash").toLowerCase().trim();
  const paymentMethod = VALID_PAYMENT_METHODS.has(paymentMethodRaw) ? paymentMethodRaw : "cash";
  const posNote = typeof body.pos_note === "string" && body.pos_note.trim() ? body.pos_note.trim().slice(0, 500) : null;
  const allowNegative = body.allow_negative === true;
  const rawPhone = typeof body.customer_phone === "string" ? body.customer_phone.trim() : "";
  const customerPhone = rawPhone ? normalizeContactPhone(rawPhone) || null : null;
  const sendWhatsAppReceipt = body.send_whatsapp_receipt === true;

  let items: PosItemInput[] = [];
  if (Array.isArray(body.items) && body.items.length > 0) {
    items = body.items.map((it: any) => ({
      product_id: String(it?.product_id || "").trim(),
      quantity: Number(it?.quantity ?? 0),
    }));
  } else if (body.product_id) {
    items = [
      {
        product_id: String(body.product_id).trim(),
        quantity: Number(body.quantity ?? 1),
      },
    ];
  }

  if (!items.length) {
    return res.status(400).json({ success: false, error: "Seleciona pelo menos um produto." });
  }
  for (const item of items) {
    if (!UUID_RE.test(item.product_id)) {
      return res.status(400).json({ success: false, error: "ID de produto inválido." });
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 9999) {
      return res.status(400).json({ success: false, error: "A quantidade deve ser um número inteiro positivo." });
    }
  }

  try {
    let orderId = "";
    let responsePayload: any;
    let totalAmount = 0;

    if (items.length === 1) {
      const r = await executePosSaleItem({
        accountId,
        actorId,
        productId: items[0].product_id,
        quantity: items[0].quantity,
        paymentMethod,
        posNote,
        allowNegative,
      });
      orderId = r.order_id;
      totalAmount = r.total_amount;
      if (customerPhone && orderId) {
        await supabaseAdmin
          .from("orders")
          .update({ customer_phone: customerPhone })
          .eq("id", orderId)
          .eq("user_id", accountId);
      }
      responsePayload = {
        ...r,
        items: [
          {
            product_id: r.product_id,
            product_name: r.product_name,
            quantity: r.quantity,
            unit_price: r.unit_price,
            total_amount: r.total_amount,
            previous_stock: r.previous_stock,
            new_stock: r.new_stock,
          },
        ],
      };
    } else {
      const consolidated = await executePosMultiItemSale({
        accountId,
        actorId,
        items,
        paymentMethod,
        posNote,
        customerPhone,
        allowNegative,
      });
      orderId = consolidated.order_id;
      totalAmount = consolidated.total_amount;
      responsePayload = consolidated;
    }

    let receiptSent = false;
    if (customerPhone) {
      void evaluateAndTagVip({ userId: accountId, customerPhone });
    }
    if (customerPhone && orderId && sendWhatsAppReceipt) {
      const sentRes = await sendOrderReceiptViaWhatsApp(accountId, orderId, customerPhone, "a4").catch(() => ({
        sent: false,
      }));
      receiptSent = Boolean(sentRes?.sent);
    }

    return res.status(201).json({
      success: true,
      data: responsePayload,
      summary: {
        count: items.length,
        total_amount: totalAmount,
        payment_method: paymentMethod,
        payment_status: "paid",
        channel: "pos",
        receipt_sent: receiptSent,
      },
    });
  } catch (err: any) {
    const status = Number(err?.status) || 500;
    console.error("[POS] POST /pos/sales error:", err?.message || err);
    return res.status(status).json({
      success: false,
      error: err?.message || "Erro ao registar venda de balcão.",
    });
  }
});

// GET /api/pos/sales — Histórico recente de vendas de balcão
router.get(["/pos/sales", "/sales"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  try {
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, total_amount, currency, status, channel, payment_method, payment_status, pos_note, created_at, order_items(id, product_id, product_name, quantity, unit_price, total_price)")
      .eq("user_id", accountId)
      .eq("channel", "pos")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return res.json({ success: true, data: data ?? [] });
  } catch (err: any) {
    console.error("[POS] GET /pos/sales error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Não foi possível carregar as vendas de balcão." });
  }
});

// GET /api/pos/today-summary — Fecho de caixa por data (hora de Maputo; default = hoje)
router.get(["/pos/today-summary", "/today-summary", "/pos/daily-summary"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  try {
    const rawDate = typeof req.query.date === "string" ? req.query.date.trim() : "";
    const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Maputo" }).format(new Date());
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayStr;
    const startOfDayIso = new Date(`${targetDate}T00:00:00+02:00`).toISOString();
    const endOfDayIso = new Date(`${targetDate}T23:59:59.999+02:00`).toISOString();

    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("order_number, total_amount, payment_method, payment_status, status, pos_note, created_at")
      .eq("user_id", accountId)
      .eq("channel", "pos")
      .gte("created_at", startOfDayIso)
      .lte("created_at", endOfDayIso)
      .order("created_at", { ascending: true });

    if (error) throw error;

    const byMethod: Record<string, number> = {
      cash: 0,
      mpesa: 0,
      emola: 0,
      card: 0,
      transfer: 0,
      other: 0,
    };
    let totalAmount = 0;
    let salesCount = 0;
    const sales: Array<{
      order_number: string;
      total_amount: number;
      payment_method: string;
      pos_note: string | null;
      created_at: string;
    }> = [];

    for (const row of data ?? []) {
      const r = row as any;
      if (r.status === "cancelled") continue;
      const amt = Number(r.total_amount ?? 0);
      totalAmount += amt;
      salesCount++;
      const pm = String(r.payment_method || "other").toLowerCase();
      if (pm in byMethod) byMethod[pm] += amt;
      else byMethod.other += amt;
      sales.push({
        order_number: String(r.order_number || ""),
        total_amount: Number(amt.toFixed(2)),
        payment_method: pm,
        pos_note: r.pos_note ? String(r.pos_note) : null,
        created_at: String(r.created_at || ""),
      });
    }

    return res.json({
      success: true,
      data: {
        date: targetDate,
        sales_count: salesCount,
        total_amount: Number(totalAmount.toFixed(2)),
        by_method: Object.fromEntries(
          Object.entries(byMethod).map(([k, v]) => [k, Number(v.toFixed(2))])
        ),
        sales,
      },
    });
  } catch (err: any) {
    console.error("[POS] GET /today-summary error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao calcular fecho de caixa." });
  }
});

// DELETE /api/pos/sales/:id — Apaga uma venda de balcão e repõe o stock dos itens
router.delete(["/pos/sales/:id", "/sales/:id"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const orderId = String(req.params.id || "").trim();
  if (!UUID_RE.test(orderId)) {
    return res.status(400).json({ success: false, error: "ID de venda inválido." });
  }

  try {
    const { data: order, error: oErr } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, channel, order_items(product_id, quantity)")
      .eq("id", orderId)
      .eq("user_id", accountId)
      .eq("channel", "pos")
      .maybeSingle();

    if (oErr) throw oErr;
    if (!order) {
      return res.status(404).json({ success: false, error: "Venda de balcão não encontrada." });
    }

    const updatedStocks: Array<{ product_id: string; new_stock: number }> = [];
    for (const item of ((order as any).order_items ?? []) as Array<{ product_id?: string; quantity?: number }>) {
      const pid = String(item.product_id || "");
      const qty = Number(item.quantity || 0);
      if (!pid || qty <= 0) continue;

      const { data: prod } = await supabaseAdmin
        .from("products")
        .select("id, stock, track_stock")
        .eq("id", pid)
        .eq("user_id", accountId)
        .maybeSingle();

      if (prod && prod.track_stock !== false) {
        const nextStock = Number(prod.stock ?? 0) + qty;
        await supabaseAdmin
          .from("products")
          .update({ stock: nextStock, updated_at: new Date().toISOString() })
          .eq("id", pid)
          .eq("user_id", accountId);
        updatedStocks.push({ product_id: pid, new_stock: nextStock });
      }
    }

    await supabaseAdmin.from("stock_movements").delete().eq("order_id", orderId).eq("user_id", accountId);
    await supabaseAdmin.from("order_items").delete().eq("order_id", orderId);
    const { error: delErr } = await supabaseAdmin
      .from("orders")
      .delete()
      .eq("id", orderId)
      .eq("user_id", accountId)
      .eq("channel", "pos");
    if (delErr) throw delErr;

    return res.json({ success: true, deleted: orderId, updated_stocks: updatedStocks });
  } catch (err: any) {
    console.error("[POS] DELETE /pos/sales/:id error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Não foi possível apagar a venda." });
  }
});

// GET /api/stock/summary — Stock baixo, valor imobilizado e previsão de rutura (30 dias)
router.get(["/stock/summary", "/summary"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const sinceIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  try {
    const [{ data: products, error: pErr }, { data: movements, error: mErr }] = await Promise.all([
      supabaseAdmin
        .from("products")
        .select("id, name, sku, category, stock, min_stock, unit_cost, price, currency, track_stock, is_active")
        .eq("user_id", accountId)
        .eq("is_active", true)
        .order("stock", { ascending: true }),
      supabaseAdmin
        .from("stock_movements")
        .select("product_id, movement_type, quantity_delta")
        .eq("user_id", accountId)
        .in("movement_type", ["whatsapp_sale", "pos_sale"])
        .gte("created_at", sinceIso),
    ]);

    if (pErr) throw pErr;
    if (mErr) console.warn("[Stock] summary movements query warning:", mErr.message);

    // Aggregate 30-day outgoing units per product
    const sold30d = new Map<string, number>();
    for (const m of movements ?? []) {
      const pid = String((m as any).product_id || "");
      const qty = Math.abs(Number((m as any).quantity_delta || 0));
      if (pid && qty > 0) sold30d.set(pid, (sold30d.get(pid) ?? 0) + qty);
    }

    let totalStockValue = 0;
    let totalUnits = 0;
    const lowStock: Array<any> = [];
    const forecast: Array<any> = [];

    for (const p of products ?? []) {
      const row = p as any;
      const trackStock = row.track_stock !== false;
      const stock = Number(row.stock ?? 0);
      const minStock = Number(row.min_stock ?? 0);
      const unitCost = row.unit_cost !== null && row.unit_cost !== undefined ? Number(row.unit_cost) : 0;
      const soldLast30d = sold30d.get(String(row.id)) ?? 0;
      const dailyVelocity = soldLast30d / 30;
      const daysUntilStockout =
        trackStock && dailyVelocity > 0
          ? stock <= 0
            ? 0
            : Math.round(stock / dailyVelocity)
          : null;

      if (trackStock) {
        totalUnits += Math.max(stock, 0);
        totalStockValue += Math.max(stock, 0) * unitCost;
      }

      const item = {
        id: row.id,
        name: row.name,
        sku: row.sku ?? null,
        category: row.category ?? null,
        stock,
        min_stock: minStock,
        unit_cost: row.unit_cost !== null && row.unit_cost !== undefined ? Number(row.unit_cost) : null,
        price: Number(row.price ?? 0),
        currency: row.currency || "MT",
        track_stock: trackStock,
        sold_last_30d: soldLast30d,
        daily_velocity: Number(dailyVelocity.toFixed(2)),
        days_until_stockout: daysUntilStockout,
      };

      if (trackStock && stock <= minStock) {
        lowStock.push(item);
      }
      if (trackStock && daysUntilStockout !== null) {
        forecast.push(item);
      }
    }

    forecast.sort((a, b) => (a.days_until_stockout ?? 99999) - (b.days_until_stockout ?? 99999));

    return res.json({
      success: true,
      data: {
        total_products: (products ?? []).length,
        total_units: totalUnits,
        total_stock_value: Number(totalStockValue.toFixed(2)),
        low_stock_count: lowStock.length,
        low_stock_products: lowStock,
        stockout_forecast: forecast.slice(0, 20),
      },
    });
  } catch (err: any) {
    console.error("[Stock] GET /stock/summary error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao calcular o resumo de stock." });
  }
});

// GET /api/stock/movements — Histórico paginado de movimentos com filtros
router.get(["/stock/movements", "/movements"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const fromIdx = (page - 1) * limit;
  const toIdx = fromIdx + limit - 1;

  const productId = typeof req.query.product_id === "string" ? req.query.product_id.trim() : "";
  const movementType = typeof req.query.movement_type === "string" ? req.query.movement_type.trim() : "";
  const dateFrom = typeof req.query.date_from === "string" ? req.query.date_from.trim() : "";
  const dateTo = typeof req.query.date_to === "string" ? req.query.date_to.trim() : "";

  try {
    let query = supabaseAdmin
      .from("stock_movements")
      .select(
        "id, product_id, movement_type, quantity_delta, previous_stock, new_stock, unit_cost, unit_price, order_id, note, created_by, created_at, products(name, sku)",
        { count: "exact" }
      )
      .eq("user_id", accountId)
      .order("created_at", { ascending: false })
      .range(fromIdx, toIdx);

    if (productId && UUID_RE.test(productId)) {
      query = query.eq("product_id", productId);
    }
    if (movementType && ALL_MOVEMENT_TYPES.has(movementType)) {
      query = query.eq("movement_type", movementType);
    }
    if (dateFrom) {
      query = query.gte("created_at", dateFrom);
    }
    if (dateTo) {
      query = query.lte("created_at", dateTo);
    }

    const { data, error, count } = await query;
    if (error) throw error;

    return res.json({
      success: true,
      data: data ?? [],
      pagination: {
        page,
        limit,
        total: count ?? 0,
        total_pages: count ? Math.ceil(count / limit) : 0,
      },
    });
  } catch (err: any) {
    console.error("[Stock] GET /stock/movements error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao consultar histórico de movimentos." });
  }
});

// POST /api/stock/movements — Entrada/ajuste manual de stock
router.post(["/stock/movements", "/movements"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId, actorId } = req.commerce!;
  const body = req.body ?? {};

  const productId = String(body.product_id || "").trim();
  const movementType = String(body.movement_type || "").trim();
  const rawQty = Number(body.quantity ?? body.quantity_delta ?? 0);
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;
  const unitCostInput =
    body.unit_cost !== undefined && body.unit_cost !== null && String(body.unit_cost).trim() !== ""
      ? Number(body.unit_cost)
      : undefined;

  if (!UUID_RE.test(productId)) {
    return res.status(400).json({ success: false, error: "Produto inválido." });
  }
  if (!VALID_MANUAL_MOVEMENTS.has(movementType)) {
    return res.status(400).json({
      success: false,
      error: "Tipo de movimento inválido. Usa: restock, shrinkage, adjustment ou return.",
    });
  }
  if (!Number.isInteger(rawQty) || rawQty === 0) {
    return res.status(400).json({
      success: false,
      error: "Indica uma quantidade inteira diferente de zero.",
    });
  }
  if (unitCostInput !== undefined && (!Number.isFinite(unitCostInput) || unitCostInput < 0)) {
    return res.status(400).json({ success: false, error: "Custo unitário inválido." });
  }

  // Normalize sign according to movement type
  let quantityDelta = rawQty;
  if (movementType === "restock" || movementType === "return") {
    quantityDelta = Math.abs(rawQty);
  } else if (movementType === "shrinkage") {
    quantityDelta = -Math.abs(rawQty);
  }

  try {
    const { data: product, error: prodErr } = await supabaseAdmin
      .from("products")
      .select("id, name, stock, unit_cost, price")
      .eq("id", productId)
      .eq("user_id", accountId)
      .maybeSingle();

    if (prodErr || !product) {
      return res.status(404).json({ success: false, error: "Produto não encontrado." });
    }

    const previousStock = Number(product.stock ?? 0);
    const newStock = Math.max(0, previousStock + quantityDelta);
    const appliedDelta = newStock - previousStock;

    const updatePatch: Record<string, any> = {
      stock: newStock,
      updated_at: new Date().toISOString(),
    };
    if (unitCostInput !== undefined) {
      updatePatch.unit_cost = unitCostInput;
    }

    const { error: updErr } = await supabaseAdmin
      .from("products")
      .update(updatePatch)
      .eq("id", productId)
      .eq("user_id", accountId);
    if (updErr) throw updErr;

    const { data: movement, error: movErr } = await supabaseAdmin
      .from("stock_movements")
      .insert({
        user_id: accountId,
        product_id: productId,
        movement_type: movementType,
        quantity_delta: appliedDelta,
        previous_stock: previousStock,
        new_stock: newStock,
        unit_cost: unitCostInput !== undefined ? unitCostInput : (product.unit_cost ?? null),
        unit_price: product.price ?? null,
        note,
        created_by: actorId,
      })
      .select("*")
      .single();

    if (movErr) throw movErr;

    return res.status(201).json({
      success: true,
      data: {
        movement,
        product: {
          id: productId,
          name: product.name,
          previous_stock: previousStock,
          new_stock: newStock,
        },
      },
    });
  } catch (err: any) {
    console.error("[Stock] POST /stock/movements error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Não foi possível registar o movimento de stock." });
  }
});

// =============================================================================
// TESOURARIA DO PDV — Turnos de Caixa, Reforços/Sangrias & Contas a Receber
// =============================================================================
const isMissingAccountingTable = (err: unknown) => {
  const code = String((err as { code?: string })?.code || "");
  return code === "42P01" || code === "PGRST205";
};

// GET /api/pos/shifts/current — Turno aberto atual + movimentos + saldo esperado em numerário
router.get(["/pos/shifts/current", "/shifts/current"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  try {
    const { data: shift, error } = await supabaseAdmin
      .from("pos_cash_shifts")
      .select("*")
      .eq("user_id", accountId)
      .eq("status", "open")
      .order("opened_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      if (isMissingAccountingTable(error)) {
        return res.json({ success: true, data: { shift: null, movements: [], summary: null, migrationPending: true } });
      }
      throw error;
    }

    if (!shift) {
      return res.json({ success: true, data: { shift: null, movements: [], summary: null, migrationPending: false } });
    }

    const [{ data: movements }, { data: cashSales }] = await Promise.all([
      supabaseAdmin
        .from("pos_cash_movements")
        .select("*")
        .eq("user_id", accountId)
        .eq("shift_id", shift.id)
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("orders")
        .select("total_amount, status")
        .eq("user_id", accountId)
        .eq("channel", "pos")
        .eq("payment_method", "cash")
        .gte("created_at", shift.opened_at),
    ]);

    const openingFloat = Number(shift.opening_float ?? 0);
    const cashSalesTotal = (cashSales ?? [])
      .filter((o: any) => o.status !== "cancelled")
      .reduce((sum: number, o: any) => sum + Number(o.total_amount ?? 0), 0);

    let suppliesTotal = 0;
    let withdrawalsTotal = 0;
    for (const m of (movements ?? []) as any[]) {
      if (m.movement_type === "supply") suppliesTotal += Number(m.amount ?? 0);
      else if (m.movement_type === "withdrawal") withdrawalsTotal += Number(m.amount ?? 0);
    }

    const expectedCash = Number((openingFloat + cashSalesTotal + suppliesTotal - withdrawalsTotal).toFixed(2));

    return res.json({
      success: true,
      data: {
        shift,
        movements: movements ?? [],
        summary: {
          opening_float: Number(openingFloat.toFixed(2)),
          cash_sales_total: Number(cashSalesTotal.toFixed(2)),
          supplies_total: Number(suppliesTotal.toFixed(2)),
          withdrawals_total: Number(withdrawalsTotal.toFixed(2)),
          expected_cash: expectedCash,
        },
        migrationPending: false,
      },
    });
  } catch (err: any) {
    console.error("[POS] GET /shifts/current error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao consultar turno de caixa." });
  }
});

// POST /api/pos/shifts/open — Abertura de turno com fundo de maneio
router.post(["/pos/shifts/open", "/shifts/open"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId, actorId } = req.commerce!;
  const openingFloat = Number(req.body?.opening_float ?? 0);
  if (!Number.isFinite(openingFloat) || openingFloat < 0) {
    return res.status(400).json({ success: false, error: "O fundo de maneio inicial deve ser um valor igual ou superior a zero." });
  }

  try {
    const { data: existing, error: exErr } = await supabaseAdmin
      .from("pos_cash_shifts")
      .select("id")
      .eq("user_id", accountId)
      .eq("status", "open")
      .maybeSingle();

    if (exErr) {
      if (isMissingAccountingTable(exErr)) {
        return res.status(503).json({ success: false, error: "Aplica a migração 65 no Supabase para ativar turnos de caixa." });
      }
      throw exErr;
    }
    if (existing) {
      return res.status(409).json({ success: false, error: "Já existe um turno de caixa aberto. Fecha-o antes de abrir outro." });
    }

    const { data, error } = await supabaseAdmin
      .from("pos_cash_shifts")
      .insert({
        user_id: accountId,
        status: "open",
        opening_float: Number(openingFloat.toFixed(2)),
        opened_by: actorId,
        opened_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    console.error("[POS] POST /shifts/open error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao abrir turno de caixa." });
  }
});

// POST /api/pos/shifts/movements — Reforço de caixa (supply) ou Sangria/Despesa operacional (withdrawal)
router.post(["/pos/shifts/movements", "/shifts/movements"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId, actorId } = req.commerce!;
  const movementType = String(req.body?.movement_type || "").trim();
  const amount = Number(req.body?.amount ?? 0);
  const description = typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 240) : "";

  if (!["supply", "withdrawal"].includes(movementType)) {
    return res.status(400).json({ success: false, error: "Tipo inválido. Usa 'supply' (reforço) ou 'withdrawal' (sangria/despesa)." });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ success: false, error: "O montante deve ser superior a zero." });
  }
  if (!description) {
    return res.status(400).json({ success: false, error: "Indica a descrição do movimento." });
  }

  try {
    const { data: shift, error: shErr } = await supabaseAdmin
      .from("pos_cash_shifts")
      .select("id")
      .eq("user_id", accountId)
      .eq("status", "open")
      .maybeSingle();

    if (shErr) {
      if (isMissingAccountingTable(shErr)) {
        return res.status(503).json({ success: false, error: "Aplica a migração 65 no Supabase para registar movimentos de tesouraria." });
      }
      throw shErr;
    }
    if (!shift) {
      return res.status(409).json({ success: false, error: "Abre primeiro um turno de caixa." });
    }

    const { data, error } = await supabaseAdmin
      .from("pos_cash_movements")
      .insert({
        user_id: accountId,
        shift_id: shift.id,
        movement_type: movementType,
        amount: Number(amount.toFixed(2)),
        description,
        created_by: actorId,
      })
      .select("*")
      .single();

    if (error) throw error;
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    console.error("[POS] POST /shifts/movements error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao registar movimento de tesouraria." });
  }
});

// POST /api/pos/shifts/close — Fecho de turno com apuramento de diferença (sobra/quebra)
router.post(["/pos/shifts/close", "/shifts/close"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId, actorId } = req.commerce!;
  const countedCash = Number(req.body?.counted_cash ?? 0);
  const closingNote = typeof req.body?.closing_note === "string" && req.body.closing_note.trim()
    ? req.body.closing_note.trim().slice(0, 500)
    : null;

  if (!Number.isFinite(countedCash) || countedCash < 0) {
    return res.status(400).json({ success: false, error: "Indica o saldo contado em numerário." });
  }

  try {
    const { data: shift, error: shErr } = await supabaseAdmin
      .from("pos_cash_shifts")
      .select("*")
      .eq("user_id", accountId)
      .eq("status", "open")
      .maybeSingle();

    if (shErr) throw shErr;
    if (!shift) {
      return res.status(404).json({ success: false, error: "Não existe turno de caixa aberto." });
    }

    const [{ data: movements }, { data: cashSales }] = await Promise.all([
      supabaseAdmin
        .from("pos_cash_movements")
        .select("movement_type, amount")
        .eq("user_id", accountId)
        .eq("shift_id", shift.id),
      supabaseAdmin
        .from("orders")
        .select("total_amount, status")
        .eq("user_id", accountId)
        .eq("channel", "pos")
        .eq("payment_method", "cash")
        .gte("created_at", shift.opened_at),
    ]);

    const openingFloat = Number(shift.opening_float ?? 0);
    const cashSalesTotal = (cashSales ?? [])
      .filter((o: any) => o.status !== "cancelled")
      .reduce((sum: number, o: any) => sum + Number(o.total_amount ?? 0), 0);
    let suppliesTotal = 0;
    let withdrawalsTotal = 0;
    for (const m of (movements ?? []) as any[]) {
      if (m.movement_type === "supply") suppliesTotal += Number(m.amount ?? 0);
      else if (m.movement_type === "withdrawal") withdrawalsTotal += Number(m.amount ?? 0);
    }

    const expectedCash = Number((openingFloat + cashSalesTotal + suppliesTotal - withdrawalsTotal).toFixed(2));
    const variance = Number((countedCash - expectedCash).toFixed(2));

    const { data, error } = await supabaseAdmin
      .from("pos_cash_shifts")
      .update({
        status: "closed",
        expected_cash: expectedCash,
        counted_cash: Number(countedCash.toFixed(2)),
        variance,
        closing_note: closingNote,
        closed_by: actorId,
        closed_at: new Date().toISOString(),
      })
      .eq("id", shift.id)
      .eq("user_id", accountId)
      .select("*")
      .single();

    if (error) throw error;
    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("[POS] POST /shifts/close error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao fechar turno de caixa." });
  }
});

// GET /api/pos/shifts/history — Histórico dos últimos fechos de caixa
router.get(["/pos/shifts/history", "/shifts/history"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  try {
    const { data, error } = await supabaseAdmin
      .from("pos_cash_shifts")
      .select("id, opened_at, closed_at, opening_float, expected_cash, counted_cash, variance, closing_note, status")
      .eq("user_id", accountId)
      .eq("status", "closed")
      .order("closed_at", { ascending: false })
      .limit(10);

    if (error) {
      if (isMissingAccountingTable(error)) {
        return res.json({ success: true, data: [], migrationPending: true });
      }
      throw error;
    }
    return res.json({ success: true, data: data ?? [] });
  } catch (err: any) {
    console.error("[POS] GET /shifts/history error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao consultar histórico de fechos." });
  }
});

// DELETE /api/pos/shifts/:id — Apagar registo de fecho de caixa já encerrado
router.delete(["/pos/shifts/:id", "/shifts/:id"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const id = String(req.params.id || "").trim();
  if (!UUID_RE.test(id)) return res.status(400).json({ success: false, error: "Registo inválido." });

  try {
    const { data, error } = await supabaseAdmin
      .from("pos_cash_shifts")
      .delete()
      .eq("id", id)
      .eq("user_id", accountId)
      .eq("status", "closed")
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Fecho de caixa não encontrado." });
    return res.json({ success: true, deletedId: data.id });
  } catch (err: any) {
    console.error("[POS] DELETE /shifts/:id error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao apagar fecho de caixa." });
  }
});

// GET /api/pos/receivables — Lista de Contas a Receber (vendas a crédito)
router.get(["/pos/receivables", "/receivables"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  try {
    const { data, error } = await supabaseAdmin
      .from("pos_receivables")
      .select("*")
      .eq("user_id", accountId)
      .order("due_date", { ascending: true })
      .limit(100);

    if (error) {
      if (isMissingAccountingTable(error)) {
        return res.json({ success: true, data: [], totals: { openBalance: 0, overdueCount: 0 }, migrationPending: true });
      }
      throw error;
    }

    const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Maputo" }).format(new Date());
    let openBalance = 0;
    let overdueCount = 0;
    const rows = (data ?? []).map((r: any) => {
      const bal = Number(r.balance_due ?? Math.max(0, Number(r.original_amount) - Number(r.amount_paid)));
      const isOverdue = bal > 0 && r.status !== "paid" && String(r.due_date || "") < todayStr;
      if (bal > 0 && r.status !== "paid") openBalance += bal;
      if (isOverdue) overdueCount++;
      return { ...r, balance_due: Number(bal.toFixed(2)), effective_status: isOverdue ? "overdue" : r.status };
    });

    return res.json({
      success: true,
      data: rows,
      totals: { openBalance: Number(openBalance.toFixed(2)), overdueCount },
      migrationPending: false,
    });
  } catch (err: any) {
    console.error("[POS] GET /receivables error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao consultar contas a receber." });
  }
});

// POST /api/pos/receivables — Registo de conta a receber (venda a crédito)
router.post(["/pos/receivables", "/receivables"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const customerName = typeof req.body?.customer_name === "string" ? req.body.customer_name.trim().slice(0, 140) : "";
  const rawPhone = typeof req.body?.customer_phone === "string" ? req.body.customer_phone.trim() : "";
  const customerPhone = rawPhone ? normalizeContactPhone(rawPhone) || rawPhone : null;
  const originalAmount = Number(req.body?.original_amount ?? 0);
  const dueDate = typeof req.body?.due_date === "string" ? req.body.due_date.trim() : "";
  const notes = typeof req.body?.notes === "string" && req.body.notes.trim() ? req.body.notes.trim().slice(0, 500) : null;

  if (!customerName) return res.status(400).json({ success: false, error: "Indica o nome do cliente." });
  if (!Number.isFinite(originalAmount) || originalAmount <= 0) {
    return res.status(400).json({ success: false, error: "O valor em dívida deve ser superior a zero." });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return res.status(400).json({ success: false, error: "Indica uma data de vencimento válida (AAAA-MM-DD)." });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("pos_receivables")
      .insert({
        user_id: accountId,
        customer_name: customerName,
        customer_phone: customerPhone,
        original_amount: Number(originalAmount.toFixed(2)),
        amount_paid: 0,
        due_date: dueDate,
        status: "pending",
        notes,
      })
      .select("*")
      .single();

    if (error) {
      if (isMissingAccountingTable(error)) {
        return res.status(503).json({ success: false, error: "Aplica a migração 65 no Supabase para ativar Contas a Receber." });
      }
      throw error;
    }
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    console.error("[POS] POST /receivables error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao registar conta a receber." });
  }
});

// POST /api/pos/receivables/:id/pay — Amortização / Liquidação de conta a receber
router.post(["/pos/receivables/:id/pay", "/receivables/:id/pay"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const id = String(req.params.id || "").trim();
  const amount = Number(req.body?.amount ?? 0);
  if (!UUID_RE.test(id)) return res.status(400).json({ success: false, error: "Registo inválido." });
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ success: false, error: "O montante liquidado deve ser superior a zero." });
  }

  try {
    const { data: rec, error: rErr } = await supabaseAdmin
      .from("pos_receivables")
      .select("*")
      .eq("id", id)
      .eq("user_id", accountId)
      .maybeSingle();

    if (rErr) throw rErr;
    if (!rec) return res.status(404).json({ success: false, error: "Conta a receber não encontrada." });

    const original = Number(rec.original_amount ?? 0);
    const nextPaid = Math.min(original, Number((Number(rec.amount_paid ?? 0) + amount).toFixed(2)));
    const nextStatus = nextPaid >= original ? "paid" : "partial";

    const { data, error } = await supabaseAdmin
      .from("pos_receivables")
      .update({ amount_paid: nextPaid, status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", accountId)
      .select("*")
      .single();

    if (error) throw error;
    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("[POS] POST /receivables/:id/pay error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao registar liquidação." });
  }
});

// POST /api/pos/receivables/:id/remind — Envia lembrete cortês de vencimento no WhatsApp
router.post(["/pos/receivables/:id/remind", "/receivables/:id/remind"], salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const id = String(req.params.id || "").trim();
  if (!UUID_RE.test(id)) return res.status(400).json({ success: false, error: "Registo inválido." });

  try {
    const { data: rec, error: rErr } = await supabaseAdmin
      .from("pos_receivables")
      .select("*")
      .eq("id", id)
      .eq("user_id", accountId)
      .maybeSingle();

    if (rErr) throw rErr;
    if (!rec) return res.status(404).json({ success: false, error: "Conta a receber não encontrada." });
    const phone = normalizeContactPhone(String(rec.customer_phone || ""));
    if (!phone) {
      return res.status(400).json({ success: false, error: "Este registo não tem um número de WhatsApp válido." });
    }

    const bal = Math.max(0, Number(rec.original_amount ?? 0) - Number(rec.amount_paid ?? 0));
    const msg =
      `Olá ${rec.customer_name}, tudo bem?\n\n` +
      `Lembramos com simpatia que o saldo em aberto referente à sua conta a receber é de *${bal.toLocaleString("pt-MZ")} MT*, com vencimento em *${rec.due_date}*.\n\n` +
      `Se já efetuaste a liquidação, por favor ignora este aviso. Obrigado!`;

    const { whatsappManager } = await import("../whatsappManager.ts");
    await whatsappManager.sendMessage(accountId, `${phone}@s.whatsapp.net`, msg);

    await supabaseAdmin
      .from("pos_receivables")
      .update({ last_reminder_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", accountId);

    return res.json({ success: true, sentTo: phone });
  } catch (err: any) {
    console.error("[POS] POST /receivables/:id/remind error:", err?.message || err);
    return res.status(500).json({ success: false, error: err?.message || "Não foi possível enviar o lembrete no WhatsApp." });
  }
});

export default router;
