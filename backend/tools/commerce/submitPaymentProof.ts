import type { ToolDefinition, ToolContext, ToolResult } from "../types.ts";
import { commerceService } from "../../services/commerceService.ts";
import { compareProofRecipient, parseMozambicanReceiptSMS } from "../../services/paymentProofSms.ts";
import { supabaseAdmin } from "../../supabaseAdmin.ts";
import { normalizeContactPhone } from "../../../shared/contactPhone.ts";

const expiredProofReply = "A reserva expirou. Se já pagaste, fala com a equipa e indica o número do pedido antes de fazer outro pagamento.";
const smsOnlyReply = "Por favor, copia e cola o texto oficial do SMS de confirmação do M-Pesa ou e-Mola (com o valor e a referência da transação). Não uses apenas fotos ou capturas de ecrã.";

const normalizeRef = (value?: string | null) =>
  typeof value === "string" ? value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() : "";

async function isDuplicateReference(userId: string, rawReference: string): Promise<boolean> {
  const normalized = normalizeRef(rawReference);
  if (normalized.length < 4) return false;

  const [verificationsRes, ordersRes, cyclesRes] = await Promise.all([
    supabaseAdmin
      .from("payment_verifications")
      .select("id,transaction_reference")
      .eq("user_id", userId)
      .in("status", ["pending", "approved"])
      .neq("transaction_reference", "")
      .limit(200),
    supabaseAdmin
      .from("orders")
      .select("id,payment_reference")
      .eq("user_id", userId)
      .in("status", ["paid", "fulfilled"])
      .neq("payment_reference", "")
      .limit(200),
    supabaseAdmin
      .from("payment_subscription_cycles")
      .select("id,payment_reference")
      .eq("user_id", userId)
      .in("status", ["awaiting_proof", "paid"])
      .not("payment_reference", "is", null)
      .neq("payment_reference", "")
      .limit(200),
  ]);

  if (verificationsRes.error) throw verificationsRes.error;
  if (ordersRes.error) throw ordersRes.error;
  if (cyclesRes.error) throw cyclesRes.error;

  const matchedVerification = (verificationsRes.data ?? []).some(
    (row) => normalizeRef(row.transaction_reference) === normalized
  );
  if (matchedVerification) return true;

  const matchedOrder = (ordersRes.data ?? []).some(
    (row) => normalizeRef(row.payment_reference) === normalized
  );
  if (matchedOrder) return true;

  return (cyclesRes.data ?? []).some(
    (row) => normalizeRef(row.payment_reference) === normalized
  );
}

// [SUBSCRIPTION_SMS_PROOF_V1]
function buildMzPhoneCandidates(primaryPhone: string, jid?: string): string[] {
  const candidates = new Set<string>();
  const addPhone = (raw?: string | null) => {
    const normalized = normalizeContactPhone(raw);
    if (!normalized) return;
    candidates.add(normalized);
    if (/^2588[2-7]\d{7}$/.test(normalized)) {
      candidates.add(normalized.slice(3));
    }
  };
  addPhone(primaryPhone);
  const jidPhone = /^(\d{8,15})(?::\d+)?@(s\.whatsapp\.net|c\.us)$/i.exec(jid ?? "")?.[1];
  if (jidPhone) addPhone(jidPhone);
  return Array.from(candidates);
}

function resolveSmsProvider(provider: string, reference: string, rawText: string): "mpesa" | "emola" | "bank_transfer" | "reference" | "other" {
  if (provider === "emola" || /^PP\d{6}\.\d{4}\.[A-Z]\d+$/i.test(reference) || /\b(?:e[ -]?mola|movitel)\b/i.test(rawText)) {
    return "emola";
  }
  if (provider === "mpesa" || /\b(?:m[ -]?pesa|vodacom)\b/i.test(rawText)) {
    return "mpesa";
  }
  if (provider === "bank_transfer") return "bank_transfer";
  if (provider === "reference") return "reference";
  return "other";
}

function formatProviderLabel(provider: string): string {
  if (provider === "emola") return "e-Mola";
  if (provider === "mpesa") return "M-Pesa";
  if (provider === "bank_transfer") return "Transferência Bancária";
  return "Pagamento";
}

function formatCurrencyAmount(amount: number, currency: string): string {
  const num = Number(amount || 0);
  const formatted = Number.isInteger(num)
    ? String(num)
    : num.toFixed(2);
  return `${formatted} ${currency || "MT"}`;
}

async function notifyAdminsSubscriptionProof(
  ctx: ToolContext,
  payload: {
    customerName: string;
    customerPhone: string;
    subscriptionTitle: string;
    providerLabel: string;
    reference: string;
    paidAmount: number;
    expectedAmount: number;
    currency: string;
    amountDiffers: boolean;
    rawSms: string;
  }
): Promise<void> {
  try {
    const wa = ctx.whatsappManager as {
      getSessionStatus?: (userId: string) => string;
      sendMessage?: (userId: string, jid: string, text: string) => Promise<unknown>;
    } | undefined;
    if (!wa?.sendMessage || (wa.getSessionStatus && wa.getSessionStatus(ctx.userId) !== "connected")) {
      return;
    }

    const [{ data: userRow }, { data: sellerRow }] = await Promise.all([
      supabaseAdmin.from("users").select("phone,admin_phones").eq("id", ctx.userId).maybeSingle(),
      supabaseAdmin.from("agentx_seller_settings").select("notification_phone").eq("user_id", ctx.userId).maybeSingle(),
    ]);

    const adminPhones = new Set<string>();
    const rawList = [
      userRow?.phone,
      sellerRow?.notification_phone,
      ...(typeof userRow?.admin_phones === "string" ? userRow.admin_phones.split(/[\n,;]+/) : []),
    ];
    for (const raw of rawList) {
      const normalized = normalizeContactPhone(raw);
      if (normalized) adminPhones.add(normalized);
    }
    if (adminPhones.size === 0) return;

    const preview = payload.rawSms.replace(/\s+/g, " ").trim().slice(0, 260);
    const lines = [
      "💳 *Novo comprovativo de cobrança*",
      "",
      `• *Cobrança:* ${payload.subscriptionTitle}`,
      `• *Cliente:* ${payload.customerName} (${payload.customerPhone})`,
      `• *Método:* ${payload.providerLabel}`,
      `• *Ref.:* ${payload.reference}`,
      `• *Valor no SMS:* ${formatCurrencyAmount(payload.paidAmount, payload.currency)}`,
      `• *Valor esperado:* ${formatCurrencyAmount(payload.expectedAmount, payload.currency)}`,
      ...(payload.amountDiffers ? ["", "⚠️ *Atenção:* o valor pago no SMS difere do valor esperado."] : []),
      "",
      `SMS: _${preview}_`,
      "",
      "Confirma o recebimento no painel (Cobranças) para marcar como pago.",
    ];
    const message = lines.join("\n");

    for (const adminPhone of adminPhones) {
      try {
        await wa.sendMessage(ctx.userId, `${adminPhone}@s.whatsapp.net`, message);
      } catch (err) {
        console.warn("[Subscriptions SMS] Failed notifying admin:", (err as Error)?.message || err);
      }
    }
  } catch (err) {
    console.warn("[Subscriptions SMS] Admin notification skipped:", (err as Error)?.message || err);
  }
}

async function tryMatchSubscriptionCycleProof(
  ctx: ToolContext,
  phone: string,
  text: string
): Promise<ToolResult | null> {
  const phoneCandidates = buildMzPhoneCandidates(phone, ctx.jid);
  if (phoneCandidates.length === 0) return null;

  const { data: subs, error: subsError } = await supabaseAdmin
    .from("payment_subscriptions")
    .select("id,customer_name,customer_phone,title,amount,currency,status")
    .eq("user_id", ctx.userId)
    .in("customer_phone", phoneCandidates)
    .in("status", ["active", "paused"])
    .limit(20);

  if (subsError) throw subsError;
  if (!subs?.length) return null;

  const subIds = subs.map((s) => s.id);
  const { data: cycles, error: cyclesError } = await supabaseAdmin
    .from("payment_subscription_cycles")
    .select("id,subscription_id,due_at,amount,currency,status,payment_reference")
    .eq("user_id", ctx.userId)
    .in("subscription_id", subIds)
    .in("status", ["pending", "overdue"])
    .order("due_at", { ascending: true })
    .limit(1);

  if (cyclesError) throw cyclesError;
  const cycle = cycles?.[0];
  if (!cycle) return null;

  const sub = subs.find((s) => s.id === cycle.subscription_id);
  if (!sub) return null;

  const extracted = parseMozambicanReceiptSMS(text);
  if (!extracted || !extracted.transactionReference || extracted.amount <= 0) {
    return { success: false, message: smsOnlyReply };
  }

  const cleanRef = extracted.transactionReference.trim().slice(0, 120);
  const duplicateRef = await isDuplicateReference(ctx.userId, cleanRef);
  if (duplicateRef) {
    return {
      success: false,
      message: `A referência *${cleanRef}* já foi utilizada ou encontra-se em revisão noutro pedido ou cobrança. Verifica o SMS mais recente ou fala com a equipa.`,
    };
  }

  const provider = resolveSmsProvider(extracted.provider, cleanRef, text);
  const providerLabel = formatProviderLabel(provider);
  const currency = cycle.currency || sub.currency || extracted.currency || "MT";
  const expectedAmount = Number(cycle.amount ?? sub.amount ?? 0);
  const paidAmount = Number(extracted.amount);
  const amountDiffers = expectedAmount > 0 && Math.abs(paidAmount - expectedAmount) > 0.01;

  const paidText = formatCurrencyAmount(paidAmount, currency);
  const expectedText = formatCurrencyAmount(expectedAmount, currency);
  const headerTag = amountDiffers
    ? `[${providerLabel} | ref. ${cleanRef} | pago ${paidText} vs esperado ${expectedText}]`
    : `[${providerLabel} | ref. ${cleanRef} | pago ${paidText}]`;
  const storedProofText = `${headerTag}\n${text}`.slice(0, 4000);

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("payment_subscription_cycles")
    .update({
      status: "awaiting_proof",
      payment_reference: cleanRef,
      proof_text: storedProofText,
      updated_at: new Date().toISOString(),
    })
    .eq("id", cycle.id)
    .eq("user_id", ctx.userId)
    .in("status", ["pending", "overdue"])
    .select("id")
    .maybeSingle();

  if (updateError) throw updateError;
  if (!updated) {
    return {
      success: false,
      message: "Esta cobrança já tem um comprovativo em revisão ou foi atualizada. Aguarda a confirmação do administrador.",
    };
  }

  void notifyAdminsSubscriptionProof(ctx, {
    customerName: sub.customer_name || ctx.contactName || "Cliente",
    customerPhone: sub.customer_phone || phone,
    subscriptionTitle: sub.title || "Subscrição",
    providerLabel,
    reference: cleanRef,
    paidAmount,
    expectedAmount,
    currency,
    amountDiffers,
    rawSms: text,
  });

  const message = amountDiffers
    ? `Recebi o teu comprovativo ${providerLabel} da cobrança *${sub.title}* (ref. ${cleanRef}), mas o valor indicado (${paidText}) é diferente do valor esperado (${expectedText}). Já encaminhei para o administrador confirmar. Obrigado!`
    : `Recebi o teu comprovativo ${providerLabel} da cobrança *${sub.title}* (ref. ${cleanRef}, ${paidText}). Já encaminhei para o administrador confirmar. Obrigado!`;

  return {
    success: true,
    message,
    data: {
      subscriptionId: sub.id,
      cycleId: cycle.id,
      provider,
      transactionReference: cleanRef,
      amount: paidAmount,
      expectedAmount,
      amountMismatch: amountDiffers,
    },
  };
}

export const submitPaymentProofTool: ToolDefinition = {
  name: "submitPaymentProof",
  description: "Regista o comprovativo em texto SMS oficial M-Pesa/e-Mola enviado nesta conversa para revisão. Se o cliente tiver vários pedidos, pede o número do pedido antes de registar.",
  category: "payments",
  allowedRoles: ["admin", "lead"],
  riskLevel: "medium",
  parameters: {
    type: "object",
    properties: {
      orderNumber: { type: "string", description: "Número do pedido que o cliente indicou nesta conversa" },
      proofText: { type: "string", description: "Texto original do comprovativo SMS enviado pelo cliente" }
    }
  },
  execute: async (args: { proofText?: string; orderNumber?: string }, ctx: ToolContext): Promise<ToolResult> => {
    const phone = normalizeContactPhone(ctx.phone);
    const text = (ctx.incomingText ?? args.proofText ?? "").trim();
    if (!phone || text.length < 6 || text.length > 4000) {
      return { success: false, message: smsOnlyReply };
    }
    const number = (ctx.incomingText?.match(/\bAGX-[A-Z0-9]+\b/i)?.[0] ?? (!ctx.incomingText ? args.orderNumber : undefined))
      ?.trim().toUpperCase();
    try {
      const phones = /^2588[2-7]\d{7}$/.test(phone) ? [phone, phone.slice(3)] : [phone];
      const statuses = ["created", "awaiting_payment", "verification_pending", "rejected"];
      if (number) statuses.push("expired");
      let lookup = supabaseAdmin
        .from("orders")
        .select("id,order_number,customer_phone,seller_payment,status,total_amount,currency")
        .eq("user_id", ctx.userId)
        .in("customer_phone", phones)
        .in("status", statuses);
      if (number) lookup = lookup.eq("order_number", number);
      const { data: orders, error } = await lookup.limit(2);
      if (error) throw error;
      if (!orders?.length) {
        if (!number) {
          const subscriptionResult = await tryMatchSubscriptionCycleProof(ctx, phone, text);
          if (subscriptionResult) return subscriptionResult;
        }
        return { success: false, message: "Não encontrei um pedido pendente para este contacto." };
      }
      if (orders.length > 1) return { success: false, message: "Há mais de um pedido pendente. Reenvia o comprovativo com o número do pedido." };
      if (orders[0].status === "expired") return { success: false, message: expiredProofReply };

      const extracted = parseMozambicanReceiptSMS(text);
      if (!extracted || !extracted.transactionReference || extracted.amount <= 0) {
        return { success: false, message: smsOnlyReply };
      }

      const duplicateRef = await isDuplicateReference(ctx.userId, extracted.transactionReference);
      if (duplicateRef) {
        return {
          success: false,
          message: `A referência *${extracted.transactionReference}* já foi utilizada ou encontra-se em revisão noutro pedido. Verifica o SMS mais recente ou fala com a equipa.`,
        };
      }

      const orderTotal = Number(orders[0].total_amount) || 0;
      const currency = orders[0].currency || "MT";
      const amountShort = orderTotal > 0 && extracted.amount < orderTotal;
      const evidence = compareProofRecipient(extracted, orders[0].seller_payment);
      const proof = {
        ...extracted,
        ...evidence,
        ...(amountShort ? { amountMismatch: true, expectedAmount: orderTotal } : {}),
      };
      const result = await commerceService.submitPaymentProof(ctx.userId, orders[0], ctx.messageId, proof);

      let message: string;
      if (evidence.recipientMatch === "mismatch") {
        message = `O destinatário deste comprovativo difere dos dados de pagamento do pedido ${orders[0].order_number}. Envia o comprovativo correto ou fala com a equipa.`;
      } else if (!result.created) {
        message = `Este comprovativo já foi registado no pedido ${orders[0].order_number}. Confirma o estado do pedido antes de voltar a pagar.`;
      } else if (amountShort) {
        message = `Recebi o SMS do pedido *${orders[0].order_number}* (ref. ${extracted.transactionReference}), mas o valor indicado (${extracted.amount} ${currency}) é inferior ao total do pedido (${orderTotal} ${currency}). O comprovativo foi enviado para revisão da equipa.`;
      } else {
        message = `O comprovativo do pedido *${orders[0].order_number}* (ref. ${extracted.transactionReference}) foi registado. Aguarda a confirmação do pagamento.`;
      }

      return {
        success: true,
        message,
        data: { verificationId: result.id, orderNumber: orders[0].order_number }
      };
    } catch (error) {
      if ((error as { message?: string } | null)?.message === "Stock reservation expired") {
        return { success: false, message: expiredProofReply };
      }
      return { success: false, message: "Não foi possível registar o comprovativo. Tenta novamente ou fala com a equipa." };
    }
  }
};
