import { supabaseAdmin } from "../supabaseAdmin.ts";
import { sellerMethods, sellerMethodKeys, type SellerMethod } from "../../shared/seller.ts";
import { sellerSettings } from "./sellerWorkspace.ts";
import { formatProductMetadataLine } from "../../shared/nicheMetadata.ts";
import { isExplicitPurchase, parseQuantityToken, requestedCatalogQuantity } from "./agentFallback.ts";

export type GuidedStep = "choose_product" | "choose_quantity" | "confirm_summary" | "choose_payment";

export interface GuidedCatalogState {
  user_id: string;
  contact_id: string;
  step: GuidedStep;
  product_ids: string[];
  selected_product_id?: string | null;
  quantity?: number | null;
  payment_methods?: SellerMethod[];
  expires_at: string;
}

const memoryFallback = new Map<string, GuidedCatalogState>();
const TTL_MS = 30 * 60 * 1000;
const formatMoney = (value: number) => new Intl.NumberFormat("pt-MZ", { maximumFractionDigits: 2 }).format(value);

const METHOD_SHORT_LABELS: Record<SellerMethod, string> = {
  mpesa: sellerMethods.mpesa,
  emola: sellerMethods.emola,
  bank_transfer: "Banco",
};

function stateKey(userId: string, contactId: string) {
  return `${userId}:${contactId}`;
}

export async function loadGuidedCatalogState(userId: string, contactId?: string): Promise<GuidedCatalogState | null> {
  if (!contactId) return null;
  const key = stateKey(userId, contactId);
  try {
    const { data, error } = await supabaseAdmin
      .from("agentx_guided_catalog_states")
      .select("*")
      .eq("user_id", userId)
      .eq("contact_id", contactId)
      .maybeSingle();
    if (!error && data) {
      if (new Date(data.expires_at).getTime() > Date.now()) {
        return data as GuidedCatalogState;
      }
      await clearGuidedCatalogState(userId, contactId);
      return null;
    }
  } catch {
    // Fallback to in-memory
  }
  const cached = memoryFallback.get(key);
  if (cached && new Date(cached.expires_at).getTime() > Date.now()) {
    return cached;
  }
  memoryFallback.delete(key);
  return null;
}

async function saveGuidedCatalogState(state: Omit<GuidedCatalogState, "expires_at">) {
  const payload: GuidedCatalogState = {
    ...state,
    expires_at: new Date(Date.now() + TTL_MS).toISOString(),
  };
  memoryFallback.set(stateKey(state.user_id, state.contact_id), payload);
  try {
    await supabaseAdmin
      .from("agentx_guided_catalog_states")
      .upsert({ ...payload, updated_at: new Date().toISOString() }, { onConflict: "user_id,contact_id" });
  } catch {
    // Non-fatal fallback
  }
}

export async function saveGuidedCatalogList(userId: string, contactId: string | undefined, productIds: string[]) {
  if (!contactId || productIds.length === 0) return;
  await saveGuidedCatalogState({
    user_id: userId,
    contact_id: contactId,
    step: "choose_product",
    product_ids: productIds,
    selected_product_id: null,
    quantity: null,
    payment_methods: [],
  });
}

export async function clearGuidedCatalogState(userId: string, contactId?: string) {
  if (!contactId) return;
  memoryFallback.delete(stateKey(userId, contactId));
  try {
    await supabaseAdmin
      .from("agentx_guided_catalog_states")
      .delete()
      .eq("user_id", userId)
      .eq("contact_id", contactId);
  } catch {
    // Non-fatal
  }
}

export async function hasActiveGuidedCatalogState(userId: string, contactId?: string): Promise<boolean> {
  if (!contactId) return false;
  return Boolean(await loadGuidedCatalogState(userId, contactId));
}

function mentionsCatalogProduct(normalized: string, liveProducts: any[] | null): boolean {
  if (!liveProducts?.length) return false;
  const queryTokens = new Set(
    normalized
      .split(/[^\p{L}\p{N}]+/u)
      .map((t) => t.replace(/s$/, ""))
      .filter((t) => t.length >= 3)
  );
  if (!queryTokens.size) return false;
  return liveProducts.some((p) => {
    const nameTokens = String(p?.name || "")
      .normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .map((t) => t.replace(/s$/, ""))
      .filter((t) => t.length >= 3);
    return nameTokens.some((t) => queryTokens.has(t));
  });
}

function isFreeFormEscape(text: string, liveProducts: any[] | null): boolean {
  const trimmed = text.trim();
  if (trimmed.endsWith("?")) return true;
  const normalized = trimmed.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (/^(?:catalogo|produtos|meu pedido|meus pedidos|quero pagar|cancelar pedido)$/.test(normalized)) {
    return true;
  }
  if (/^(?:ola|oi|bom dia|boa tarde|boa noite|obrigad[oa]|valeu|tchau|ate logo|ate ja)(?:\s|[!.,])*$/.test(normalized)) {
    return true;
  }
  if (isExplicitPurchase(trimmed) || requestedCatalogQuantity(trimmed) !== null) {
    return true;
  }
  // Any text expressing a question/intent or mentioning a real product exits cleanly
  if (/\b(?:quero|queria|tem|tens|foto|imagem|preco|valor|stock|estoque|fala|sobre|mostra|ver)\b/.test(normalized)) {
    return true;
  }
  if (mentionsCatalogProduct(normalized, liveProducts)) {
    return true;
  }
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length > 3 && !/^[1-9]\d*$/.test(trimmed)) {
    return true;
  }
  return false;
}

export async function processGuidedCatalogStep(params: {
  userId: string;
  contactId?: string;
  text: string;
  liveProducts: any[] | null;
  executeOrder: (productId: string, quantity: number, paymentMethod: SellerMethod) => Promise<string>;
  sendWithImage?: (imageUrl: string, caption: string) => Promise<boolean>;
}): Promise<string | null> {
  const { userId, contactId, text, liveProducts, executeOrder, sendWithImage } = params;
  if (!contactId) return null;

  const state = await loadGuidedCatalogState(userId, contactId);
  if (!state) return null;

  const trimmed = text.trim();
  const normalized = trimmed.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

  // Exit guided flow anytime on 0 or cancelar
  if (normalized === "0" || normalized === "cancelar") {
    await clearGuidedCatalogState(userId, contactId);
    return "Pedido cancelado. Quando quiseres ver os produtos novamente, escreve «catálogo».";
  }

  // Allow free-form commands/purchases/product mentions to break out cleanly
  if (isFreeFormEscape(trimmed, liveProducts)) {
    await clearGuidedCatalogState(userId, contactId);
    return null;
  }

  const products = liveProducts ?? [];

  if (state.step === "choose_product") {
    const match = /^(?:quero |ver |opcao |numero |n\.? ?|#)?([1-9]\d*)$/i.exec(normalized);
    if (!match) {
      await clearGuidedCatalogState(userId, contactId);
      return null;
    }
    const idx = Number(match[1]) - 1;
    if (idx < 0 || idx >= state.product_ids.length) {
      return state.product_ids.length === 1
        ? "Responde 1 para escolher ou 0 para cancelar."
        : `Escolhe um número da lista (1 a ${state.product_ids.length}) ou envia 0 para cancelar.`;
    }
    const productId = state.product_ids[idx];
    const product = products.find((p) => p.id === productId);
    if (!product) {
      await clearGuidedCatalogState(userId, contactId);
      return "Este produto já não está disponível. Escreve «catálogo» para ver a lista atualizada.";
    }
    if (Number(product.stock ?? 0) <= 0) {
      return `O produto *${product.name}* está sem stock. Escolhe outro número da lista ou envia 0 para cancelar.`;
    }
    await saveGuidedCatalogState({
      ...state,
      step: "choose_quantity",
      selected_product_id: product.id,
      quantity: null,
    });
    const metaLine = formatProductMetadataLine(product.metadata);
    const details = [
      `*${product.name}*`,
      `💰 ${formatMoney(Number(product.price))} ${product.currency || "MT"} · ${product.stock} em stock`,
      metaLine || "",
      product.description ? `_${String(product.description).trim().slice(0, 180)}_` : "",
      "",
      "Quantas unidades?",
    ].filter((line, idx, arr) => line !== "" || (idx > 0 && arr[idx - 1] !== "")).join("\n");
    if (product.image_url && sendWithImage) {
      const sentWithImg = await sendWithImage(product.image_url, details);
      if (sentWithImg) return "__SENT_WITH_IMAGE__";
    }
    return details;
  }

  if (state.step === "choose_quantity") {
    const product = products.find((p) => p.id === state.selected_product_id);
    if (!product) {
      await clearGuidedCatalogState(userId, contactId);
      return "Este produto já não está disponível. Escreve «catálogo» para ver a lista atualizada.";
    }
    const qty = parseQuantityToken(trimmed);
    if (!qty || qty < 1 || qty > 999) {
      return "Quantas unidades? Responde com um número (ex: 2 ou uma) ou envia 0 para cancelar.";
    }
    const stock = Number(product.stock ?? 0);
    if (qty > stock) {
      return `Só temos *${stock}* unidade(s) em stock de *${product.name}*.\nQuantas unidades queres? (ou envia 0 para cancelar)`;
    }
    const total = qty * Number(product.price);
    const currency = product.currency || "MT";
    await saveGuidedCatalogState({
      ...state,
      step: "confirm_summary",
      quantity: qty,
    });
    return `${qty} × ${product.name} = ${formatMoney(total)} ${currency}\n1. Confirmar  2. Alterar  0. Cancelar`;
  }

  if (state.step === "confirm_summary") {
    if (trimmed === "2" || normalized === "alterar") {
      await saveGuidedCatalogState({
        ...state,
        step: "choose_quantity",
        quantity: null,
      });
      return "Quantas unidades?";
    }
    if (trimmed === "1" || normalized === "confirmar") {
      const settings = await sellerSettings(userId).catch(() => null);
      const configured = sellerMethodKeys.filter((m) => Boolean(settings?.payment_destinations?.[m]?.recipient));
      if (configured.length === 0) {
        await clearGuidedCatalogState(userId, contactId);
        return "A loja ainda não configurou os meios de pagamento. Escreve «falar com a equipa» para concluir.";
      }
      await saveGuidedCatalogState({
        ...state,
        step: "choose_payment",
        payment_methods: configured,
      });
      const optionsLine = configured.map((m, i) => `${i + 1}. ${METHOD_SHORT_LABELS[m]}`).join("  ");
      return `Como queres pagar?\n${optionsLine}`;
    }
    return "Responde com:\n1. Confirmar  2. Alterar  0. Cancelar";
  }

  if (state.step === "choose_payment") {
    const methods = state.payment_methods ?? [];
    const idx = /^[1-9]\d*$/.test(trimmed) ? Number(trimmed) - 1 : -1;
    if (idx < 0 || idx >= methods.length) {
      const optionsLine = methods.map((m, i) => `${i + 1}. ${METHOD_SHORT_LABELS[m]}`).join("  ");
      return `Escolhe o meio de pagamento:\n${optionsLine}\n(ou envia 0 para cancelar)`;
    }
    const chosenMethod = methods[idx];
    const productId = state.selected_product_id;
    const qty = state.quantity;
    if (!productId || !qty) {
      await clearGuidedCatalogState(userId, contactId);
      return "Não foi possível recuperar os dados do pedido. Escreve «catálogo» para recomeçar.";
    }
    try {
      const reply = await executeOrder(productId, qty, chosenMethod);
      await clearGuidedCatalogState(userId, contactId);
      return reply;
    } catch (error) {
      console.warn("[GuidedCatalog] Order execution failed; keeping state for retry:", error instanceof Error ? error.message : error);
      return "Não foi possível concluir o pedido agora. Tenta escolher o método de pagamento novamente ou envia 0 para cancelar.";
    }
  }

  return null;
}
