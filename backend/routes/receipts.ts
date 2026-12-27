import express from "express";
import { loadCommerceScope, requireCommerceRole, type CommerceRequest } from "../middleware/commerceScope.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { evaluateAndTagVip } from "../services/vipAutoTag.ts";
import { generateReceiptPdfBuffer, type ReceiptData, type ReceiptFormat } from "../services/receiptPdf.ts";

const router = express.Router();
router.use(loadCommerceScope);

const salesTeam = requireCommerceRole("owner", "operator", "finance_admin");

async function loadReceiptDataForOrder(accountId: string, orderId: string): Promise<ReceiptData | null> {
  const [{ data: order, error: oErr }, { data: profile }] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select("id, order_number, customer_name, customer_phone, total_amount, currency, status, channel, payment_method, payment_status, pos_note, created_at, order_items(product_name, quantity, unit_price, total_price)")
      .eq("id", orderId)
      .eq("user_id", accountId)
      .maybeSingle(),
    supabaseAdmin
      .from("company_profile")
      .select("name, settings")
      .eq("user_id", accountId)
      .maybeSingle(),
  ]);

  if (oErr || !order) return null;

  const settings = (profile?.settings && typeof profile.settings === "object"
    ? profile.settings
    : {}) as Record<string, any>;

  const o = order as any;
  const orderNumber = String(o.order_number || o.id.slice(0, 8).toUpperCase());
  const isPaid = o.payment_status === "paid" || o.status === "paid" || o.status === "fulfilled";

  return {
    receiptNumber: `REC-${orderNumber}`,
    orderNumber,
    issuedAt: String(o.created_at || new Date().toISOString()),
    channel: String(o.channel || "whatsapp"),
    paymentMethod: String(o.payment_method || "other").toLowerCase(),
    paymentStatus: isPaid ? "paid" : "pending",
    customerName: o.customer_name || null,
    customerPhone: o.customer_phone || null,
    customerNuit: null,
    currency: String(o.currency || "MT"),
    totalAmount: Number(o.total_amount || 0),
    note: o.pos_note || null,
    items: (o.order_items ?? []).map((it: any) => ({
      name: String(it.product_name || "Item"),
      quantity: Number(it.quantity || 1),
      unitPrice: Number(it.unit_price || 0),
      totalPrice: Number(it.total_price || 0),
    })),
    company: {
      name: String(profile?.name || "AgentX Empresa"),
      nuit: settings.nuit || null,
      address: settings.address || null,
      phone: settings.phone || null,
      email: settings.email || null,
      logoUrl: settings.logo_url || null,
      footer: settings.receipt_footer || null,
    },
  };
}

function parseReceiptFormat(raw: unknown): ReceiptFormat {
  if (raw === "thermal58") return "thermal58";
  if (raw === "thermal") return "thermal";
  return "a4";
}

// GET /api/receipts/:orderId/pdf?format=a4|thermal|thermal58
router.get("/:orderId/pdf", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const format = parseReceiptFormat(req.query.format);

  try {
    const data = await loadReceiptDataForOrder(accountId, String(req.params.orderId));
    if (!data) {
      return res.status(404).json({ success: false, error: "Pedido não encontrado." });
    }
    const buffer = await generateReceiptPdfBuffer(data, format);
    const filename = `recibo-${data.orderNumber.replace(/[^A-Za-z0-9_-]/g, "")}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    return res.send(buffer);
  } catch (err: any) {
    console.error("[Receipts] PDF generation error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Não foi possível gerar o recibo PDF." });
  }
});

export async function sendOrderReceiptViaWhatsApp(
  accountId: string,
  orderId: string,
  phoneOverride?: string | null,
  format: ReceiptFormat = "a4"
): Promise<{ sent: boolean; filename?: string; sentTo?: string; reason?: string }> {
  const data = await loadReceiptDataForOrder(accountId, orderId);
  if (!data) return { sent: false, reason: "order_not_found" };

  const rawPhone = phoneOverride && phoneOverride.trim() ? phoneOverride.trim() : data.customerPhone || "";
  const phone = normalizeContactPhone(rawPhone);
  if (phone) {
    void evaluateAndTagVip({ userId: accountId, customerPhone: phone });
  }
  if (!phone) return { sent: false, reason: "missing_phone" };

  if (whatsappManager.getSession(accountId)?.status !== "connected") {
    return { sent: false, reason: "whatsapp_disconnected" };
  }

  const buffer = await generateReceiptPdfBuffer(data, format);
  const filename = `recibo-${data.orderNumber.replace(/[^A-Za-z0-9_-]/g, "")}.pdf`;
  const jid = `${phone}@s.whatsapp.net`;
  const caption = `📄 Recibo *${data.receiptNumber}* — ${data.company.name}\nTotal: *${data.totalAmount.toLocaleString("pt-MZ")} ${data.currency}* (${data.paymentStatus === "paid" ? "PAGO" : "PENDENTE"}). Obrigado pela preferência!`;

  await whatsappManager.sendMessage(
    accountId,
    jid,
    caption,
    buffer,
    "document",
    undefined,
    "application/pdf",
    filename
  );
  return { sent: true, filename, sentTo: phone };
}

// POST /api/receipts/:orderId/send — Envia o recibo PDF pelo WhatsApp
router.post("/:orderId/send", salesTeam, async (req: CommerceRequest, res) => {
  const { accountId } = req.commerce!;
  const format = parseReceiptFormat(req.body?.format);

  try {
    const result = await sendOrderReceiptViaWhatsApp(
      accountId,
      String(req.params.orderId),
      typeof req.body?.phone === "string" ? req.body.phone : null,
      format
    );
    if (!result.sent) {
      const status = result.reason === "order_not_found" ? 404 : result.reason === "whatsapp_disconnected" ? 409 : 400;
      const error =
        result.reason === "order_not_found"
          ? "Pedido não encontrado."
          : result.reason === "whatsapp_disconnected"
            ? "WhatsApp desconectado. Liga a tua sessão primeiro."
            : "Indica o número de WhatsApp do cliente.";
      return res.status(status).json({ success: false, error });
    }
    return res.json({ success: true, filename: result.filename, sentTo: result.sentTo });
  } catch (err: any) {
    console.error("[Receipts] Send WhatsApp error:", err?.message || err);
    return res.status(500).json({ success: false, error: err?.message || "Erro ao enviar recibo pelo WhatsApp." });
  }
});

export default router;
