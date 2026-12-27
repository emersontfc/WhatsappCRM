import fs from "node:fs";
import path from "node:path";

const write = (rel, content) => {
  const full = path.join(process.cwd(), rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  if (fs.existsSync(full) && fs.readFileSync(full, "utf8") === content) {
    console.log(`[skip] ${rel}`);
    return;
  }
  fs.writeFileSync(full, content, "utf8");
  console.log(`[write] ${rel}`);
};

write("src/config/businessModes.ts", `export type BusinessModeKey = "retail" | "restaurant" | "clinic" | "services" | "general";

export interface DashboardModeCopy {
  kpi1Label: string; kpi2Label: string; kpi3Label: string;
  leadsTitle: string; leadsSubtitle: string;
  emptyLeadsTitle: string; emptyLeadsSubtitle: string; emptyLeadsCta: string;
}
export interface OrdersModeCopy {
  title: string; subtitle: string; newItemLabel: string; newOrderLabel: string;
  kpiRevenueLabel: string; kpiCompletedLabel: string; kpiCompletedUnit: string;
  kpiPendingLabel: string; kpiCatalogLabel: string;
  tabOrdersLabel: string; tabCatalogLabel: string; searchPlaceholder: string;
  emptyOrdersText: string; emptyOrdersFilteredText: string;
  itemNamePlaceholder: string; itemCategoryPlaceholder: string; itemDescPlaceholder: string;
}
export interface AppointmentsModeCopy {
  headerTitle: string; headerSubtitle: string; newButtonLabel: string; shareButtonLabel: string;
  kpiTodayLabel: string; kpiConfirmedLabel: string; kpiPendingLabel: string;
  tabAgendaLabel: string; tabServicesLabel: string; tabProfessionalsLabel: string;
  searchPlaceholder: string; emptyTitle: string; emptySubtitle: string; emptyCta: string;
  entityLabel: string; customerLabel: string;
}
export interface SellerModeCopy { subtitle: string; setupTitle: string; ordersTitle: string; emptyOrdersText: string; }
export interface MenuBuilderModeCopy { title: string; subtitle: string; provisionButtonLabel: string; newButtonLabel: string; emptyText: string; emptyCta: string; }
export interface AgentModeCopy { title: string; subtitle: string; instructionsPlaceholder: string; testPlaceholder: string; }

export interface BusinessModeConfig {
  key: BusinessModeKey; label: string;
  pathLabels: Record<string, string>; secondaryPaths: ReadonlySet<string>;
  dashboard: DashboardModeCopy; orders: OrdersModeCopy; appointments: AppointmentsModeCopy;
  seller: SellerModeCopy; menuBuilder: MenuBuilderModeCopy; agent: AgentModeCopy;
}

export const ALWAYS_VISIBLE_PAYMENT_PATHS: ReadonlySet<string> = new Set(["/orders", "/subscriptions"]);

export const BUSINESS_MODES: Record<BusinessModeKey, BusinessModeConfig> = {
  retail: {
    key: "retail", label: "Loja & Vendas",
    pathLabels: { "/orders": "Pedidos e catálogo", "/seller": "Vendedor IA", "/appointments": "Agendamentos / entregas", "/subscriptions": "Cobranças e subscrições" },
    secondaryPaths: new Set(["/appointments"]),
    dashboard: { kpi1Label: "Clientes no funil", kpi2Label: "Conversas de venda", kpi3Label: "Ações do vendedor IA", leadsTitle: "Oportunidades quentes", leadsSubtitle: "Clientes com interesse em produtos ou pedidos", emptyLeadsTitle: "Sem oportunidades abertas", emptyLeadsSubtitle: "Os leads aparecem quando pedem preço, stock ou pagamento no WhatsApp.", emptyLeadsCta: "Ver contactos" },
    orders: { title: "Pedidos e catálogo", subtitle: "Gere produtos, confirma M-Pesa/e-Mola e acompanha entregas.", newItemLabel: "Novo produto", newOrderLabel: "Novo pedido", kpiRevenueLabel: "Faturamento aprovado", kpiCompletedLabel: "Vendas concluídas", kpiCompletedUnit: "pedidos", kpiPendingLabel: "Comprovativos pendentes", kpiCatalogLabel: "Produtos no catálogo", tabOrdersLabel: "Pedidos", tabCatalogLabel: "Catálogo de produtos", searchPlaceholder: "Buscar por pedido, cliente ou telefone...", emptyOrdersText: "Ainda não há pedidos registados na loja.", emptyOrdersFilteredText: "Nenhum pedido com estes filtros.", itemNamePlaceholder: "Ex.: Ténis Nike Air, Pacote 5GB", itemCategoryPlaceholder: "Ex.: Calçado, Eletrónica, Pacotes", itemDescPlaceholder: "Descrição usada pela IA para apresentar o produto..." },
    appointments: { headerTitle: "Agendamentos / entregas", headerSubtitle: "Coordena levantamentos em loja, entregas e avisos por WhatsApp.", newButtonLabel: "Novo agendamento", shareButtonLabel: "Link de agendamento", kpiTodayLabel: "Entregas / visitas hoje", kpiConfirmedLabel: "Confirmadas hoje", kpiPendingLabel: "Por confirmar", tabAgendaLabel: "Agenda de entregas", tabServicesLabel: "Tipos de entrega / serviço", tabProfessionalsLabel: "Estafetas / equipa", searchPlaceholder: "Buscar cliente ou entrega...", emptyTitle: "Sem agendamentos para esta data.", emptySubtitle: "Marca um levantamento ou entrega, ou partilha o link.", emptyCta: "Agendar entrega", entityLabel: "entrega", customerLabel: "cliente" },
    seller: { subtitle: "Prepara a loja, meios de pagamento e acompanha vendas do WhatsApp.", setupTitle: "Preparar a primeira venda", ordersTitle: "Pedidos recentes", emptyOrdersText: "Os pedidos feitos no WhatsApp aparecem aqui." },
    menuBuilder: { title: "Menu de loja no WhatsApp", subtitle: "Cria menus numéricos para catálogo, promoções e estado do pedido.", provisionButtonLabel: "Gerar fluxo de loja", newButtonLabel: "Novo menu", emptyText: "Ainda não criaste um menu para a loja.", emptyCta: "Criar primeiro menu" },
    agent: { title: "Vendedor IA", subtitle: "Configura o vendedor automático para preços, stock e fecho de pedidos.", instructionsPlaceholder: "Ex.: És o vendedor da loja em Maputo. Indica preços em MT e ajuda a pagar via M-Pesa/e-Mola...", testPlaceholder: "Testa como cliente (ex.: quanto custa o produto 1?)..." },
  },
  restaurant: {
    key: "restaurant", label: "Restaurante",
    pathLabels: { "/orders": "Cardápio e pedidos", "/seller": "Atendente IA", "/appointments": "Reservas de mesa", "/subscriptions": "Planos e entregas" },
    secondaryPaths: new Set(["/appointments"]),
    dashboard: { kpi1Label: "Clientes registados", kpi2Label: "Mensagens de pedidos", kpi3Label: "Respostas do atendente", leadsTitle: "Últimos pedidos e reservas", leadsSubtitle: "Clientes que pediram cardápio, take-away ou mesa", emptyLeadsTitle: "Sem pedidos ou reservas recentes", emptyLeadsSubtitle: "Aparecem aqui quando pedem cardápio ou reservam mesa.", emptyLeadsCta: "Ver clientes" },
    orders: { title: "Cardápio e pedidos", subtitle: "Atualiza pratos e bebidas, confirma pagamentos e acompanha entregas.", newItemLabel: "Novo prato / item", newOrderLabel: "Novo pedido", kpiRevenueLabel: "Faturação aprovada", kpiCompletedLabel: "Pedidos concluídos", kpiCompletedUnit: "pedidos", kpiPendingLabel: "Comprovativos pendentes", kpiCatalogLabel: "Itens no cardápio", tabOrdersLabel: "Pedidos", tabCatalogLabel: "Cardápio", searchPlaceholder: "Buscar por pedido, cliente ou telefone...", emptyOrdersText: "Ainda não entraram pedidos no restaurante.", emptyOrdersFilteredText: "Nenhum pedido com estes filtros.", itemNamePlaceholder: "Ex.: Frango à Zambeziana, Pizza Média", itemCategoryPlaceholder: "Ex.: Pratos, Bebidas, Sobremesas", itemDescPlaceholder: "Ingredientes, acompanhamentos ou tempo de preparação..." },
    appointments: { headerTitle: "Reservas de mesa", headerSubtitle: "Gere reservas de mesas e envia confirmações por WhatsApp.", newButtonLabel: "Nova reserva", shareButtonLabel: "Link de reserva", kpiTodayLabel: "Reservas de hoje", kpiConfirmedLabel: "Confirmadas hoje", kpiPendingLabel: "Por confirmar", tabAgendaLabel: "Reservas & horários", tabServicesLabel: "Mesas / experiências", tabProfessionalsLabel: "Anfitriões / salas", searchPlaceholder: "Buscar cliente ou reserva...", emptyTitle: "Sem reservas de mesa para esta data.", emptySubtitle: "Regista uma reserva manual ou partilha o link.", emptyCta: "Reservar mesa", entityLabel: "reserva", customerLabel: "cliente" },
    seller: { subtitle: "Prepara o cardápio, M-Pesa/e-Mola e acompanha pedidos do WhatsApp.", setupTitle: "Preparar atendimento do restaurante", ordersTitle: "Pedidos recentes da cozinha", emptyOrdersText: "Os pedidos enviados pelo WhatsApp aparecem aqui." },
    menuBuilder: { title: "Cardápio interativo no WhatsApp", subtitle: "Menus numéricos para pratos, bebidas, delivery e reservas.", provisionButtonLabel: "Gerar cardápio base", newButtonLabel: "Novo menu", emptyText: "Ainda não tens nenhum menu de cardápio ativo.", emptyCta: "Criar cardápio" },
    agent: { title: "Atendente IA do restaurante", subtitle: "Envia o cardápio, anota pedidos e trata reservas de mesa.", instructionsPlaceholder: "Ex.: És o atendente do restaurante em Maputo. Envia o cardápio e confirma entrega ou mesa...", testPlaceholder: "Testa como cliente (ex.: quero ver o cardápio ou reservar mesa)..." },
  },
  clinic: {
    key: "clinic", label: "Clínica & Saúde",
    pathLabels: { "/orders": "Serviços e pagamentos", "/seller": "Receção IA", "/appointments": "Consultas e agenda", "/subscriptions": "Cobranças recorrentes" },
    secondaryPaths: new Set(["/seller"]),
    dashboard: { kpi1Label: "Pacientes registados", kpi2Label: "Mensagens na receção", kpi3Label: "Triagens / lembretes IA", leadsTitle: "Próximas consultas e triagens", leadsSubtitle: "Pacientes que iniciaram contacto ou pediram marcação", emptyLeadsTitle: "Sem pacientes em espera", emptyLeadsSubtitle: "Os pedidos de consulta e triagem aparecem aqui.", emptyLeadsCta: "Ver pacientes" },
    orders: { title: "Serviços e pagamentos", subtitle: "Gere o preçário de consultas/exames e confirma pagamentos dos pacientes.", newItemLabel: "Novo serviço / exame", newOrderLabel: "Novo pagamento", kpiRevenueLabel: "Receita confirmada", kpiCompletedLabel: "Pagamentos concluídos", kpiCompletedUnit: "registos", kpiPendingLabel: "Comprovativos pendentes", kpiCatalogLabel: "Serviços tabelados", tabOrdersLabel: "Pagamentos", tabCatalogLabel: "Tabela de serviços", searchPlaceholder: "Buscar por referência, paciente ou telefone...", emptyOrdersText: "Ainda não há pagamentos registados na clínica.", emptyOrdersFilteredText: "Nenhum registo com estes filtros.", itemNamePlaceholder: "Ex.: Consulta Clínica Geral, Hemograma", itemCategoryPlaceholder: "Ex.: Consultas, Exames, Procedimentos", itemDescPlaceholder: "Informação breve, preparação prévia ou duração..." },
    appointments: { headerTitle: "Consultas e agenda", headerSubtitle: "Define especialidades, horários dos médicos e lembretes 24h e 2h.", newButtonLabel: "Marcar consulta", shareButtonLabel: "Link de marcação", kpiTodayLabel: "Consultas de hoje", kpiConfirmedLabel: "Confirmadas hoje", kpiPendingLabel: "Por confirmar", tabAgendaLabel: "Agenda clínica", tabServicesLabel: "Especialidades & preços", tabProfessionalsLabel: "Médicos / profissionais", searchPlaceholder: "Buscar paciente ou consulta...", emptyTitle: "Sem consultas marcadas para esta data.", emptySubtitle: "Agenda uma nova consulta ou partilha o link.", emptyCta: "Marcar consulta", entityLabel: "consulta", customerLabel: "paciente" },
    seller: { subtitle: "Configura os meios de recebimento da clínica e confirma pagamentos.", setupTitle: "Preparar receção e pagamentos", ordersTitle: "Pagamentos recentes", emptyOrdersText: "Os comprovativos enviados pelos pacientes aparecem aqui." },
    menuBuilder: { title: "Menu de triagem no WhatsApp", subtitle: "Menus numéricos para marcação de consultas, horários e localização.", provisionButtonLabel: "Gerar fluxo de clínica", newButtonLabel: "Novo menu", emptyText: "Ainda não criaste um menu para a receção.", emptyCta: "Criar menu da clínica" },
    agent: { title: "Receção IA", subtitle: "Esclarece horários, marca consultas e encaminha urgências.", instructionsPlaceholder: "Ex.: És a receção da clínica em Maputo. Ajuda a marcar consulta e encaminha urgências...", testPlaceholder: "Testa como paciente (ex.: quero marcar uma consulta amanhã)..." },
  },
  services: {
    key: "services", label: "Serviços",
    pathLabels: { "/orders": "Serviços e pagamentos", "/seller": "Atendimento IA", "/appointments": "Marcações e agenda", "/subscriptions": "Cobranças e subscrições" },
    secondaryPaths: new Set(["/seller"]),
    dashboard: { kpi1Label: "Clientes ativos", kpi2Label: "Pedidos de orçamento", kpi3Label: "Ações do assistente", leadsTitle: "Próximas marcações e pedidos", leadsSubtitle: "Clientes que pediram serviços ou agendamento", emptyLeadsTitle: "Sem marcações pendentes", emptyLeadsSubtitle: "Pedidos de orçamento e horários aparecem aqui.", emptyLeadsCta: "Ver clientes" },
    orders: { title: "Serviços e pagamentos", subtitle: "Gere o catálogo de serviços e confirma pagamentos e sinais.", newItemLabel: "Novo serviço", newOrderLabel: "Nova cobrança", kpiRevenueLabel: "Faturação aprovada", kpiCompletedLabel: "Serviços pagos", kpiCompletedUnit: "serviços", kpiPendingLabel: "Comprovativos pendentes", kpiCatalogLabel: "Serviços ativos", tabOrdersLabel: "Cobranças", tabCatalogLabel: "Lista de serviços", searchPlaceholder: "Buscar por referência, cliente ou telefone...", emptyOrdersText: "Ainda não há cobranças registadas.", emptyOrdersFilteredText: "Nenhuma cobrança com estes filtros.", itemNamePlaceholder: "Ex.: Corte + Barba, Manutenção AC", itemCategoryPlaceholder: "Ex.: Estética, Manutenção, Consultoria", itemDescPlaceholder: "O que inclui o serviço, duração ou condições..." },
    appointments: { headerTitle: "Marcações e agenda", headerSubtitle: "Define serviços e horários da equipa e envia lembretes por WhatsApp.", newButtonLabel: "Nova marcação", shareButtonLabel: "Link de marcação", kpiTodayLabel: "Marcações de hoje", kpiConfirmedLabel: "Confirmadas hoje", kpiPendingLabel: "Por confirmar", tabAgendaLabel: "Agenda & horários", tabServicesLabel: "Serviços & preços", tabProfessionalsLabel: "Equipa / técnicos", searchPlaceholder: "Buscar cliente ou serviço...", emptyTitle: "Sem marcações para esta data.", emptySubtitle: "Cria uma marcação manual ou partilha o link.", emptyCta: "Marcar agora", entityLabel: "marcação", customerLabel: "cliente" },
    seller: { subtitle: "Configura como recebes sinais/pagamentos e acompanha cobranças.", setupTitle: "Preparar pagamentos de serviços", ordersTitle: "Cobranças recentes", emptyOrdersText: "As cobranças e sinais dos clientes aparecem aqui." },
    menuBuilder: { title: "Menu de serviços no WhatsApp", subtitle: "Menus numéricos para serviços, preços e marcações.", provisionButtonLabel: "Gerar fluxo de serviços", newButtonLabel: "Novo menu", emptyText: "Ainda não criaste um menu para os serviços.", emptyCta: "Criar primeiro menu" },
    agent: { title: "Atendimento IA", subtitle: "Apresenta serviços, qualifica orçamentos e marca horários.", instructionsPlaceholder: "Ex.: És o assistente da equipa em Maputo. Explica preços e ajuda a confirmar a marcação...", testPlaceholder: "Testa como cliente (ex.: que serviços têm e qual o preço?)..." },
  },
  general: {
    key: "general", label: "Geral",
    pathLabels: { "/orders": "Catálogo e pedidos", "/seller": "Vendedor", "/appointments": "Marcações e lembretes", "/subscriptions": "Cobranças e subscrições" },
    secondaryPaths: new Set(),
    dashboard: { kpi1Label: "Contactos", kpi2Label: "Mensagens", kpi3Label: "Ações do agente", leadsTitle: "Leads recentes", leadsSubtitle: "Contactos com interesse registado", emptyLeadsTitle: "Sem leads recentes", emptyLeadsSubtitle: "Os leads aparecem quando a equipa ou agente registam interesse.", emptyLeadsCta: "Ver lista de contactos" },
    orders: { title: "Catálogo e pedidos", subtitle: "Adiciona produtos/serviços e confirma pagamentos até à entrega.", newItemLabel: "Novo produto", newOrderLabel: "Novo pedido", kpiRevenueLabel: "Faturamento aprovado", kpiCompletedLabel: "Vendas concluídas", kpiCompletedUnit: "pedidos", kpiPendingLabel: "Comprovativos pendentes", kpiCatalogLabel: "Itens no catálogo", tabOrdersLabel: "Pedidos", tabCatalogLabel: "Catálogo de produtos", searchPlaceholder: "Buscar por pedido, nome ou telefone...", emptyOrdersText: "Ainda não há pedidos.", emptyOrdersFilteredText: "Nenhum pedido com estes filtros.", itemNamePlaceholder: "Ex.: Pacote de Internet 5GB", itemCategoryPlaceholder: "Ex.: Pacotes, Cursos, Serviços", itemDescPlaceholder: "Descrição usada pela IA para apresentar o item..." },
    appointments: { headerTitle: "Marcações e lembretes", headerSubtitle: "Define serviços e horários, partilha o link e envia avisos por WhatsApp.", newButtonLabel: "Nova marcação", shareButtonLabel: "Link de agendamento", kpiTodayLabel: "Marcações de hoje", kpiConfirmedLabel: "Confirmadas hoje", kpiPendingLabel: "Por confirmar", tabAgendaLabel: "Agenda & horários", tabServicesLabel: "Serviços & preços", tabProfessionalsLabel: "Profissionais", searchPlaceholder: "Buscar cliente ou serviço...", emptyTitle: "Nenhum agendamento encontrado para esta data.", emptySubtitle: "Cria uma marcação ou partilha o link.", emptyCta: "Agendar agora", entityLabel: "marcação", customerLabel: "cliente" },
    seller: { subtitle: "Prepara o catálogo, meios de recebimento e acompanha vendas.", setupTitle: "Preparar a primeira venda", ordersTitle: "Pedidos recentes", emptyOrdersText: "Os pedidos criados no WhatsApp aparecem aqui." },
    menuBuilder: { title: "Menu inteligente", subtitle: "Cria fluxos de atendimento automáticos com menus numéricos.", provisionButtonLabel: "Gerar fluxo do nicho", newButtonLabel: "Novo menu", emptyText: "Nenhum menu criado ainda.", emptyCta: "Criar primeiro menu" },
    agent: { title: "Agente IA", subtitle: "Configura o teu assistente inteligente para responder no WhatsApp.", instructionsPlaceholder: "Ex.: És o assistente da empresa. Ajuda a tirar dúvidas e marcar atendimento...", testPlaceholder: "Escreve uma mensagem de teste..." },
  },
};

export function resolveBusinessMode(niche: string | null | undefined): BusinessModeConfig {
  return niche && niche in BUSINESS_MODES ? BUSINESS_MODES[niche as BusinessModeKey] : BUSINESS_MODES.general;
}
export function getModeLabel(niche: string | null | undefined, path: string, fallback: string): string {
  return resolveBusinessMode(niche).pathLabels[path] ?? fallback;
}
export function isSecondaryModePath(niche: string | null | undefined, path: string): boolean {
  if (ALWAYS_VISIBLE_PAYMENT_PATHS.has(path)) return false;
  return resolveBusinessMode(niche).secondaryPaths.has(path);
}
`);

write("src/lib/useBusinessMode.ts", `import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "./api";
import { DEFAULT_NICHE, getStoredNiche, saveBusinessProfile, toCanonicalNiche, type BusinessNiche, type CanonicalBusinessType } from "./niches";
import { resolveBusinessMode, type BusinessModeConfig } from "../config/businessModes";

type ProfileCache = { userId?: string; type: CanonicalBusinessType; timezone: string; fetchedAt: number };
let cachedProfile: ProfileCache | null = null;
let inFlightProfile: Promise<ProfileCache | null> | null = null;
const CACHE_TTL_MS = 60_000;

async function fetchRemoteProfile(accountId?: string): Promise<ProfileCache | null> {
  if (cachedProfile && Date.now() - cachedProfile.fetchedAt < CACHE_TTL_MS && (!accountId || !cachedProfile.userId || cachedProfile.userId === accountId)) {
    return cachedProfile;
  }
  if (inFlightProfile) return inFlightProfile;
  inFlightProfile = (async () => {
    try {
      const response = await apiFetch("/api/company/profile", { ...(accountId ? { accountId } : {}), timeout: 8000 });
      if (response?.success && typeof response.data?.type === "string") {
        const type = toCanonicalNiche(response.data.type);
        const timezone = typeof response.data.timezone === "string" && response.data.timezone.trim() ? response.data.timezone : "Africa/Maputo";
        if (typeof window !== "undefined") window.localStorage.setItem("crm_niche", type);
        cachedProfile = { userId: response.data.userId, type, timezone, fetchedAt: Date.now() };
        return cachedProfile;
      }
      return null;
    } catch { return null; } finally { inFlightProfile = null; }
  })();
  return inFlightProfile;
}

export function invalidateBusinessModeCache() { cachedProfile = null; }

export function useBusinessMode(accountId?: string): {
  modeKey: CanonicalBusinessType; mode: BusinessModeConfig; timezone: string; loading: boolean; setMode: (next: BusinessNiche) => Promise<boolean>;
} {
  const [modeKey, setModeKey] = useState<CanonicalBusinessType>(() => cachedProfile?.type ?? getStoredNiche() ?? DEFAULT_NICHE);
  const [timezone, setTimezone] = useState<string>(() => cachedProfile?.timezone ?? "Africa/Maputo");
  const [loading, setLoading] = useState<boolean>(!cachedProfile);

  useEffect(() => {
    let active = true;
    let editedLocally = false;
    const onNicheEvent = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      const next = typeof detail === "string" ? toCanonicalNiche(detail) : getStoredNiche();
      editedLocally = true;
      cachedProfile = cachedProfile ? { ...cachedProfile, type: next, fetchedAt: Date.now() } : { userId: accountId, type: next, timezone: "Africa/Maputo", fetchedAt: Date.now() };
      if (active) setModeKey(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "crm_niche" || !event.newValue) return;
      editedLocally = true;
      if (active) setModeKey(toCanonicalNiche(event.newValue));
    };
    window.addEventListener("crm_niche_changed", onNicheEvent);
    window.addEventListener("storage", onStorage);
    void fetchRemoteProfile(accountId).then((profile) => {
      if (!active) return;
      if (profile && !editedLocally && (!accountId || !profile.userId || profile.userId === accountId)) {
        setModeKey(profile.type);
        setTimezone(profile.timezone);
      }
      setLoading(false);
    });
    return () => { active = false; window.removeEventListener("crm_niche_changed", onNicheEvent); window.removeEventListener("storage", onStorage); };
  }, [accountId]);

  const setMode = useCallback(async (next: BusinessNiche) => {
    const canonical = toCanonicalNiche(next);
    cachedProfile = { userId: accountId, type: canonical, timezone, fetchedAt: Date.now() };
    setModeKey(canonical);
    return saveBusinessProfile(canonical, undefined, timezone);
  }, [accountId, timezone]);

  return { modeKey, mode: resolveBusinessMode(modeKey), timezone, loading, setMode };
}
`);
console.log("[done] Part 1 finished.");
