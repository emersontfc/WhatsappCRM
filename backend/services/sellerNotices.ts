import { supabaseAdmin } from "../supabaseAdmin.ts";

type NoticeTransport = {
  getSessionStatus(userId: string): string;
  sendMessage(userId: string, jid: string, text: string): Promise<{ key?: { id?: string | null } } | null | undefined>;
};

type Claim = {
  id: string;
  user_id: string;
  order_id: string;
  kind: "proof_review" | "rejection";
  recipient: string | null;
  order_number: string;
  rejected_reason: string | null;
  claim_token: string;
  proof_details?: {
    amount: number | null;
    order_total: number | null;
    currency: string;
    provider: string;
    transaction_reference: string;
    sender_name: string;
    sender_phone: string;
  };
};

const methodLabels: Record<string, string> = {
  mpesa: "M-Pesa",
  emola: "e-Mola",
  bank_transfer: "Transferência bancária",
  reference: "Referência",
};

const moneyFmt = new Intl.NumberFormat("pt-MZ", { maximumFractionDigits: 2 });

async function loadProofAlertDetails(claim: Claim): Promise<Claim["proof_details"] | undefined> {
  if (claim.kind !== "proof_review") return undefined;
  try {
    const [{ data: proof }, { data: order }] = await Promise.all([
      supabaseAdmin
        .from("payment_verifications")
        .select("amount,currency,provider,transaction_reference,sender_name,sender_phone")
        .eq("user_id", claim.user_id)
        .eq("order_id", claim.order_id)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("orders")
        .select("total_amount,currency")
        .eq("user_id", claim.user_id)
        .eq("id", claim.order_id)
        .maybeSingle(),
    ]);
    if (!proof) return undefined;
    return {
      amount: proof.amount != null ? Number(proof.amount) : null,
      order_total: order?.total_amount != null ? Number(order.total_amount) : null,
      currency: proof.currency || order?.currency || "MT",
      provider: proof.provider || "other",
      transaction_reference: proof.transaction_reference || "",
      sender_name: proof.sender_name || "",
      sender_phone: proof.sender_phone || "",
    };
  } catch {
    return undefined;
  }
}

type Outcome =
  | { status: "sent"; receipt: string }
  | { status: "retry"; reason: "whatsapp_offline" }
  | { status: "failed"; reason: "missing_recipient" }
  | { status: "uncertain"; reason: "ack_timeout" | "no_receipt" | "transport_unknown" };

function message(claim: Claim) {
  if (claim.kind === "proof_review") {
    const d = claim.proof_details;
    if (d) {
      const method = methodLabels[d.provider] ?? (d.provider || "Outro");
      const amountText = d.amount != null && Number.isFinite(d.amount) ? `${moneyFmt.format(d.amount)} ${d.currency}` : "Não identificado";
      const totalText = d.order_total != null && Number.isFinite(d.order_total) ? `${moneyFmt.format(d.order_total)} ${d.currency}` : "";
      const sender = [d.sender_name, d.sender_phone].filter(Boolean).join(" · ") || "Não identificado";
      const warning = d.amount != null && d.order_total != null && d.amount < d.order_total
        ? `\n⚠️ *Atenção:* valor inferior ao total do pedido (${totalText})!`
        : "";
      return [
        `AgentX: comprovativo recebido para o pedido *${claim.order_number}*${totalText ? ` (${totalText})` : ""}.`,
        `• Método: ${method}`,
        `• Valor no SMS: ${amountText}`,
        `• Referência: ${d.transaction_reference || "Sem referência"}`,
        `• Remetente: ${sender}${warning}`,
        "",
        "Responde:",
        "1 - Aprovar e entregar",
        "2 - Rejeitar comprovativo",
      ].join("\n");
    }
    return [
      `AgentX: o pedido *${claim.order_number}* tem um comprovativo pendente.`,
      "",
      "Responde:",
      "1 - Aprovar e entregar",
      "2 - Rejeitar comprovativo",
    ].join("\n");
  }
  const reason = claim.rejected_reason?.trim();
  return `O comprovativo do pedido ${claim.order_number} foi rejeitado.${reason ? " Motivo: " + reason : ""} Envia um novo comprovativo ou fala com a equipa.`;
}

export async function dispatchSellerNotice(transport: NoticeTransport, claim: Claim, timeout = 45_000): Promise<Outcome> {
  if (transport.getSessionStatus(claim.user_id) !== "connected") return { status: "retry", reason: "whatsapp_offline" };
  if (!claim.recipient || !/^[1-9]\d{7,14}$/.test(claim.recipient)) return { status: "failed", reason: "missing_recipient" };

  let timer: NodeJS.Timeout | undefined;
  const deadline = Symbol("notice deadline");
  try {
    const result = await Promise.race([
      transport.sendMessage(claim.user_id, `${claim.recipient}@s.whatsapp.net`, message(claim)),
      new Promise<typeof deadline>((resolve) => {
        timer = setTimeout(() => resolve(deadline), timeout);
        timer.unref();
      }),
    ]);
    if (result === deadline) return { status: "uncertain", reason: "ack_timeout" };
    const receipt = result?.key?.id?.trim();
    if (receipt && receipt.length <= 200) return { status: "sent", receipt };
    return { status: "uncertain", reason: "no_receipt" };
  } catch (error) {
    if (error instanceof Error && error.message === "WhatsApp session not connected.") {
      return { status: "retry", reason: "whatsapp_offline" };
    }
    return { status: "uncertain", reason: "transport_unknown" };
  } finally {
    clearTimeout(timer);
  }
}

export async function processSellerNotices(transport: NoticeTransport, now = new Date(), scope?: { userId: string; noticeId?: string }) {
  const { data, error } = await supabaseAdmin.rpc("agentx_claim_seller_notices", {
    p_now: now.toISOString(),
    ...(scope ? { p_user: scope.userId, p_notice: scope.noticeId ?? null } : {}),
  }).abortSignal(AbortSignal.timeout(8_000));
  if (error) throw error;

  await Promise.all(((data ?? []) as Claim[]).map(async (claim) => {
    const proofDetails = await loadProofAlertDetails(claim);
    const outcome = await dispatchSellerNotice(transport, proofDetails ? { ...claim, proof_details: proofDetails } : claim);
    const { data: recorded, error: finishError } = await supabaseAdmin.rpc("agentx_finish_seller_notice", {
      p_user: claim.user_id, p_notice: claim.id, p_claim: claim.claim_token, p_outcome: outcome.status,
      p_reason: "reason" in outcome ? outcome.reason : null,
      p_receipt: "receipt" in outcome ? outcome.receipt : null,
      p_now: new Date().toISOString(),
    }).abortSignal(AbortSignal.timeout(8_000));
    if (finishError || recorded !== true) console.warn("[SellerNotices] Notice acknowledgement could not be recorded:", finishError?.code);
  }));
}

export async function retrySellerNotice(actorId: string, organizationId: string | null, noticeId: string) {
  const { data, error } = await supabaseAdmin.rpc("agentx_retry_seller_notice", {
    p_actor: actorId, p_org: organizationId, p_notice: noticeId,
  }).abortSignal(AbortSignal.timeout(8_000));
  if (error) throw error;
  if (typeof data !== "boolean") throw new Error("Notice retry was not acknowledged");
  return data;
}
