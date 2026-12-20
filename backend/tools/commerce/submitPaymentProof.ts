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

  const [verificationsRes, ordersRes] = await Promise.all([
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
  ]);

  if (verificationsRes.error) throw verificationsRes.error;
  if (ordersRes.error) throw ordersRes.error;

  const matchedVerification = (verificationsRes.data ?? []).some(
    (row) => normalizeRef(row.transaction_reference) === normalized
  );
  if (matchedVerification) return true;

  return (ordersRes.data ?? []).some(
    (row) => normalizeRef(row.payment_reference) === normalized
  );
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
      if (!orders?.length) return { success: false, message: "Não encontrei um pedido pendente para este contacto." };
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
