export type BillingTier = "free" | "essential" | "growth" | "team" | "enterprise";

export type PlanFeature =
  | "google_calendar"
  | "schedule_posts"
  | "groups"
  | "billing_subscriptions"
  | "team_inbox"
  | "multi_whatsapp"
  | "pos"
  | "pages";

export type FeatureMap = Record<PlanFeature, boolean>;
export type FeatureOverrides = Partial<FeatureMap>;

export interface PlanDefinition {
  id: BillingTier;
  name: string;
  tagline: string;
  monthlyPriceMt: number | null; // null = custom pricing
  priceNote?: string;
  highlighted?: boolean;
  legacyPlan: "individual" | "team" | "enterprise";
  maxWhatsappSessions: number;
  maxAgents: number;
  maxCatalogItems: number | null; // null = unlimited
  monthlyAiLimit: number | null; // null = custom / unlimited
  menuAccess: string;
  aiSummary: string;
  features: FeatureMap;
  highlights: string[];
}

export interface PlanAddOn {
  id: string;
  name: string;
  priceMt: number;
  billingLabel: string;
  description: string;
}

export interface OrgPlanInput {
  plan?: string | null;
  billing_tier?: string | null;
  max_agents?: number | null;
  max_whatsapp_sessions?: number | null;
  monthly_ai_limit?: number | null;
  feature_overrides?: Record<string, unknown> | null;
}

export interface ResolvedPlanLimits {
  tier: BillingTier;
  planName: string;
  maxWhatsappSessions: number;
  maxAgents: number;
  maxCatalogItems: number | null;
  monthlyAiLimit: number | null;
  features: FeatureMap;
}

export const ANNUAL_DISCOUNT_RATE = 0.18;

export const BILLING_TIER_ORDER: BillingTier[] = [
  "free",
  "essential",
  "growth",
  "team",
  "enterprise",
];

export const PLAN_FEATURES: PlanFeature[] = [
  "google_calendar",
  "schedule_posts",
  "groups",
  "billing_subscriptions",
  "team_inbox",
  "multi_whatsapp",
  "pos",
  "pages",
];

export const FEATURE_LABELS: Record<PlanFeature, string> = {
  google_calendar: "Google Calendar",
  schedule_posts: "Agendamento de publicações",
  groups: "Gestão e crescimento de grupos",
  billing_subscriptions: "Cobranças e subscrições",
  team_inbox: "Equipa (round-robin e notas internas)",
  multi_whatsapp: "Múltiplas sessões WhatsApp",
  pos: "PDV / Balcão & Stock Inteligente",
  pages: "AgentX Pages (Loja e Páginas de Venda)",
};

export const TIER_CONTACT_LIMITS: Record<BillingTier, { maxContacts: number; maxMessagesPerDay: number; automationLevel: string }> = {
  free: { maxContacts: 100, maxMessagesPerDay: 50, automationLevel: "basic" },
  essential: { maxContacts: 500, maxMessagesPerDay: 300, automationLevel: "standard" },
  growth: { maxContacts: 2000, maxMessagesPerDay: 1000, automationLevel: "advanced" },
  team: { maxContacts: 10000, maxMessagesPerDay: 5000, automationLevel: "advanced" },
  enterprise: { maxContacts: 999999, maxMessagesPerDay: 999999, automationLevel: "advanced" },
};

export function getTierContactLimits(tier: BillingTier | string | null | undefined) {
  const key = String(tier || "free").trim().toLowerCase() as BillingTier;
  return TIER_CONTACT_LIMITS[key] ?? TIER_CONTACT_LIMITS.free;
}

export const PLAN_DEFINITIONS: Record<BillingTier, PlanDefinition> = {
  free: {
    id: "free",
    name: "Gratuito",
    tagline: "Para começares a organizar o teu WhatsApp.",
    monthlyPriceMt: 0,
    legacyPlan: "individual",
    maxWhatsappSessions: 1,
    maxAgents: 1,
    maxCatalogItems: 10,
    monthlyAiLimit: 100,
    menuAccess: "Menu 1–4",
    aiSummary: "100 respostas IA/mês",
    features: {
      google_calendar: false,
      schedule_posts: false,
      groups: false,
      billing_subscriptions: false,
      team_inbox: false,
      multi_whatsapp: false,
      pos: false,
      pages: false,
    },
    highlights: [
      "1 sessão WhatsApp",
      "1 lugar (proprietário)",
      "Menu rápido 1–4",
      "Catálogo até 10 itens",
      "100 respostas IA/mês",
    ],
  },
  essential: {
    id: "essential",
    name: "Essencial",
    tagline: "Ideal para negócios individuais que já vendem todos os dias.",
    monthlyPriceMt: 790,
    priceNote: "valor de referência",
    legacyPlan: "individual",
    maxWhatsappSessions: 1,
    maxAgents: 1,
    maxCatalogItems: null,
    monthlyAiLimit: 1000,
    menuAccess: "Menu completo + marcações guiadas",
    aiSummary: "1 000 respostas IA/mês (IA híbrida)",
    features: {
      google_calendar: true,
      schedule_posts: false,
      groups: false,
      billing_subscriptions: false,
      team_inbox: false,
      multi_whatsapp: false,
      pos: false,
      pages: false,
    },
    highlights: [
      "1 sessão WhatsApp",
      "1 lugar (proprietário)",
      "Catálogo e pedidos ilimitados",
      "Marcações guiadas no WhatsApp",
      "Google Calendar ligado",
      "1 000 respostas IA/mês (híbrida)",
    ],
  },
  growth: {
    id: "growth",
    name: "Crescimento",
    tagline: "Para escalar vendas, grupos e cobranças recorrentes.",
    monthlyPriceMt: 1490,
    priceNote: "valor de referência",
    highlighted: true,
    legacyPlan: "individual",
    maxWhatsappSessions: 1,
    maxAgents: 1,
    maxCatalogItems: null,
    monthlyAiLimit: 3000,
    menuAccess: "Tudo no Essencial",
    aiSummary: "3 000 respostas IA/mês (soft cap)",
    features: {
      google_calendar: true,
      schedule_posts: true,
      groups: true,
      billing_subscriptions: true,
      team_inbox: false,
      multi_whatsapp: false,
      pos: false,
      pages: false,
    },
    highlights: [
      "Tudo o que está no Essencial",
      "Agendamento de publicações",
      "Gestão e crescimento de grupos",
      "Cobranças e subscrições",
      "3 000 respostas IA/mês",
    ],
  },
  team: {
    id: "team",
    name: "Pacote Coletivo",
    tagline: "Atendimento em equipa com distribuição automática.",
    monthlyPriceMt: 2990,
    priceNote: "valor de referência",
    legacyPlan: "team",
    maxWhatsappSessions: 1,
    maxAgents: 4,
    maxCatalogItems: null,
    monthlyAiLimit: 6000,
    menuAccess: "Tudo no Crescimento + caixa de equipa",
    aiSummary: "6 000 respostas IA/mês",
    features: {
      google_calendar: true,
      schedule_posts: true,
      groups: true,
      billing_subscriptions: true,
      team_inbox: true,
      multi_whatsapp: false,
      pos: false,
      pages: false,
    },
    highlights: [
      "Tudo o que está no Crescimento",
      "4 lugares (3 agentes + 1 supervisor)",
      "Distribuição round-robin",
      "Notas internas e funções da equipa",
      "Multi-WhatsApp disponível como add-on",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    tagline: "Operação multi-número à medida da tua empresa.",
    monthlyPriceMt: null,
    priceNote: "sob consulta",
    legacyPlan: "enterprise",
    maxWhatsappSessions: 2,
    maxAgents: 10,
    maxCatalogItems: null,
    monthlyAiLimit: null,
    menuAccess: "Acesso total",
    aiSummary: "Limite IA personalizado",
    features: {
      google_calendar: true,
      schedule_posts: true,
      groups: true,
      billing_subscriptions: true,
      team_inbox: true,
      multi_whatsapp: true,
      pos: true,
      pages: true,
    },
    highlights: [
      "10+ lugares de equipa",
      "Múltiplas sessões WhatsApp (2+)",
      "Todas as funcionalidades ativas",
      "Limite de IA à medida",
      "Apoio prioritário de implementação",
    ],
  },
};

export const PLAN_CATALOG: PlanDefinition[] = BILLING_TIER_ORDER.map(
  (tier) => PLAN_DEFINITIONS[tier],
);

export const PLAN_ADD_ONS: PlanAddOn[] = [
  {
    id: "pos_module",
    name: "PDV / Balcão & Stock Inteligente",
    priceMt: 390,
    billingLabel: "/mês (add-on)",
    description: "Vendas presenciais no balcão (Dinheiro, M-Pesa, e-Mola, Cartão e Transferência) com baixa automática de stock e alertas de rutura.",
  },
  {
    id: "agentx_pages",
    name: "AgentX Pages (Loja Online & Landing Pages)",
    priceMt: 390,
    billingLabel: "/mês (add-on)",
    description: "Cria a tua loja mobile-first e páginas de venda por produto com pedido direto no WhatsApp.",
  },
  {
    id: "extra_whatsapp",
    name: "Sessão WhatsApp extra",
    priceMt: 590,
    billingLabel: "/mês (em breve)",
    description: "Em breve: liga vários números simultâneos na mesma organização (atualmente 1 WhatsApp ativo por conta).",
  },
  {
    id: "extra_seat",
    name: "Lugar de agente adicional",
    priceMt: 390,
    billingLabel: "/mês (ref)",
    description: "Adiciona mais um agente ou supervisor ao teu espaço de trabalho.",
  },
  {
    id: "extra_ai_pack",
    name: "Pacote +2 000 respostas IA",
    priceMt: 450,
    billingLabel: "/mês (ref)",
    description: "Expande a tua quota mensal quando o atendimento dispara.",
  },
];

export function isBillingTier(value: unknown): value is BillingTier {
  return (
    typeof value === "string" &&
    (BILLING_TIER_ORDER as string[]).includes(value)
  );
}

export function normalizeBillingTier(
  rawTier?: string | null,
  legacyPlan?: string | null,
): BillingTier {
  if (isBillingTier(rawTier)) return rawTier;
  if (legacyPlan === "enterprise") return "enterprise";
  if (legacyPlan === "team") return "team";
  return "free";
}

function sanitizeOverrides(raw: unknown): FeatureOverrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  const result: FeatureOverrides = {};
  for (const key of PLAN_FEATURES) {
    if (typeof record[key] === "boolean") {
      result[key] = record[key];
    }
  }
  return result;
}

export function resolvePlanLimits(org?: OrgPlanInput | null): ResolvedPlanLimits {
  const tier = normalizeBillingTier(org?.billing_tier, org?.plan);
  const def = PLAN_DEFINITIONS[tier];
  const overrides = sanitizeOverrides(org?.feature_overrides);

  const features: FeatureMap = {
    ...def.features,
    ...overrides,
  };

  const maxWhatsappSessions =
    typeof org?.max_whatsapp_sessions === "number" && Number.isFinite(org.max_whatsapp_sessions) && org.max_whatsapp_sessions >= 1
      ? Math.floor(org.max_whatsapp_sessions)
      : def.maxWhatsappSessions;

  const maxAgents =
    typeof org?.max_agents === "number" && Number.isFinite(org.max_agents) && org.max_agents >= 1
      ? Math.floor(org.max_agents)
      : def.maxAgents;

  let monthlyAiLimit: number | null;
  if (org && "monthly_ai_limit" in org && org.monthly_ai_limit === null) {
    monthlyAiLimit = tier === "enterprise" ? null : def.monthlyAiLimit;
  } else if (typeof org?.monthly_ai_limit === "number" && Number.isFinite(org.monthly_ai_limit) && org.monthly_ai_limit >= 0) {
    monthlyAiLimit = Math.floor(org.monthly_ai_limit);
  } else {
    monthlyAiLimit = def.monthlyAiLimit;
  }

  return {
    tier,
    planName: def.name,
    maxWhatsappSessions,
    maxAgents,
    maxCatalogItems: def.maxCatalogItems,
    monthlyAiLimit,
    features,
  };
}

export function hasFeature(org: OrgPlanInput | null | undefined, feature: PlanFeature): boolean {
  return resolvePlanLimits(org).features[feature] === true;
}

export function getRequiredTierForFeature(feature: PlanFeature): BillingTier {
  for (const tier of BILLING_TIER_ORDER) {
    if (PLAN_DEFINITIONS[tier].features[feature]) {
      return tier;
    }
  }
  return "enterprise";
}

export function getAnnualMonthlyPrice(monthlyPriceMt: number | null): number | null {
  if (monthlyPriceMt === null) return null;
  return Math.round(monthlyPriceMt * (1 - ANNUAL_DISCOUNT_RATE));
}
