export type AiQuickOptionAction =
  | "dynamic_catalog"
  | "dynamic_services"
  | "order_status"
  | "handoff"
  | "main_menu"
  | "product_detail"
  | "ai_prompt";

export interface AiQuickOption {
  key: string;
  label: string;
  response_type: AiQuickOptionAction;
  prompt?: string;
  product_id?: string;
  response?: string;
}

export const AI_NEXT_MENU_PREFIX = "ai_next:";
export const AI_NEXT_MENU_TTL_MS = 15 * 60 * 1000;

const ALLOWED_ACTIONS = new Set<AiQuickOptionAction>([
  "dynamic_catalog",
  "dynamic_services",
  "order_status",
  "handoff",
  "main_menu",
  "product_detail",
  "ai_prompt",
]);

export function isAiQuickMenuId(menuId?: string | null): boolean {
  return typeof menuId === "string" && menuId.startsWith(AI_NEXT_MENU_PREFIX);
}

export function extractAiQuickOptions(rawText: string): {
  cleanText: string;
  options: AiQuickOption[] | null;
} {
  if (!rawText) return { cleanText: "", options: null };
  const match = rawText.match(/\[OPCOES_JSON\]([\s\S]*?)\[\/OPCOES_JSON\]/i);
  if (!match) {
    return {
      cleanText: rawText.replace(/\[\/?OPCOES_JSON\]/gi, "").trim(),
      options: null,
    };
  }

  const cleanText = rawText
    .replace(match[0], "")
    .replace(/\[\/?OPCOES_JSON\]/gi, "")
    .trim();

  try {
    const parsed = JSON.parse(match[1].trim());
    if (!Array.isArray(parsed)) return { cleanText, options: null };

    const valid: AiQuickOption[] = [];
    for (const item of parsed) {
      if (valid.length >= 3) break;
      const label = typeof item?.label === "string" ? item.label.trim().slice(0, 48) : "";
      const actionRaw = typeof item?.action === "string" ? item.action.trim() : "ai_prompt";
      if (!label) continue;
      const action = ALLOWED_ACTIONS.has(actionRaw as AiQuickOptionAction)
        ? (actionRaw as AiQuickOptionAction)
        : "ai_prompt";

      const key = String(valid.length + 1);
      const opt: AiQuickOption = {
        key,
        label,
        response_type: action,
      };
      if (action === "ai_prompt") {
        opt.prompt =
          typeof item?.prompt === "string" && item.prompt.trim()
            ? item.prompt.trim().slice(0, 200)
            : label;
      }
      if (action === "product_detail" && typeof item?.product_id === "string" && item.product_id.trim()) {
        opt.product_id = item.product_id.trim();
      }
      if (action === "product_detail" && !opt.product_id) {
        opt.response_type = "dynamic_catalog";
      }
      valid.push(opt);
    }

    if (valid.length === 0) return { cleanText, options: null };
    return { cleanText, options: ensureMainMenuOption(valid) };
  } catch {
    return { cleanText, options: null };
  }
}

function ensureMainMenuOption(options: AiQuickOption[]): AiQuickOption[] {
  const withoutZero = options.filter((o) => o.key !== "0").slice(0, 3);
  return [
    ...withoutZero.map((o, idx) => ({ ...o, key: String(idx + 1) })),
    {
      key: "0",
      label: "Menu principal",
      response_type: "main_menu",
    },
  ];
}

export function buildDefaultQuickOptions(params: {
  hasProducts: boolean;
  specialization?: string | null;
  featuredProduct?: { id: string; name: string } | null;
}): AiQuickOption[] {
  const { hasProducts, specialization, featuredProduct } = params;
  const spec = (specialization || "multifuncional").toLowerCase();
  const options: AiQuickOption[] = [];

  if (featuredProduct?.id && featuredProduct?.name) {
    options.push({
      key: "1",
      label: `Ver ${featuredProduct.name}`.slice(0, 44),
      response_type: "product_detail",
      product_id: featuredProduct.id,
    });
  } else if (hasProducts && spec !== "agendamentos") {
    options.push({
      key: "1",
      label: "Ver catálogo de produtos",
      response_type: "dynamic_catalog",
    });
  }

  if (spec === "agendamentos" || (spec === "multifuncional" && !hasProducts)) {
    options.push({
      key: String(options.length + 1),
      label: "Marcar consulta / serviço",
      response_type: "dynamic_services",
    });
  }

  if (options.length < 3 && (spec === "vendas" || spec === "pagamentos" || spec === "multifuncional")) {
    options.push({
      key: String(options.length + 1),
      label: "Ver estado do pedido",
      response_type: "order_status",
    });
  }

  if (options.length < 3) {
    options.push({
      key: String(options.length + 1),
      label: "Falar com a equipa",
      response_type: "handoff",
    });
  }

  return ensureMainMenuOption(options);
}

export function alreadyHasNumberedOptions(text: string): boolean {
  const lower = text.toLowerCase();
  if (/responde com\s*\*?1\*?\s+para\s+(?:encomendar|escolher|confirmar)/.test(lower)) {
    return true;
  }
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const tail = lines.slice(-6);
  const numberedCount = tail.filter((l) => /^[0-9]+[.)]\s+\S/.test(l)).length;
  return numberedCount >= 2;
}

export function formatQuickOptionsFooter(options: AiQuickOption[]): string {
  const lines = options.map((opt) => `${opt.key}. ${opt.label}`);
  return `*Próximo passo:*\n${lines.join("\n")}`;
}
