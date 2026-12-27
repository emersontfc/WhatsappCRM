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

function nicheFlowInstruction(rawNiche: unknown): string {
  const s = String(rawNiche || "").trim().toLowerCase();
  const baseRule = "Conversa sempre como um especialista humano simpático e direto em pt-MZ (\"tu\"). Não atires menus numerados em saudações (\"oi\", \"olá\") ou perguntas abertas — ouve primeiro e ajuda de forma natural.";
  if (s === "clinic" || s === "clinica" || s === "saude" || s === "consultorio") {
    return `MODO DO NEGÓCIO (CLÍNICA / SAÚDE):\n${baseRule}\nAtua como uma rececionista experiente: acolhe o paciente com empatia, esclarece os serviços/duração/valores reais abaixo, indica os profissionais disponíveis e só inicia a marcação guiada ou 'get_booking_link' quando o paciente quiser marcar. Nunca faças diagnósticos médicos nem confirmes datas sem registo no sistema.`;
  }
  if (s === "pharmacy" || s === "farmacia" || s === "drogaria") {
    return `MODO DO NEGÓCIO (FARMÁCIA & SAÚDE):\n${baseRule}\nAtua com rigor e cuidado: consulta preços e stock reais no catálogo, recolhe pedidos para entrega/levantamento e transfere sempre receitas médicas, dosagens ou dúvidas clínicas para um farmacêutico/equipa humana. Nunca prescrevas medicamentos nem aproves pagamentos automaticamente.`;
  }
  if (s === "real_estate" || s === "imobiliaria" || s === "imoveis" || s === "arrendamento") {
    return `MODO DO NEGÓCIO (IMOBILIÁRIA):\n${baseRule}\nAtua como um consultor imobiliário experiente: pergunta tipo de imóvel, zona e orçamento, apresenta imóveis reais com detalhes/fotos do catálogo, qualifica o lead e convida naturalmente para agendar visita via fluxo guiado ou 'get_booking_link'. Nunca inventes preços, áreas ou disponibilidade.`;
  }
  if (s === "education" || s === "escola" || s === "cursos" || s === "formacao" || s === "explicacoes") {
    return `MODO DO NEGÓCIO (ESCOLA & CURSOS):\n${baseRule}\nAtua como um orientador de matrículas: explica cursos/turmas/horários com base nos dados reais, responde dúvidas sobre valores e pagamentos, qualifica o interessado e orienta a inscrição ou encaminha para a secretaria humana quando necessário.`;
  }
  if (s === "auto" || s === "oficina" || s === "mecanica" || s === "viaturas" || s === "rentacar") {
    return `MODO DO NEGÓCIO (OFICINA & AUTO):\n${baseRule}\nAtua como um rececionista técnico: identifica marca/modelo/problema ou peça procurada, apresenta serviços ou peças reais do catálogo/agenda e ajuda a marcar revisão ou pedir orçamento com a equipa.`;
  }
  if (s === "salon" || s === "salao" || s === "barbearia" || s === "estetica" || s === "services" || s === "servicos") {
    return `MODO DO NEGÓCIO (BARBEARIA / SALÃO / SERVIÇOS):\n${baseRule}\nAtua como alguém da equipa que domina todos os serviços abaixo (duração, preços reais e profissionais). Recomenda o serviço adequado e convida naturalmente para marcar horário quando o cliente mostrar interesse. Se houver sinal/pagamento, aguarda aprovação humana.`;
  }
  if (s === "restaurant" || s === "restaurante" || s === "bar" || s === "lanchonete") {
    return `MODO DO NEGÓCIO (RESTAURANTE):\n${baseRule}\nAtua como um atendente atento: conhece o cardápio real, recomenda pratos, informa preços/disponibilidade e orienta encomendas para entrega/levantamento e comprovativo de pagamento. Nunca inventes pratos, preços ou prazos.`;
  }
  if (s === "retail" || s === "vendas" || s === "comercio" || s === "loja" || s === "ecommerce") {
    return `MODO DO NEGÓCIO (COMÉRCIO & VENDAS):\n${baseRule}\nAtua como um vendedor consultivo: entende o que o cliente procura, se não tiveres exatamente o modelo pedido diz com sinceridade e sugere de forma natural a opção parecida do catálogo (ou oferece mostrar a foto). Fluxo: produto → detalhes/foto → pedido e reserva → pagamento → comprovativo → aprovação manual → entrega.`;
  }
  return `MODO DO NEGÓCIO (GERAL):\n${baseRule}\nConhece profundamente a empresa, responde dúvidas com base nos dados reais, apresenta produtos ou serviços disponíveis quando fizer sentido, qualifica leads e encaminha para a equipa humana quando necessário.`;
}

export async function buildAgentBusinessAndCustomerContext(input: AgentContextInput): Promise<string> {
  const { userId, role, contactId, phone } = input;
  const sections: string[] = [];
  let activeNiche: string | undefined;

  try {
    const [companyRes, sellerRes] = await Promise.all([
      supabaseAdmin
        .from("company_profile")
        .select("name, type, description, timezone, settings")
        .eq("user_id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("agentx_seller_settings")
        .select("payment_method, payment_destinations")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    const company = companyRes.data;
    const settings = (company?.settings && typeof company.settings === "object" ? company.settings : {}) as Record<string, any>;
    activeNiche = company?.type || undefined;
    const seller = sellerRes.data;
    const activeMethods = seller?.payment_destinations
      ? Object.keys(seller.payment_destinations).filter((k) => Boolean(seller.payment_destinations[k]?.recipient))
      : [];

    if (company || activeMethods.length > 0) {
      const companyInfo = {
        empresa: company?.name || undefined,
        segmento: company?.type || undefined,
        horario: settings.business_hours || settings.opening_hours || undefined,
        localizacao: settings.address || settings.location || undefined,
        entregas: settings.delivery_info || undefined,
        sobre: company?.description || undefined,
        faq: settings.faq || undefined,
        metodos_pagamento_ativos: activeMethods.length > 0 ? activeMethods : undefined,
      };
      sections.push(`DADOS DA EMPRESA:\n${JSON.stringify(companyInfo)}`);
    }
  } catch {
    // Non-fatal: company profile optional
  }

  if (role === "lead") {
    sections.push(nicheFlowInstruction(activeNiche));

    // Provide real services & professionals for clinic/services/general modes so the agent is a true domain expert
    const nicheLower = String(activeNiche || "").trim().toLowerCase();
    const includeBookingsCatalog = ["clinic", "clinica", "saude", "consultorio", "services", "servicos", "estetica", "salao", "salon", "barbearia", "auto", "oficina", "mecanica", "real_estate", "imobiliaria", "education", "escola", "general", "geral", ""].includes(nicheLower);
    if (includeBookingsCatalog) {
      try {
        const [servicesRes, profsRes] = await Promise.all([
          supabaseAdmin
            .from("services")
            .select("name, duration_minutes, price")
            .eq("user_id", userId)
            .eq("active", true)
            .limit(20),
          supabaseAdmin
            .from("professionals")
            .select("name, role")
            .eq("user_id", userId)
            .eq("active", true)
            .limit(15),
        ]);
        const svcLines = (!servicesRes.error && servicesRes.data || []).map((s: any) =>
          `- ${s.name}${s.duration_minutes ? ` (${s.duration_minutes} min)` : ""}${s.price != null ? ` · ${s.price} MT` : ""}`
        );
        const profLines = (!profsRes.error && profsRes.data || []).map((p: any) =>
          `- ${p.name}${p.role ? ` (${p.role})` : ""}`
        );
        if (svcLines.length) sections.push(`SERVIÇOS DISPONÍVEIS PARA MARCAÇÃO:\n${svcLines.join("\n")}`);
        if (profLines.length) sections.push(`EQUIPA / PROFISSIONAIS ATIVOS:\n${profLines.join("\n")}`);
      } catch {
        // Non-fatal: services/professionals tables may not exist in all setups
      }
    }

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
