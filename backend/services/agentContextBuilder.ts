import { supabaseAdmin } from "../supabaseAdmin.ts";

export interface AgentContextInput {
  userId: string;
  role: "admin" | "lead";
  contactId?: string | null;
  phone?: string;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  created: "Criado (aguarda pagamento)",
  awaiting_payment: "Aguarda pagamento",
  verification_pending: "Comprovativo em revisão humana",
  paid: "Pago (entrega pendente)",
  fulfilled: "Entregue",
  rejected: "Comprovativo rejeitado",
  cancelled: "Cancelado",
  expired: "Reserva expirada",
  refunded: "Reembolsado",
};

function determineNextFlowStep(orders: any[]): string {
  if (!orders || orders.length === 0) {
    return "Passo atual: Descoberta / Escolha de produto → Próximo passo: Apresentar produto do catálogo e confirmar interesse para gerar pedido.";
  }

  const pendingProof = orders.find((o) => o.status === "verification_pending");
  if (pendingProof) {
    return `Passo atual: Comprovativo em aprovação manual (${pendingProof.order_number}) → Próximo passo: Aguardar confirmação humana no painel antes de prometer entrega.`;
  }

  const awaitingPayment = orders.find((o) => o.status === "awaiting_payment" || o.status === "created");
  if (awaitingPayment) {
    return `Passo atual: Pedido e reserva criados (${awaitingPayment.order_number}) → Próximo passo: Cliente efetuar pagamento e enviar comprovativo (ou código/SMS da transação).`;
  }

  const paidPendingDelivery = orders.find((o) => o.status === "paid");
  if (paidPendingDelivery) {
    return `Passo atual: Pagamento aprovado (${paidPendingDelivery.order_number}) → Próximo passo: Concluir entrega do produto/serviço.`;
  }

  return "Passo atual: Cliente sem pedidos em aberto → Próximo passo: Ajudar em nova compra ou dúvida.";
}

export async function buildAgentBusinessAndCustomerContext(input: AgentContextInput): Promise<string> {
  const { userId, role, contactId, phone } = input;
  const sections: string[] = [];

  try {
    const [companyRes, sellerRes] = await Promise.all([
      supabaseAdmin
        .from("company_profile")
        .select("business_name, niche, business_hours, address, delivery_info, description, faq, timezone")
        .eq("user_id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("agentx_seller_settings")
        .select("payment_method, payment_destinations")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    const company = companyRes.data;
    const seller = sellerRes.data;
    const activeMethods = seller?.payment_destinations
      ? Object.keys(seller.payment_destinations).filter((k) => Boolean(seller.payment_destinations[k]?.recipient))
      : [];

    if (company || activeMethods.length > 0) {
      const companyInfo = {
        empresa: company?.business_name || undefined,
        segmento: company?.niche || undefined,
        horario: company?.business_hours || undefined,
        localizacao: company?.address || undefined,
        entregas: company?.delivery_info || undefined,
        sobre: company?.description || undefined,
        faq: company?.faq || undefined,
        metodos_pagamento_ativos: activeMethods.length > 0 ? activeMethods : undefined,
      };
      sections.push(`DADOS DA EMPRESA:\n${JSON.stringify(companyInfo)}`);
    }
  } catch {
    // Non-fatal: company profile optional
  }

  if (role === "lead") {
    sections.push(
      "REGRA DO FLUXO DE COMPRA:\nproduto → proposta → pedido e reserva → pagamento → comprovativo → aprovação manual → entrega."
    );

    try {
      const cleanPhone = (phone || "").replace(/\D/g, "");
      const buildOrdersFilter = () => {
        let query = supabaseAdmin
          .from("orders")
          .select("id, order_number, status, total_amount, currency, reservation_expires_at, payment_method, created_at")
          .eq("user_id", userId);
        if (contactId && cleanPhone) {
          query = query.or(`contact_id.eq.${contactId},customer_phone.eq.${cleanPhone}`);
        } else if (contactId) {
          query = query.eq("contact_id", contactId);
        } else if (cleanPhone) {
          query = query.eq("customer_phone", cleanPhone);
        }
        return query;
      };

      const openOrdersQuery = contactId || cleanPhone
        ? buildOrdersFilter()
            .in("status", ["created", "awaiting_payment", "verification_pending", "paid"])
            .order("created_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: [] as any[] });

      const lastDeliveredQuery = contactId || cleanPhone
        ? buildOrdersFilter()
            .eq("status", "fulfilled")
            .order("created_at", { ascending: false })
            .limit(1)
        : Promise.resolve({ data: [] as any[] });

      const appointmentsQuery = cleanPhone
        ? supabaseAdmin
            .from("appointments")
            .select("appointment_date, start_time, status, services(name)")
            .eq("user_id", userId)
            .eq("customer_phone", cleanPhone)
            .in("status", ["scheduled", "confirmed"])
            .order("appointment_date", { ascending: true })
            .limit(3)
        : Promise.resolve({ data: [] as any[] });

      const [openOrdersRes, deliveredRes, appsRes] = await Promise.all([
        openOrdersQuery,
        lastDeliveredQuery,
        appointmentsQuery,
      ]);

      const openOrders = (openOrdersRes as any)?.data ?? [];
      const lastDelivered = ((deliveredRes as any)?.data ?? [])[0] ?? null;
      const appointments = (appsRes as any)?.data ?? [];

      const customerCard = {
        pedidos_em_aberto: openOrders.map((o: any) => ({
          numero: o.order_number,
          estado: ORDER_STATUS_LABELS[o.status] || o.status,
          valor: `${o.total_amount} ${o.currency || "MT"}`,
          reserva_expira_em: o.reservation_expires_at || null,
        })),
        ultima_entrega: lastDelivered
          ? { numero: lastDelivered.order_number, valor: `${lastDelivered.total_amount} ${lastDelivered.currency || "MT"}`, data: lastDelivered.created_at }
          : null,
        marcacoes_ativas: appointments.map((a: any) => ({
          data: a.appointment_date,
          hora: a.start_time,
          servico: a.services?.name || "Serviço",
          estado: a.status,
        })),
        situacao_no_fluxo: determineNextFlowStep(openOrders),
      };

      sections.push(`FICHA ATUAL DO CLIENTE:\n${JSON.stringify(customerCard)}`);
    } catch {
      // Non-fatal: customer card optional
    }
  }

  return sections.length > 0 ? `\n\n${sections.join("\n\n")}` : "";
}
