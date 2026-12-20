export type CanonicalBusinessType = "general" | "clinic" | "retail" | "restaurant" | "services";

export type SmartMenuResponseType =
  | "text"
  | "audio"
  | "image"
  | "document"
  | "dynamic_catalog"
  | "dynamic_services"
  | "order_status"
  | "handoff";

export interface SmartMenuOptionTemplate {
  key: string;
  label: string;
  response_type: SmartMenuResponseType;
  response: string;
  media_url?: string;
}

export interface SmartMenuTemplate {
  niche: CanonicalBusinessType;
  name: string;
  message: string;
  footer: string;
  keywords: string;
  options: SmartMenuOptionTemplate[];
}

export const DEFAULT_STARTER_KEYWORDS = "oi, ola, menu, inicio";

export const DYNAMIC_MENU_RESPONSE_TYPES: ReadonlySet<SmartMenuResponseType> = new Set([
  "dynamic_catalog",
  "dynamic_services",
  "order_status",
  "handoff",
]);

export function isDynamicMenuResponseType(value?: string | null): boolean {
  if (!value) return false;
  return DYNAMIC_MENU_RESPONSE_TYPES.has(value as SmartMenuResponseType);
}

function normalizeNicheKey(raw?: string | null): CanonicalBusinessType {
  if (!raw) return "general";
  const lower = String(raw).trim().toLowerCase();
  if (lower === "clinic" || lower === "clinica" || lower === "saude" || lower === "consultorio") return "clinic";
  if (lower === "retail" || lower === "vendas" || lower === "comercio" || lower === "loja" || lower === "ecommerce") return "retail";
  if (lower === "restaurant" || lower === "restaurante" || lower === "bar" || lower === "lanchonete" || lower === "alimentacao") return "restaurant";
  if (lower === "services" || lower === "servicos" || lower === "estetica" || lower === "salao") return "services";
  return "general";
}

export const STARTER_MENU_TEMPLATES: Record<CanonicalBusinessType, SmartMenuTemplate> = {
  retail: {
    niche: "retail",
    name: "Menu Inicial — Loja",
    message: "Olá! Como posso ajudar-te hoje?",
    footer: "Responde com o número da opção desejada.",
    keywords: DEFAULT_STARTER_KEYWORDS,
    options: [
      { key: "1", label: "Ver catálogo e preços", response_type: "dynamic_catalog", response: "" },
      { key: "2", label: "Estado do pedido e pagamento", response_type: "order_status", response: "" },
      { key: "3", label: "Falar com a equipa", response_type: "handoff", response: "" },
    ],
  },
  restaurant: {
    niche: "restaurant",
    name: "Menu Inicial — Restaurante",
    message: "Olá! Bem-vindo. O que queres fazer hoje?",
    footer: "Responde com o número da opção desejada.",
    keywords: DEFAULT_STARTER_KEYWORDS,
    options: [
      { key: "1", label: "Ver menu e preços", response_type: "dynamic_catalog", response: "" },
      { key: "2", label: "Estado do pedido e pagamento", response_type: "order_status", response: "" },
      { key: "3", label: "Falar com a equipa", response_type: "handoff", response: "" },
    ],
  },
  clinic: {
    niche: "clinic",
    name: "Menu Inicial — Clínica",
    message: "Olá! Como posso ajudar-te hoje?",
    footer: "Responde com o número da opção desejada.",
    keywords: DEFAULT_STARTER_KEYWORDS,
    options: [
      { key: "1", label: "Marcar consulta", response_type: "dynamic_services", response: "" },
      { key: "2", label: "Falar com a receção", response_type: "handoff", response: "" },
    ],
  },
  services: {
    niche: "services",
    name: "Menu Inicial — Serviços",
    message: "Olá! Como posso ajudar-te hoje?",
    footer: "Responde com o número da opção desejada.",
    keywords: DEFAULT_STARTER_KEYWORDS,
    options: [
      { key: "1", label: "Ver serviços e marcar horário", response_type: "dynamic_services", response: "" },
      { key: "2", label: "Ver produtos disponíveis", response_type: "dynamic_catalog", response: "" },
      { key: "3", label: "Estado do pedido e pagamento", response_type: "order_status", response: "" },
      { key: "4", label: "Falar com a equipa", response_type: "handoff", response: "" },
    ],
  },
  general: {
    niche: "general",
    name: "Menu Inicial — Geral",
    message: "Olá! Como posso ajudar-te hoje?",
    footer: "Responde com o número da opção desejada.",
    keywords: DEFAULT_STARTER_KEYWORDS,
    options: [
      { key: "1", label: "Ver catálogo e preços", response_type: "dynamic_catalog", response: "" },
      { key: "2", label: "Estado do pedido e pagamento", response_type: "order_status", response: "" },
      { key: "3", label: "Marcar agendamento", response_type: "dynamic_services", response: "" },
      { key: "4", label: "Falar com a equipa", response_type: "handoff", response: "" },
    ],
  },
};

export function getStarterMenuTemplate(rawType?: string | null): SmartMenuTemplate {
  const canonical = normalizeNicheKey(rawType);
  return STARTER_MENU_TEMPLATES[canonical] || STARTER_MENU_TEMPLATES.general;
}
