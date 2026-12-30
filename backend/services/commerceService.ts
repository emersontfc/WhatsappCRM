import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { emitWebhookEvent } from "./webhooks.ts";
import { loadProductFile, PRODUCT_FILE_LIMIT, ProductFileError } from "./catalogDeliverables.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { reviewProofRecipient, type ExtractedPaymentData } from "./paymentProofSms.ts";
import { readSellerAvailableStock } from "./sellerStock.ts";
import { sendOrderReceiptViaWhatsApp } from "../routes/receipts.ts";

export interface CreateOrderParams {
  userId: string;
  customerPhone: string;
  customerName: string;
  contactId?: string;
  paymentMethod?: string;
  productId: string;
  sourceMessageId?: string;
  quantity: number;
  expectedUnitPrice?: number | string;
  expectedCurrency?: string;
}

export const normalizeCatalogText = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export type ManualDeliveryStage = "preparing" | "ready_for_pickup" | "in_transit" | "delivered";

export const MANUAL_DELIVERY_STAGES: Record<ManualDeliveryStage, { label: string; shortLabel: string; step: string }> = {
  preparing: { label: "A preparar", shortLabel: "Preparando", step: "delivery_preparing" },
  ready_for_pickup: { label: "Pronto para levantamento", shortLabel: "Pronto p/ levantar", step: "delivery_ready_for_pickup" },
  in_transit: { label: "Em transporte (delivery)", shortLabel: "No delivery", step: "delivery_in_transit" },
  delivered: { label: "Entregue", shortLabel: "Entregue", step: "delivery_delivered" },
};

export function isManualDeliveryStage(value: unknown): value is ManualDeliveryStage {
  return typeof value === "string" && Object.hasOwn(MANUAL_DELIVERY_STAGES, value);
}

function buildDeliveryStatusMessage(
  stage: ManualDeliveryStage,
  orderNumber: string,
  note?: string | null,
): string {
  const cleanNote = typeof note === "string" ? note.trim().slice(0, 280) : "";
  const noteBlock = cleanNote ? `\n\n_${cleanNote}_` : "";
  switch (stage) {
    case "preparing":
      return `📦 *Atualização do pedido ${orderNumber}*\n\nO teu pedido já está *em preparação*! Assim que estiver pronto para sair, avisamos-te por aqui.${noteBlock}\n\nObrigado por comprares connosco! ✨`;
    case "ready_for_pickup":
      return `🛍️ *Pedido ${orderNumber} pronto!*\n\nO teu pedido já está *pronto para levantamento*.${noteBlock}\n\nQualquer dúvida, responde aqui no WhatsApp. ✨`;
    case "in_transit":
      return `🛵 *A caminho! Pedido ${orderNumber}*\n\nBoa notícia: o teu pedido já saiu com o nosso *entregador* (delivery)!${noteBlock}\n\nFica atento ao telefone para receberes a tua encomenda. ✨`;
    case "delivered":
      return `✅ *Entrega confirmada — Pedido ${orderNumber}*\n\nO teu pedido foi marcado como *entregue*! Esperamos que adores.${noteBlock}\n\nMuito obrigado pela preferência! Se precisares de alguma coisa, estamos sempre por aqui. 🙌`;
  }
}

const sellerOperationDescriptions: Record<string, string> = {
  order_created: "Pedido criado. Aguarda pagamento.",
  verification_pending: "Pagamento em revisão pela equipa financeira.",
  admin_approved: "Pagamento confirmado pela equipa.",
  admin_rejected: "A equipa financeira reviu o comprovativo.",
  order_expired: "A reserva expirou.",
  order_cancelled: "Pedido cancelado.",
  delivery_preparing: "Pedido em preparação.",
  delivery_ready_for_pickup: "Pedido pronto para levantamento.",
  delivery_in_transit: "Pedido em transporte com entregador (delivery).",
  delivery_delivered: "Entrega confirmada ao cliente.",
  fulfilled: "Entrega registada."
};

export function sellerOperationSummary(step: string) {
  return Object.hasOwn(sellerOperationDescriptions, step) ? sellerOperationDescriptions[step] : "Estado atualizado.";
}

export class CommerceService {
  /**
   * Lists active products for a user/company
   */
  async listProducts(userId: string, category?: string) {
    let query = supabaseAdmin
      .from("products")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (category) {
      query = query.eq("category", category);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  async listAgentProducts(userId: string) {
    const fetchProducts = () => supabaseAdmin.from("products").select("id,name,description,price,currency,category,stock,image_url,metadata")
      .eq("user_id", userId).eq("is_active", true)
      .order("created_at", { ascending: false }).order("id");
    const fetchProductsLegacy = () => supabaseAdmin.from("products").select("id,name,description,price,currency,category,stock")
      .eq("user_id", userId).eq("is_active", true)
      .order("created_at", { ascending: false }).order("id");

    const [firstRes, available] = await Promise.all([
      fetchProducts(),
      readSellerAvailableStock(userId).catch((err) => {
        console.warn("[Catalog] Availability RPC unavailable, using product stock fallback:", err?.message || err);
        return null;
      })
    ]);
    let productsData: any[] | null = firstRes.data as any[] | null;
    if (firstRes.error) {
      const code = String((firstRes.error as { code?: string })?.code || "");
      const msg = String(firstRes.error.message || "");
      if (code === "42703" || code === "PGRST204" || /image_url|metadata/i.test(msg)) {
        const legacyRes = await fetchProductsLegacy();
        if (legacyRes.error) throw legacyRes.error;
        productsData = (legacyRes.data ?? []) as any[];
      } else {
        throw firstRes.error;
      }
    }
    return (productsData ?? []).map((item) => ({
      ...item,
      stock: available ? (available.get(item.id) ?? 0) : (Number(item.stock) || 0)
    }));
  }

  async createOrder(params: CreateOrderParams) {
    const { data: order, error } = await supabaseAdmin.rpc("agentx_seller_create_reserved_order", {
      p_user: params.userId,
      p_product: params.productId,
      p_quantity: params.quantity,
      p_phone: normalizeContactPhone(params.customerPhone),
      p_customer: params.customerName,
      p_contact: params.contactId ?? null,
      p_method: params.paymentMethod ?? null,
      p_order_number: `AGX-${randomBytes(6).toString("hex").toUpperCase()}`,
      p_source_message: params.sourceMessageId ?? null,
      p_expected_price: params.expectedUnitPrice ?? null,
      p_expected_currency: params.expectedCurrency ?? null
    });
    if (error) throw error;
    if (!order?.id || !order?.order_number) throw new Error("Order write returned no identifier");

    // Ensure channel='whatsapp' and record stock movement (non-blocking for order creation)
    void (async () => {
      try {
        await supabaseAdmin
          .from("orders")
          .update({ channel: "whatsapp" })
          .eq("id", order.id)
          .eq("user_id", params.userId);

        const { data: prod } = await supabaseAdmin
          .from("products")
          .select("stock, unit_cost, price, track_stock")
          .eq("id", params.productId)
          .eq("user_id", params.userId)
          .maybeSingle();

        if (prod && prod.track_stock !== false) {
          const newStock = Number(prod.stock ?? 0);
          const previousStock = newStock + params.quantity;
          await supabaseAdmin.from("stock_movements").insert({
            user_id: params.userId,
            product_id: params.productId,
            movement_type: "whatsapp_sale",
            quantity_delta: -params.quantity,
            previous_stock: previousStock,
            new_stock: newStock,
            unit_cost: prod.unit_cost ?? null,
            unit_price: Number(params.expectedUnitPrice ?? prod.price ?? 0) || null,
            order_id: order.id,
            note: `Venda WhatsApp ${order.order_number}`,
            created_by: params.userId,
          });
        }
      } catch (movErr) {
        console.warn("[Commerce] Could not record whatsapp_sale movement:", (movErr as Error)?.message || movErr);
      }
    })();

    emitWebhookEvent(params.userId, "order.created", {
      order_id: order.id,
      order_number: order.order_number,
      customer_phone: order.customer_phone ?? params.customerPhone,
      total_amount: order.total_amount ?? null,
      currency: order.currency ?? "MT",
      status: order.status ?? "awaiting_payment",
    });
    return { order };
  }

  async submitPaymentProof(userId: string, order: { id: string; order_number: string; customer_phone: string },
    messageId: string | undefined, proof: ExtractedPaymentData) {
    const { data, error } = await supabaseAdmin.rpc("agentx_seller_submit_proof_with_notice", {
      p_user: userId, p_order: order.id, p_phone: order.customer_phone, p_source_message: messageId ?? null,
      p_proof: {
        provider: proof.provider, transaction_reference: proof.transactionReference,
        amount: proof.amount, sender_phone: proof.senderPhone ?? "", sender_name: proof.senderName ?? "",
        proof_type: proof.provider === "other" ? "text" : "sms", proof_raw_text: proof.rawText,
        confidence_score: proof.confidenceScore, extracted_data: proof
      }
    });
    if (error) throw error;
    if (!data?.id) throw new Error("A base de dados não confirmou a receção do comprovativo.");
    return data as { id: string; created: boolean };
  }

  async approveOrder(orderId: string, adminUserId: string, confirmation: {
    verified: boolean; method: string | null; reference: string | null; amount: string | null; proofId: string | null
  }, team?: { actorId: string; organizationId: string }) {
    let proofs = supabaseAdmin.from("payment_verifications").select("id,proof_raw_text,extracted_data")
      .eq("order_id", orderId).eq("user_id", adminUserId).eq("status", "pending");
    if (confirmation.proofId) proofs = proofs.eq("id", confirmation.proofId);
    const [{ data: expected, error: orderError }, { data: proof, error: proofError }] = await Promise.all([
      supabaseAdmin.from("orders").select("seller_payment").eq("id", orderId).eq("user_id", adminUserId).maybeSingle(),
      proofs.order("created_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false }).limit(1).maybeSingle()
    ]);
    if (orderError || proofError) throw orderError ?? proofError;
    if (proof && reviewProofRecipient(proof, expected?.seller_payment).recipientMatch === "mismatch") {
      throw { code: "22023", message: "O destinatário indicado no comprovativo difere do destino de pagamento do pedido." };
    }
    const params = {
      p_order: orderId, p_verified: confirmation.verified, p_method: confirmation.method,
      p_reference: confirmation.reference, p_amount: confirmation.amount, p_proof: confirmation.proofId ?? proof?.id ?? null,
      p_note: "Liquidação conferida no prestador pelo responsável da conta."
    };
    const { data: order, error } = await (team
      ? supabaseAdmin.rpc("agentx_seller_team_confirm_payment", { ...params, p_actor: team.actorId, p_org: team.organizationId })
      : supabaseAdmin.rpc("agentx_seller_confirm_payment", { ...params, p_user: adminUserId }));
    if (error) throw error;
    if (!order?.id) throw new Error("Payment confirmation returned no order");
    void this.syncLeadStage(adminUserId, order.contact_id ?? null, order.customer_phone ?? "", "venda_fechada", orderId);
    // Envia automaticamente o recibo PDF pelo WhatsApp (não bloqueante)
    void sendOrderReceiptViaWhatsApp(adminUserId, orderId, order.customer_phone ?? null, "a4")
      .then((r) => {
        if (r.sent) console.log(`[Receipts] Auto-sent PDF receipt ${r.filename} to ${r.sentTo}`);
      })
      .catch((err) => console.warn("[Receipts] Auto-send receipt skipped:", (err as Error)?.message || err));
    try {
      const fulfillment = await this.fulfillOrder(orderId, adminUserId, team);
      emitWebhookEvent(adminUserId, "order.paid", {
        order_id: order?.id ?? orderId,
        order_number: order?.order_number ?? null,
        total_amount: order?.total_amount ?? null,
        currency: order?.currency ?? "MT",
        payment_method: confirmation.method ?? null,
        reference: confirmation.reference ?? null,
      });
      return { success: true, order, fulfillment };
    } catch {
      return { success: true, order,
        fulfillment: { delivered: false, message: "Pagamento confirmado. Consulta o pedido para verificar ou retomar a entrega." } };
    }
  }

  /**
   * Rejects an order with explicit reason
   */
  async rejectOrder(orderId: string, adminUserId: string, reason: string, proofId?: string | null,
    team?: { actorId: string; organizationId: string | null }) {
    const { data, error } = await supabaseAdmin.rpc("agentx_seller_team_reject_with_notice", {
      p_actor: team?.actorId ?? adminUserId,
      p_org: team?.organizationId ?? null,
      p_order: orderId,
      p_reason: reason,
      p_proof: proofId ?? null,
    });
    if (error) throw error;
    const order = data?.order;
    if (!order?.id) throw new Error("Rejection returned no order");
    return {
      success: true,
      notified: false,
      noticeQueued: typeof data.noticeId === "string",
      awaitingOtherProofs: order.status === "verification_pending",
    };
  }

  /**
   * Delivers digital goods/service credentials to customer via WhatsApp with duplicate protection
   */
  async fulfillOrder(orderId: string, userId: string, team?: { actorId: string; organizationId: string }) {
    const { data: order, error } = await supabaseAdmin.from("orders")
      .select("*, order_items(*)").eq("id", orderId).eq("user_id", userId).single();
    if (error || !order) throw new Error("Pedido não encontrado.");
    if (order.status === "fulfilled") return { success: true, delivered: true };
    if (order.status !== "paid") throw new Error("O pagamento ainda aguarda confirmação.");
    if (order.delivery_started_at) return { success: false, delivered: false, message: "Envio em curso ou por confirmar. Verifique a conversa antes de qualquer reenvio." };

    const phone = normalizeContactPhone(order.customer_phone);
    if (!phone) return { success: false, delivered: false, message: "O número do cliente não está disponível para entrega." };
    const jid = `${phone}@s.whatsapp.net`;
    const lines: string[] = [];
    const writtenDeliverables: string[] = [];
    const files: Awaited<ReturnType<typeof loadProductFile>>[] = [];
    let remainingBytes = PRODUCT_FILE_LIMIT;
    for (const item of order.order_items ?? []) {
      let deliverable = item.deliverable_snapshot;
      if (!deliverable && item.product_id) {
        const { data: product, error: productError } = await supabaseAdmin.from("products")
          .select("type,digital_content,deliverable_path,deliverable_name")
          .eq("id", item.product_id).eq("user_id", userId).maybeSingle();
        if (productError) throw productError;
        if (product) deliverable = {
          type: product.type, text: product.digital_content,
          path: product.deliverable_path, name: product.deliverable_name
        };
      }
      let line = `• ${item.product_name} (x${item.quantity})`;
      const written = typeof deliverable?.text === "string" ? deliverable.text.trim() : "";
      const objectPath = typeof deliverable?.path === "string" ? deliverable.path : "";
      if (!written && (!objectPath || deliverable.type !== "digital")) {
        const paymentLine = order.payment_reference
          ? `\nValor recebido: ${order.total_amount} ${order.currency}. Referência: ${order.payment_reference}.`
          : "";
        const noticeText = `Pagamento confirmado para o pedido *${order.order_number}*.${paymentLine}\n\nO teu pedido está em preparação e a nossa equipa vai tratar da entrega em breve.`;
        let notified = false;
        try {
          if (whatsappManager.getSession(userId)?.status === "connected") {
            const sent = await whatsappManager.sendMessage(userId, jid, noticeText);
            notified = Boolean(sent?.key?.id);
          }
        } catch (notifyError) {
          console.warn("[Commerce] Manual order payment confirmation could not be sent:", notifyError instanceof Error ? notifyError.message : notifyError);
        }
        await this.recordTimelineEvent({
          userId, orderId, contactId: order.contact_id ?? undefined, phone: order.customer_phone,
          step: "admin_approved",
          description: notified
            ? `Pagamento confirmado e cliente notificado no WhatsApp para o pedido manual ${order.order_number}.`
            : `Pagamento confirmado para o pedido manual ${order.order_number}. Aguarda preparação/entrega manual.`,
          metadata: { manualFulfillment: true, whatsappNotified: notified, ...(team ? { actorId: team.actorId } : {}) }
        });
        return {
          success: false,
          delivered: false,
          message: notified
            ? "Pagamento confirmado e cliente notificado. Este pedido precisa de preparação ou entrega manual."
            : "Pagamento confirmado. Este pedido precisa de preparação ou entrega manual."
        };
      }
      if (written) {
        line += `\n${written}`;
        writtenDeliverables.push(line);
      }
      if (objectPath) {
        try {
          const name = typeof deliverable.name === "string" ? deliverable.name : item.product_name;
          const file = await loadProductFile(userId, objectPath, name, remainingBytes);
          remainingBytes -= file.content.byteLength;
          files.push(file);
        } catch (fileError) {
          return { success: false, delivered: false,
            message: fileError instanceof ProductFileError ? fileError.message
              : "O ficheiro ainda não pôde ser preparado. Verifique o catálogo e tente novamente." };
        }
      }
      lines.push(line);
    }
    if (!lines.length) {
      return { success: false, delivered: false, message: "Pagamento confirmado. Este pedido precisa de preparação ou entrega manual." };
    }

    const startedAt = new Date().toISOString();
    const { data: claim, error: claimError } = await (team ? supabaseAdmin.rpc("agentx_seller_team_claim_delivery", {
      p_actor: team.actorId, p_org: team.organizationId, p_order: orderId, p_started_at: startedAt
    }) : supabaseAdmin.from("orders").update({ delivery_started_at: startedAt, delivery_error: null })
      .eq("id", orderId).eq("user_id", userId).eq("status", "paid").is("delivery_started_at", null).select("id").maybeSingle());
    if (claimError) throw claimError;
    if (!claim) return { success: false, delivered: false, message: "Outro processo está a tratar da entrega." };

    const payment = order.payment_reference
      ? `\nValor recebido: ${order.total_amount} ${order.currency}. Referência: ${order.payment_reference}.` : "";
    const confirmation = `Pagamento confirmado para o pedido *${order.order_number}*.${payment}`;
    let acknowledged = 0;
    try {
      for (const file of files) {
        const caption = acknowledged === 0
          ? `${confirmation}\n\nObrigado pela compra!` : `Ficheiro do pedido ${order.order_number}.`;
        const result = await whatsappManager.sendMessage(userId, jid, caption, file.content, "document", undefined,
          file.mimetype, file.name);
        if (!result?.key?.id) throw new Error("Envio sem identificador WhatsApp.");
        acknowledged += 1;
      }
      if (!files.length || writtenDeliverables.length) {
        const body = files.length
          ? `Conteúdo do pedido ${order.order_number}:\n\n${writtenDeliverables.join("\n\n")}`
          : `${confirmation}\n\n${lines.join("\n\n")}\n\nObrigado pela compra!`;
        const result = await whatsappManager.sendMessage(userId, jid, body);
        if (!result?.key?.id) throw new Error("Envio sem identificador WhatsApp.");
      }
    } catch (error) {
      const canRetry = !acknowledged && error instanceof Error && error.message === "WhatsApp session not connected.";
      const { error: updateError } = await supabaseAdmin.from("orders").update({
        delivery_error: canRetry ? "WhatsApp desligado" : acknowledged ? "Envio parcial por verificar" : "Envio por confirmar",
        ...(canRetry ? { delivery_started_at: null } : {})
      }).eq("id", orderId).eq("user_id", userId).eq("status", "paid").eq("delivery_started_at", startedAt);
      if (updateError) console.warn("[Commerce] Could not persist delivery recovery state:", updateError.code);
      return { success: false, delivered: false, message: canRetry && !updateError
        ? "WhatsApp desligado. Ligue a sessão e tente a entrega novamente."
        : "O envio ficou por confirmar. Verifique a conversa antes de qualquer reenvio." };
    }

    const deliveredAt = new Date().toISOString();
    const { data: delivered, error: deliveryError } = await supabaseAdmin.from("orders")
      .update({ status: "fulfilled", fulfilled_at: deliveredAt, updated_at: deliveredAt })
      .eq("id", orderId).eq("user_id", userId).eq("status", "paid").eq("delivery_started_at", startedAt)
      .select("id").maybeSingle();
    if (deliveryError || !delivered) return { success: false, delivered: false, message: "O WhatsApp recebeu a entrega, mas o estado está por confirmar. Verifique a conversa." };
    await this.recordTimelineEvent({
      userId, orderId, phone: order.customer_phone, step: "fulfilled",
      description: `Entrega do pedido ${order.order_number} aceite pelo WhatsApp.`,
      metadata: { deliveredAt, attachments: files.length, ...(team ? { actorId: team.actorId } : {}) }
    });
    void this.syncLeadStage(userId, order.contact_id ?? null, order.customer_phone, "venda_fechada", orderId);
    return { success: true, delivered: true };
  }

  /**
   * Updates manual delivery stage for a paid order and notifies the customer via WhatsApp.
   */
  async updateDeliveryStatus(
    orderId: string,
    userId: string,
    stage: ManualDeliveryStage,
    note?: string | null,
    team?: { actorId: string; organizationId: string },
  ) {
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, status, customer_phone, customer_name, contact_id")
      .eq("id", orderId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!order) return { success: false, status: 404, error: "Pedido não encontrado." };
    if (order.status !== "paid" && order.status !== "fulfilled") {
      return {
        success: false,
        status: 409,
        error: "Confirma o pagamento antes de atualizar o estado de entrega.",
      };
    }

    const meta = MANUAL_DELIVERY_STAGES[stage];
    const cleanNote = typeof note === "string" ? note.trim().slice(0, 280) : "";
    const phone = normalizeContactPhone(order.customer_phone);
    let notified = false;
    if (phone) {
      try {
        if (whatsappManager.getSession(userId)?.status === "connected") {
          const text = buildDeliveryStatusMessage(stage, order.order_number, cleanNote);
          const sent = await whatsappManager.sendMessage(userId, `${phone}@s.whatsapp.net`, text);
          notified = Boolean(sent?.key?.id);
        }
      } catch (notifyErr) {
        console.warn("[Commerce] Delivery status WhatsApp notification skipped:", (notifyErr as Error)?.message || notifyErr);
      }
    }

    if (stage === "delivered" && order.status === "paid") {
      const nowIso = new Date().toISOString();
      await supabaseAdmin
        .from("orders")
        .update({ status: "fulfilled", fulfilled_at: nowIso, updated_at: nowIso, delivery_error: null })
        .eq("id", orderId)
        .eq("user_id", userId)
        .eq("status", "paid");
      void this.syncLeadStage(userId, order.contact_id ?? null, order.customer_phone, "venda_fechada", orderId);
    }

    const description = cleanNote
      ? `${meta.label} — ${cleanNote}`
      : `${meta.label}${notified ? " (cliente avisado no WhatsApp)" : " (sem envio WhatsApp)"}`;

    await this.recordTimelineEvent({
      userId,
      orderId,
      contactId: order.contact_id ?? undefined,
      phone: order.customer_phone || "",
      step: meta.step,
      description,
      metadata: {
        deliveryStage: stage,
        note: cleanNote || null,
        whatsappNotified: notified,
        ...(team ? { actorId: team.actorId } : {}),
      },
    });

    return {
      success: true,
      stage,
      label: meta.label,
      notified,
      orderStatus: stage === "delivered" ? "fulfilled" : order.status,
      message: notified
        ? `Estado atualizado para "${meta.label}" e cliente avisado no WhatsApp!`
        : `Estado atualizado para "${meta.label}" (WhatsApp desligado — cliente não foi avisado).`,
    };
  }

  private async syncLeadStage(
    userId: string,
    contactId: string | null,
    rawPhone: string,
    targetStage: "proposta_enviada" | "venda_fechada",
    orderId?: string
  ) {
    try {
      const phone = normalizeContactPhone(rawPhone);
      let lead: { id: string; stage: string | null } | null = null;
      if (contactId) {
        const { data } = await supabaseAdmin.from("leads").select("id, stage")
          .eq("user_id", userId).eq("contact_id", contactId)
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        lead = data;
      }
      if (!lead && phone) {
        const { data } = await supabaseAdmin.from("leads").select("id, stage")
          .eq("user_id", userId).eq("phone", phone)
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        lead = data;
      }
      if (!lead || lead.stage === targetStage || lead.stage === "venda_fechada") return;
      await supabaseAdmin.from("leads").update({
        stage: targetStage,
        status: targetStage === "venda_fechada" ? "closed" : "active",
        updated_at: new Date().toISOString()
      }).eq("id", lead.id).eq("user_id", userId);
    } catch (e) {
      console.warn("[CommerceService] Non-blocking lead sync skipped:", { orderId, code: (e as { code?: string } | null)?.code });
    }
  }

  /**
   * Records a timeline event into agent_operations
   */
  async recordTimelineEvent(params: {
    userId: string;
    orderId?: string;
    contactId?: string;
    phone: string;
    step: string;
    description: string;
    metadata?: any;
  }) {
    try {
      await supabaseAdmin.from("agent_operations").insert({
        user_id: params.userId,
        order_id: params.orderId || null,
        contact_id: params.contactId || null,
        phone: params.phone,
        step: params.step,
        description: params.description,
        metadata: params.metadata || {},
        created_at: new Date().toISOString()
      });
    } catch (e) {
      console.error("[CommerceService] Error recording timeline event:", e);
    }
  }

  /**
   * Retrieves timeline events for an order or user
   */
  async getOrderTimeline(orderId: string, userId: string, includePrivateFields = true) {
    const events = supabaseAdmin.from("agent_operations");
    const query = includePrivateFields ? events.select("*") : events.select("id,step,created_at");
    const { data, error } = await query
      .eq("order_id", orderId).eq("user_id", userId)
      .order("created_at", { ascending: true });

    if (error) throw error;
    return includePrivateFields ? data ?? []
      : (data ?? []).map((event) => ({ ...event, description: sellerOperationSummary(event.step) }));
  }
}

export const commerceService = new CommerceService();

