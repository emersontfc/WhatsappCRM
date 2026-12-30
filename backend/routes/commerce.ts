import express from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { loadCommerceScope, requireCommerceRole, type CommerceRequest } from "../middleware/commerceScope.ts";
import { commerceService, isManualDeliveryStage, sellerOperationSummary } from "../services/commerceService.ts";
import { supabaseAdmin, supabaseAdminConfigured } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { parseSellerSettings, saveSellerSettings, sellerOverview } from "../services/sellerWorkspace.ts";
import { reviewProofRecipient } from "../services/paymentProofSms.ts";
import { isSellerMethod } from "../../shared/seller.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { formatAgentOrderPaymentReply } from "../services/agentPaymentReply.ts";
import { makePlatformChecks } from "../services/platformChecks.ts";

import { PRODUCT_FILE_LIMIT, productFilename, removeProductFile, storeProductFile } from "../services/catalogDeliverables.ts";
import { cleanMetadataRecord } from "../../shared/nicheMetadata.ts";
import { downloadPaymentProofAttachment } from "./groupProofs.ts";

const router = express.Router();
const platform = makePlatformChecks(supabaseAdminConfigured);
const ownerOnly = requireCommerceRole("owner");
const salesTeam = requireCommerceRole("owner", "operator");
const financeTeam = requireCommerceRole("owner", "finance_admin");
const productFields = "id,name,description,price,currency,category,stock,min_stock,unit_cost,sku,track_stock,type,deliverable_name,image_url,metadata";
const productFieldsLegacy = "id,name,description,price,currency,category,stock,type,deliverable_name";
const isMissingImageColumn = (err: unknown) => {
  const code = String((err as { code?: string })?.code || "");
  const msg = String((err as { message?: string })?.message || "");
  return code === "42703" || code === "PGRST204" || /image_url|metadata|min_stock|unit_cost|sku|track_stock/i.test(msg);
};
const productUploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(productUploadsDir)) fs.mkdirSync(productUploadsDir, { recursive: true });
const productImageUpload = multer({
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ok = ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
    cb(null, ok);
  },
}).single("image");
const orderFields = "id,order_number,customer_name,customer_phone,total_amount,currency,status,reservation_expires_at,payment_method,delivery_started_at,delivery_error,created_at,order_items(id,product_name,quantity,unit_price,total_price)";
const proofFields = "id,order_id,customer_phone,provider,transaction_reference,amount,currency,sender_name,sender_phone,proof_type,proof_raw_text,proof_media_url,confidence_score,created_at,extracted_data,orders(order_number,total_amount,currency,customer_name,customer_phone,payment_method,seller_payment)";
const orderUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
router.use(loadCommerceScope);
const upload = multer({ limits: { fileSize: PRODUCT_FILE_LIMIT, files: 1 } }).single("file");
const productUpload: express.RequestHandler = (req, res, next) => {
  upload(req, res, (error) => {
    if (error) {
      res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: "Anexo inválido. Limite de 20 MiB." });
      return;
    }
    next();
  });
};

router.get("/access", (req: CommerceRequest, res) => {
  const { organizationId, role, name } = req.commerce!;
  return res.json({ success: true, data: { organizationId, role, name } });
});

router.get("/seller", ownerOnly, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  try {
    const sales = await platform.check("sales");
    if (sales === "migration_required") {
      return res.status(503).json({ error: "A instalação precisa das migrações 20 a 22 do Supabase. Pede ao administrador que atualize o esquema de vendas." });
    }
    if (sales !== "ready") return res.status(503).json({ error: "Não foi possível verificar a ligação ao esquema de vendas. Tenta atualizar." });
    const data = await sellerOverview(userId, whatsappManager.getSession(userId)?.status === "connected");
    return res.set("Cache-Control", "no-store").json({ success: true, data });
  } catch {
    return res.status(503).json({ error: "Não foi possível consultar o Vendedor. Tenta atualizar." });
  }
});

router.put("/seller/settings", ownerOnly, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  const settings = parseSellerSettings(req.body);
  if (!settings) return res.status(400).json({ error: "Verifica o método, o titular e os números informados." });
  try {
    const data = await saveSellerSettings(userId, settings, req.body?.payment_destinations !== undefined);
    return res.json({ success: true, data });
  } catch {
    return res.status(503).json({ error: "Não foi possível guardar as instruções de pagamento." });
  }
});

router.get("/seller/auto-sales", ownerOnly, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  try {
    const { data, error } = await supabaseAdmin
      .from("agentx_seller_settings")
      .select("auto_sales_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return res.json({ success: true, auto_sales_enabled: true });
    return res.json({ success: true, auto_sales_enabled: data?.auto_sales_enabled !== false });
  } catch {
    return res.json({ success: true, auto_sales_enabled: true });
  }
});

router.put("/seller/auto-sales", ownerOnly, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  const enabled = req.body?.auto_sales_enabled === true || req.body?.auto_sales_enabled === "true";
  try {
    const { data: existing } = await supabaseAdmin
      .from("agentx_seller_settings")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (!existing) {
      return res.status(400).json({ success: false, error: "Configura primeiro os dados de recebimento (M-Pesa, e-Mola ou Banco) antes de alterar este estado." });
    }

    const { error } = await supabaseAdmin
      .from("agentx_seller_settings")
      .update({ auto_sales_enabled: enabled })
      .eq("user_id", userId);
    if (error) throw error;
    return res.json({ success: true, auto_sales_enabled: enabled });
  } catch (err: any) {
    console.error("[Commerce] auto-sales update failed:", err?.code, err?.message || err);
    if (err?.code === "42703" || err?.code === "PGRST204") {
      return res.status(503).json({ success: false, error: "A coluna auto_sales_enabled não existe no Supabase. Aplica a migração 41_auto_sales_toggle.sql." });
    }
    return res.status(503).json({ success: false, error: "Não foi possível atualizar a opção de Vendas automáticas." });
  }
});

// 1. Products CRUD
router.get("/products", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, role } = req.commerce!;
  try {
    if (role === "owner") return res.json({ success: true, data: await commerceService.listProducts(userId) });
    let { data, error } = await supabaseAdmin.from("products").select(productFields)
      .eq("user_id", userId).eq("is_active", true).order("created_at", { ascending: false });
    if (error && isMissingImageColumn(error)) {
      const legacy = await supabaseAdmin.from("products").select(productFieldsLegacy)
        .eq("user_id", userId).eq("is_active", true).order("created_at", { ascending: false });
      data = legacy.data as typeof data;
      error = legacy.error;
    }
    if (error) throw error;
    return res.json({ success: true, data: data ?? [] });
  } catch {
    return res.status(503).json({ error: "Não foi possível consultar o catálogo." });
  }
});

router.post("/products", salesTeam, productUpload, async (req: CommerceRequest, res) => {
  const { accountId: userId, role } = req.commerce!;

  const { name, description, price, currency, category, stock, min_stock, unit_cost, sku, track_stock, type, digital_content, image_url, metadata } = req.body;
  let parsedMetadata: Record<string, string> = {};
  if (typeof metadata === "string" && metadata.trim()) {
    try { parsedMetadata = cleanMetadataRecord(JSON.parse(metadata)); } catch { parsedMetadata = {}; }
  } else if (metadata && typeof metadata === "object") {
    parsedMetadata = cleanMetadataRecord(metadata);
  }
  const file = req.file;
  const filename = file && productFilename(file);
  if (file && (!filename || (type && type !== "digital"))) {
    return res.status(400).json({ error: "Escolhe um PDF, EPUB ou uma imagem JPEG, PNG ou WebP para o produto digital." });
  }
  if (typeof name !== "string" || !name.trim() || price === "" || price == null ||
      !Number.isFinite(Number(price)) || Number(price) < 0 ||
      (stock !== undefined && (!Number.isInteger(Number(stock)) || Number(stock) < 0))) {
    return res.status(400).json({ error: "Nome e preço são obrigatórios." });
  }

  try {
    const deliverable = file && filename ? await storeProductFile(userId, file, filename) : {};
    const parsedStock = stock === undefined || stock === null || String(stock).trim() === "" ? 999 : Number(stock);
    const baseInsert = {
      user_id: userId,
      name: name.trim(),
      description: description || "",
      price: Number(price) || 0,
      currency: currency || "MT",
      category: category || "Geral",
      stock: Number.isInteger(parsedStock) && parsedStock >= 0 ? parsedStock : 999,
      type: type || "digital",
      digital_content: digital_content || "",
      ...deliverable,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const parsedMinStock = min_stock === undefined || min_stock === null || String(min_stock).trim() === "" ? 0 : Number(min_stock);
    const parsedUnitCost = unit_cost === undefined || unit_cost === null || String(unit_cost).trim() === "" ? null : Number(unit_cost);
    const parsedTrackStock = track_stock === undefined ? true : (track_stock === true || track_stock === "true");
    const withImage = {
      ...baseInsert,
      ...(typeof image_url === "string" && image_url.trim() ? { image_url: image_url.trim() } : {}),
      ...(Object.keys(parsedMetadata).length ? { metadata: parsedMetadata } : {}),
      min_stock: Number.isInteger(parsedMinStock) && parsedMinStock >= 0 ? parsedMinStock : 0,
      unit_cost: parsedUnitCost !== null && Number.isFinite(parsedUnitCost) && parsedUnitCost >= 0 ? parsedUnitCost : null,
      sku: typeof sku === "string" && sku.trim() ? sku.trim().slice(0, 80) : null,
      track_stock: parsedTrackStock,
    };

    let { data: product, error } = await supabaseAdmin
      .from("products")
      .insert(withImage)
      .select(role === "owner" ? "*" : productFields)
      .single();

    if (error && isMissingImageColumn(error)) {
      const retry = await supabaseAdmin
        .from("products")
        .insert(baseInsert)
        .select(role === "owner" ? "*" : productFieldsLegacy)
        .single();
      product = retry.data as typeof product;
      error = retry.error;
    }

    if (error) throw error;
    res.json({ success: true, data: product });
  } catch (error) {
    if ((error as { code?: string })?.code === "23505") return res.status(409).json({ error: "Já existe um produto com esses dados." });
    console.error("[Commerce] Failed to create product:", error);
    return res.status(503).json({ error: "Não foi possível criar o produto." });
  }
});

router.put("/products/:id/deliverable", salesTeam, productUpload, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  const filename = req.file && productFilename(req.file);
  if (!req.file || !filename) return res.status(400).json({ error: "Escolhe um PDF, EPUB ou uma imagem JPEG, PNG ou WebP." });
  try {
    const { data: product, error } = await supabaseAdmin.from("products").select("id,deliverable_path")
      .eq("id", req.params.id).eq("user_id", userId).eq("type", "digital").maybeSingle();
    if (error) throw error;
    if (!product) return res.status(404).json({ error: "Produto digital não encontrado." });
    const deliverable = await storeProductFile(userId, req.file, filename);
    const { data: updated, error: updateError } = await supabaseAdmin.from("products").update(deliverable)
      .eq("id", product.id).eq("user_id", userId).select("id,deliverable_name").single();
    if (updateError) {
      void removeProductFile(userId, deliverable.deliverable_path);
      throw updateError;
    }
    if (product.deliverable_path && product.deliverable_path !== deliverable.deliverable_path) {
      void removeProductFile(userId, product.deliverable_path);
    }
    return res.json({ success: true, data: updated });
  } catch {
    return res.status(503).json({ error: "Não foi possível guardar o ficheiro." });
  }
});

router.put("/products/:id/image", salesTeam, (req, res, next) => {
  productImageUpload(req, res, (error) => {
    if (error) {
      res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: "Imagem inválida. Usa JPEG, PNG ou WebP até 5 MB." });
      return;
    }
    next();
  });
}, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  try {
    const { data: product, error } = await supabaseAdmin
      .from("products")
      .select("id")
      .eq("id", req.params.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!product) return res.status(404).json({ error: "Produto não encontrado." });

    let nextImageUrl: string | null = null;
    if (req.file) {
      const ext = req.file.mimetype === "image/png" ? ".png" : req.file.mimetype === "image/webp" ? ".webp" : ".jpg";
      const filename = `product-${userId}-${randomUUID()}${ext}`;
      await fs.promises.writeFile(path.join(productUploadsDir, filename), req.file.buffer);
      const protocol = req.headers["x-forwarded-proto"] || req.protocol;
      const host = req.headers["x-forwarded-host"] || req.get("host");
      nextImageUrl = `${protocol}://${host}/uploads/${filename}`;
    } else if (typeof req.body?.image_url === "string" && req.body.image_url.trim()) {
      const trimmed = req.body.image_url.trim();
      if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith("/uploads/")) {
        return res.status(400).json({ error: "URL de imagem inválido." });
      }
      nextImageUrl = trimmed;
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from("products")
      .update({ image_url: nextImageUrl, updated_at: new Date().toISOString() })
      .eq("id", product.id)
      .eq("user_id", userId)
      .select("id,image_url")
      .single();
    if (updateError) {
      if (isMissingImageColumn(updateError)) {
        return res.status(503).json({ error: "Executa a migração 46_product_images.sql no Supabase para ativar fotos no catálogo." });
      }
      throw updateError;
    }
    return res.json({ success: true, data: updated });
  } catch {
    return res.status(503).json({ error: "Não foi possível guardar a imagem do produto." });
  }
});

router.put("/products/:id", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, role } = req.commerce!;
  const body = req.body ?? {};
  const patch: Record<string, any> = { updated_at: new Date().toISOString() };

  if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim();
  if (typeof body.description === "string") patch.description = body.description;
  if (typeof body.category === "string" && body.category.trim()) patch.category = body.category.trim();
  if (body.price !== undefined && body.price !== "" && Number.isFinite(Number(body.price)) && Number(body.price) >= 0) {
    patch.price = Number(body.price);
  }
  if (body.stock !== undefined && body.stock !== "" && Number.isInteger(Number(body.stock)) && Number(body.stock) >= 0) {
    patch.stock = Number(body.stock);
  }
  if (body.min_stock !== undefined && body.min_stock !== "" && Number.isInteger(Number(body.min_stock)) && Number(body.min_stock) >= 0) {
    patch.min_stock = Number(body.min_stock);
  }
  if (body.unit_cost !== undefined) {
    if (body.unit_cost === null || String(body.unit_cost).trim() === "") {
      patch.unit_cost = null;
    } else if (Number.isFinite(Number(body.unit_cost)) && Number(body.unit_cost) >= 0) {
      patch.unit_cost = Number(body.unit_cost);
    }
  }
  if (body.sku !== undefined) {
    patch.sku = typeof body.sku === "string" && body.sku.trim() ? body.sku.trim().slice(0, 80) : null;
  }
  if (body.track_stock !== undefined) {
    patch.track_stock = body.track_stock === true || body.track_stock === "true";
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("products")
      .update(patch)
      .eq("id", req.params.id)
      .eq("user_id", userId)
      .select(role === "owner" ? "*" : productFields)
      .single();
    if (error) throw error;
    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("[Commerce] PUT /products/:id error:", err?.message || err);
    return res.status(503).json({ error: "Não foi possível atualizar o produto." });
  }
});

router.delete("/products/:id", ownerOnly, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  try {
    const { data: existing } = await supabaseAdmin
      .from("products")
      .select("id,deliverable_path")
      .eq("id", req.params.id)
      .eq("user_id", userId)
      .maybeSingle();

    const { error } = await supabaseAdmin
      .from("products")
      .delete()
      .eq("id", req.params.id)
      .eq("user_id", userId);

    if (error) throw error;
    if (existing?.deliverable_path) {
      void removeProductFile(userId, existing.deliverable_path);
    }
    res.json({ success: true, message: "Produto excluído com sucesso." });
  } catch (error) {
    if ((error as { code?: string })?.code === "P0001") return res.status(409).json({ error: "O produto tem reservas ativas." });
    return res.status(503).json({ error: "Não foi possível remover o produto." });
  }
});

// 2. Orders & Operations
router.get("/orders", async (req: CommerceRequest, res) => {
  const { accountId: userId, role } = req.commerce!;
  try {
    const { status, limit } = req.query;
    let query = supabaseAdmin
      .from("orders")
      .select(role === "owner" ? "*, order_items(*)" : orderFields)
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (status && status !== "all") {
      query = query.eq("status", String(status));
    }
    if (limit) {
      query = query.limit(Number(limit));
    }

    const { data: orders, error } = await query;
    if (error) throw error;
    res.json({ success: true, data: orders || [] });
  } catch {
    return res.status(503).json({ error: "Não foi possível consultar os pedidos." });
  }
});

router.post("/orders", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  const { productId, quantity, customerPhone, customerName, contactId, paymentMethod, sendWhatsApp } = req.body || {};

  const parsedQty = Number(quantity ?? 1);
  if (!productId || typeof productId !== "string" || !orderUuid.test(productId)) {
    return res.status(400).json({ success: false, error: "Seleciona um produto válido." });
  }
  if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 999) {
    return res.status(400).json({ success: false, error: "Indica uma quantidade entre 1 e 999." });
  }

  const cleanPhone = normalizeContactPhone(String(customerPhone || ""));
  if (!cleanPhone || cleanPhone.length < 8) {
    return res.status(400).json({ success: false, error: "Indica um número de WhatsApp válido para o cliente." });
  }

  const cleanName = String(customerName || "").trim() || "Cliente";
  const chosenMethod = isSellerMethod(paymentMethod) || paymentMethod === "reference" ? paymentMethod : undefined;

  try {
    const { order } = await commerceService.createOrder({
      userId,
      productId,
      quantity: parsedQty,
      customerPhone: cleanPhone,
      customerName: cleanName,
      contactId: typeof contactId === "string" && orderUuid.test(contactId) ? contactId : undefined,
      paymentMethod: chosenMethod
    });

    const instructions = formatAgentOrderPaymentReply(order, isSellerMethod(chosenMethod) ? chosenMethod : undefined);
    let whatsappSent = false;
    let whatsappError: string | null = null;

    if (sendWhatsApp) {
      try {
        const session = whatsappManager.getSession(userId);
        if (session?.status === "connected") {
          const jid = `${cleanPhone}@s.whatsapp.net`;
          await whatsappManager.sendMessage(userId, jid, instructions);
          whatsappSent = true;
        } else {
          whatsappError = "WhatsApp não está ligado neste momento.";
        }
      } catch (err: any) {
        whatsappError = err?.message || "Não foi possível enviar o pedido pelo WhatsApp.";
      }
    }

    return res.status(201).json({
      success: true,
      data: order,
      instructions,
      whatsappSent,
      whatsappError
    });
  } catch (error: any) {
    const detail = error?.message || "";
    if (detail === "Payment destination unavailable") {
      return res.status(400).json({
        success: false,
        error: "Configura primeiro os dados de recebimento (M-Pesa, e-Mola ou Banco) no painel Vendedor."
      });
    }
    if (detail === "Produto digital sem ficheiro ou conteúdo para entrega") {
      return res.status(400).json({ success: false, error: "Este produto digital ainda não tem ficheiro ou conteúdo configurado." });
    }
    if (detail === "Produto indisponível ou sem stock suficiente" || detail === "Insufficient available stock") {
      return res.status(409).json({ success: false, error: "Produto indisponível ou sem stock suficiente para a quantidade pedida." });
    }
    return res.status(500).json({ success: false, error: detail || "Não foi possível criar o pedido." });
  }
});

router.post("/orders/:id/cancel", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, actorId, organizationId, role } = req.commerce!;
  const orderId = req.params.id.toLowerCase();
  if (!orderUuid.test(orderId)) {
    return res.status(400).json({ error: "Pedido inválido." });
  }

  try {
    const { data: previous } = await supabaseAdmin.from("orders")
      .select("status,order_number,customer_phone")
      .eq("id", orderId)
      .eq("user_id", userId)
      .abortSignal(AbortSignal.timeout(5_000))
      .maybeSingle();
    const request = organizationId ? supabaseAdmin.rpc("agentx_seller_team_cancel_order", {
      p_actor: actorId, p_org: organizationId, p_order: orderId
    }) : supabaseAdmin.rpc("agentx_seller_cancel_order", { p_user: userId, p_order: orderId });
    const { data, error } = await request.abortSignal(AbortSignal.timeout(8_000));
    if (error?.code === "42501") return res.status(403).json({ error: "Já não podes cancelar pedidos desta empresa." });
    if (error?.code === "P0002") return res.status(404).json({ error: "Pedido não encontrado." });
    if (error?.code === "P0001" || error?.code === "22023") {
      return res.status(409).json({ error: "O estado do pedido mudou. Atualiza a lista e confirma se existe um pagamento ou comprovativo pendente." });
    }
    if (error || data?.id !== orderId || !["cancelled", "expired"].includes(data.status)) {
      throw new Error("Cancellation was not acknowledged");
    }
    if (data.status === "cancelled" && previous?.status !== "cancelled") {
      void (async () => {
        const phone = normalizeContactPhone(data.customer_phone ?? previous?.customer_phone);
        const orderNumber = data.order_number ?? previous?.order_number ?? orderId;
        if (!phone || whatsappManager.getSession(userId)?.status !== "connected") return;
        const msg = `O teu pedido *${orderNumber}* foi cancelado.\n\nResponde *1* para ver o catálogo novamente ou *4* para falar com a equipa.`;
        await whatsappManager.sendMessage(userId, `${phone}@s.whatsapp.net`, msg);
      })().catch(() => console.warn("[Commerce] Could not send admin order cancellation notice"));
    }
    if (data.status === "cancelled" && previous?.status !== "cancelled") {
      void (async () => {
        const phone = normalizeContactPhone(data.customer_phone ?? previous?.customer_phone);
        const orderNumber = data.order_number ?? previous?.order_number ?? orderId;
        if (!phone || whatsappManager.getSession(userId)?.status !== "connected") return;
        const msg = `O teu pedido *${orderNumber}* foi cancelado.\n\nResponde *1* para ver o catálogo novamente ou *4* para falar com a equipa.`;
        await whatsappManager.sendMessage(userId, `${phone}@s.whatsapp.net`, msg);
      })().catch(() => console.warn("[Commerce] Could not send admin order cancellation notice"));
    }
    return res.json({ success: true, data: role === "owner" ? data : { id: data.id, status: data.status } });
  } catch {
    return res.status(503).json({ error: "A base não confirmou o cancelamento. Atualiza a lista antes de repetir." });
  }
});

router.delete("/orders/:id", ownerOnly, async (req: CommerceRequest, res) => {
  const { accountId: userId } = req.commerce!;
  const orderId = req.params.id.toLowerCase();
  if (!orderUuid.test(orderId)) {
    return res.status(400).json({ error: "Pedido inválido." });
  }

  try {
    const { data: order, error: lookupError } = await supabaseAdmin
      .from("orders")
      .select("id,status,order_number")
      .eq("id", orderId)
      .eq("user_id", userId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!order) return res.status(404).json({ error: "Pedido não encontrado." });

    if (["paid", "fulfilled", "completed", "delivered"].includes(order.status)) {
      return res.status(409).json({
        error: "Não podes apagar um pedido já pago ou entregue. Mantém o registo para controlo de stock e pagamentos."
      });
    }

    const { error: deleteError } = await supabaseAdmin
      .from("orders")
      .delete()
      .eq("id", orderId)
      .eq("user_id", userId);
    if (deleteError) {
      if ((deleteError as { code?: string }).code === "23503") {
        return res.status(409).json({
          error: "Este pedido tem um registo financeiro associado e não pode ser apagado."
        });
      }
      throw deleteError;
    }

    return res.json({ success: true, data: { id: orderId } });
  } catch {
    return res.status(503).json({ error: "Não foi possível apagar o pedido. Tenta novamente." });
  }
});

router.post("/orders/:id/approve", financeTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, actorId, organizationId, role } = req.commerce!;
  if (!orderUuid.test(req.params.id)) return res.status(400).json({ error: "Pedido inválido." });

  const { settlementMethod, settlementVerified, proofId } = req.body ?? {};
  const amount = typeof req.body?.settlementAmount === "string" ? req.body.settlementAmount.trim().replace(",", ".") : "";
  const reference = typeof req.body?.settlementReference === "string" ? req.body.settlementReference.trim() : "";
  if (settlementVerified !== true) return res.status(400).json({ error: "Confirma a liquidação no prestador antes de aprovar." });
  if (settlementMethod != null && settlementMethod !== "other" && !isSellerMethod(settlementMethod)) {
    return res.status(400).json({ error: "Escolhe um método de pagamento válido." });
  }
  if (reference && (!/^[a-zA-Z0-9][a-zA-Z0-9 ./_-]{3,79}$/.test(reference) || reference.replace(/[^a-zA-Z0-9]/g, "").length < 4)) {
    return res.status(400).json({ error: "A referência oficial indicada é inválida." });
  }
  if (amount && (!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)) {
    return res.status(400).json({ error: "Indica o valor recebido, conferido no prestador." });
  }
  if (proofId != null && (typeof proofId !== "string" || !orderUuid.test(proofId))) {
    return res.status(400).json({ error: "Escolhe um comprovativo válido." });
  }
  try {
    const result = await commerceService.approveOrder(req.params.id, userId, {
      verified: settlementVerified, method: settlementMethod ?? null, reference: reference || null,
      amount: amount || null, proofId: proofId ?? null
    }, organizationId ? { actorId, organizationId } : undefined);
    const { id, order_number, status } = result.order;
    return res.json(role === "owner" ? result : { ...result, order: { id, order_number, status } });
  } catch (err: any) {
    if (err.code === "42501") return res.status(403).json({ error: "Já não podes rever pagamentos desta empresa." });
    if (err.code === "23505") return res.status(409).json({ error: "Este comprovativo ou referência já foi usado para confirmar outro pedido." });
    if (err.code === "P0002") return res.status(404).json({ error: "Pedido não encontrado." });
    if (err.code === "22023" || err.code === "P0001") return res.status(409).json({ error: err.message });
    return res.status(503).json({ error: "Não foi possível verificar a confirmação do pagamento." });
  }
});

router.post("/orders/:id/delivery", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, actorId, organizationId } = req.commerce!;
  if (!orderUuid.test(req.params.id)) return res.status(400).json({ error: "Pedido inválido." });
  try {
    return res.json(await commerceService.fulfillOrder(req.params.id, userId, organizationId ? { actorId, organizationId } : undefined));
  } catch (error) {
    if ((error as { code?: string })?.code === "42501") return res.status(403).json({ error: "Já não podes gerir entregas desta empresa." });
    return res.status(503).json({ error: "Não foi possível verificar a entrega." });
  }
});

router.post("/orders/:id/delivery/status", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, actorId, organizationId } = req.commerce!;
  const orderId = req.params.id.toLowerCase();
  if (!orderUuid.test(orderId)) return res.status(400).json({ error: "Pedido inválido." });
  const stage = req.body?.stage;
  if (!isManualDeliveryStage(stage)) {
    return res.status(400).json({ error: "Escolhe um estado de entrega válido." });
  }
  const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 280) : null;
  try {
    const result = await commerceService.updateDeliveryStatus(
      orderId,
      userId,
      stage,
      note,
      organizationId ? { actorId, organizationId } : undefined,
    );
    if (!result.success) {
      return res.status(result.status ?? 400).json({ error: result.error || "Não foi possível atualizar a entrega." });
    }
    return res.json(result);
  } catch (error) {
    if ((error as { code?: string })?.code === "42501") return res.status(403).json({ error: "Já não podes gerir entregas desta empresa." });
    return res.status(503).json({ error: "Não foi possível atualizar o estado de entrega." });
  }
});

router.post("/orders/:id/delivery/confirm", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, actorId, organizationId } = req.commerce!;
  if (req.body?.deliveryVerified !== true) return res.status(400).json({ error: "Confirma com o cliente que recebeu a entrega completa." });
  const orderId = req.params.id.toLowerCase();
  if (!orderUuid.test(orderId)) {
    return res.status(400).json({ error: "Pedido inválido." });
  }
  try {
    const request = organizationId ? supabaseAdmin.rpc("agentx_seller_team_confirm_delivery", {
      p_actor: actorId, p_org: organizationId, p_order: orderId
    }) : supabaseAdmin.rpc("agentx_seller_confirm_delivery", { p_user: userId, p_order: orderId });
    const { data, error } = await request.abortSignal(AbortSignal.timeout(8_000));
    if (error?.code === "42501") return res.status(403).json({ error: "Já não podes gerir entregas desta empresa." });
    if (error?.code === "P0002") return res.status(404).json({ error: "Pedido não encontrado." });
    if (error?.code === "22023") return res.status(409).json({ error: "O pedido já mudou de estado. Atualiza a lista antes de rever a entrega." });
    if (error || data?.id !== orderId) throw new Error("Delivery reconciliation could not be recorded");
    return res.json({ success: true, delivered: true });
  } catch {
    return res.status(503).json({ error: "Não foi possível registar a revisão. Atualiza o pedido antes de tentar novamente." });
  }
});

router.post("/orders/:id/reject", financeTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, actorId, organizationId } = req.commerce!;
  if (!orderUuid.test(req.params.id)) return res.status(400).json({ error: "Pedido inválido." });

  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  const proofId = req.body?.proofId;
  if (reason.length < 3 || reason.length > 250) {
    return res.status(400).json({ error: "Motivo da rejeição é obrigatório." });
  }
  if (proofId != null && (typeof proofId !== "string" || !orderUuid.test(proofId))) {
    return res.status(400).json({ error: "Escolhe um comprovativo válido." });
  }

  try {
    const result = await commerceService.rejectOrder(req.params.id, userId, reason, proofId, { actorId, organizationId });
    res.json(result);
  } catch (err: any) {
    if (err.code === "42501") return res.status(403).json({ error: "Já não podes rever pagamentos desta empresa." });
    if (err.code === "P0002") return res.status(404).json({ error: "Pedido fora da fila de revisão." });
    if (err.code === "22023") return res.status(409).json({ error: err.message });
    return res.status(503).json({ error: "Não foi possível registar a rejeição." });
  }
});

router.get("/orders/:id/timeline", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, role } = req.commerce!;
  try {
    const timeline = await commerceService.getOrderTimeline(req.params.id, userId, role === "owner");
    res.json({ success: true, data: timeline });
  } catch {
    res.status(503).json({ error: "Não foi possível consultar o histórico do pedido." });
  }
});

// 3. Payment Verifications (Pending Proofs)
router.get("/verifications/:id/attachment", financeTeam, downloadPaymentProofAttachment);

router.get("/verifications", financeTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, role } = req.commerce!;
  try {
    const payments = supabaseAdmin.from("payment_verifications");
    const reviews = role === "owner"
      ? payments.select("*, orders(order_number,total_amount,currency,customer_name,customer_phone,payment_method,seller_payment)")
      : payments.select(proofFields);
    const { data: verifications, error } = await reviews
      .eq("user_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (error) throw error;
    res.json({ success: true, data: (verifications ?? []).map((verification) => {
      const recipientEvidence = reviewProofRecipient(verification, verification.orders?.seller_payment);
      if (role === "owner") return { ...verification, recipientEvidence };
      const marker = verification.proof_media_url;
      return { ...verification, recipientEvidence, extracted_data: { source: verification.extracted_data?.source },
        proof_media_url: /^(?:agentx-group-proof:|agentx-proof-sha256:)/.test(marker ?? "") ? marker : null };
    }) });
  } catch {
    res.status(503).json({ error: "Não foi possível consultar os comprovativos." });
  }
});

// 4. Operations Center Feed
router.get("/operations-feed", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId: userId, role } = req.commerce!;

  try {
    const events = supabaseAdmin.from("agent_operations");
    const feed = role === "owner" ? events.select("*, orders(order_number,total_amount,customer_name)")
      : events.select("id,step,created_at,orders(order_number,total_amount,customer_name)");
    const { data: ops, error } = await feed
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw error;
    const data = role === "owner" ? ops ?? []
      : (ops ?? []).map((event) => ({ ...event, description: sellerOperationSummary(event.step) }));
    return res.json({ success: true, data });
  } catch {
    res.status(503).json({ error: "Não foi possível consultar o histórico de operações." });
  }
});

export default router;

