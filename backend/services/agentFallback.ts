import type { SellerMethod } from "../../shared/seller.ts";
import { discoverCatalog } from "./catalogDiscovery.ts";
import { formatProductMetadataLine } from "../../shared/nicheMetadata.ts";

type CatalogItem = {
  id?: string | null;
  name?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | string | null;
  currency?: string | null;
  stock?: number | string | null;
  image_url?: string | null;
  metadata?: Record<string, unknown> | null;
};

const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (value: string) => fold(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const productQuestion = /\b(?:precos?|valores?|cust[ao]|custam|quanto (?:e|fica|sai)|stock|estoque|disponiveis?|disponivel|disponibilidade|catalogo|produtos?|artigos?|detalhes|descricao|vantagens?|beneficios?|utilidade|serve para)\b/;
const catalogQuestion = /\b(?:catalogo|(?:quais|que) (?:sao )?(?:os )?(?:produtos|artigos)|o ?que (?:(?:voces|voce|a loja) )?(?:tem|tens|vendem|vende|ha)|(?:ver|mostra|mostre|lista|listar) (?:os )?(?:produtos|artigos))\b/;
const paymentQuestion = /\b(?:pagar|pagamento|pagamentos|mpesa|m pesa|emola|e mola|transferencia bancaria|conta bancaria|nib|iban)\b/;
const afterPayment = /\b(?:ja paguei|paguei|transferi|comprovativos?|recibos?|reembolsos?|devolucoes?)\b/;
const purchase = /\b(?:(?:quero|queria|gostaria de|pretendo|vou) (?:comprar|encomendar|levar)|(?:confirmo|pode registar|pode registrar) (?:a compra|o pedido)|fico com)\b/;
const uncertainPurchase = /\b(?:nao|se|talvez|so queria saber|como|quanto|qual|quais|tem|tens|aceitam|aceita|voces|posso|podem|precos?|valores?)\b/;
const exploratoryPurchase = /\b(?:comprar|encomendar|levar)(?:$| (?:algo|alguma coisa|uma coisa|qualquer coisa|um presente|uma lembranca|um produto|algum produto|para)\b)/;
const humanRequest = /(?:(?:^|\b(?:quero|queria|gostaria de|preciso de|posso|podemos|por favor) )(?:falar|conversar) com|\b(?:transfere|transfiram|encaminha|encaminhe|passa|passe)(?: me)? (?:para|a)) (?:um |uma |a |o )?(?:equipa|equipe|pessoa|atendente|humano|responsavel|administrador|gerente|atendimento humano)\b/;
const stopWords = new Set(["com", "dos", "das", "para", "por", "que", "uma", "uns", "tem", "tens", "mais"]);

export function requestsHumanHandoff(message: string) {
  const text = words(message);
  return !/\b(?:nao|sem) (?:quero |preciso |gostaria de |vou |me )?(?:falar|conversar|passar|atendimento|encaminha|encaminhe|passa|passe)\b/.test(text) &&
    (humanRequest.test(text) || /^(?:quero |preciso de )?(?:um )?(?:atendimento humano|atendente humano)(?: por favor)?$/.test(text));
}

const WRITTEN_NUMBERS: Record<string, number> = {
  um: 1, uma: 1,
  dois: 2, duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
};

const QTY_TOKEN = "(?:[1-9]\\d{0,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)";
const TIME_UNITS = /^(?:minutos?|horas?|segundos?|dias?|semanas?|mes(?:es)?|anos?)$/;
const BOOKING_TERMS = /^(?:marcacao|marcacoes|marcar|agendar|agendamento|agendamentos|consulta|consultas|reserva|reservas|visita|visitas|sessao|sessoes)$/;

export function parseQuantityToken(token: string): number | null {
  const clean = fold(token).trim();
  if (/^[1-9]\d{0,2}$/.test(clean)) return Number(clean);
  return WRITTEN_NUMBERS[clean] ?? null;
}

const connectorWords = new Set(["de", "da", "do", "das", "dos", "a", "o", "as", "os", "unidades", "unidade"]);
function normalizeProductTokens(value: string): string[] {
  return words(value)
    .split(" ")
    .filter((t) => t && !connectorWords.has(t))
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));
}

function extractQuantityAndProduct(message: string): { quantity: number; productText: string } | null {
  if (!message || message.includes("?")) return null;
  const text = words(message);
  if (!text || uncertainPurchase.test(text) || afterPayment.test(text)) return null;

  const pattern = new RegExp(
    `^(?:eu )?(?:(?:quero|queria|gostaria de|pretendo|vou) (?:(?:comprar|encomendar|levar) )?|(?:peco|manda|envia|fico com|vou levar) )(${QTY_TOKEN}) (?:unidades? (?:de )?)?(.+?)(?: (?:por|via) (?:mpesa|m pesa|emola|e mola|transferencia bancaria|banco))?$`
  );
  const match = pattern.exec(text);
  if (!match) return null;

  const quantity = parseQuantityToken(match[1]);
  const productText = match[2].trim();
  if (!quantity || !productText) return null;

  const productWords = productText.split(" ").filter(Boolean);
  if (productWords.length === 1 && (TIME_UNITS.test(productWords[0]) || BOOKING_TERMS.test(productWords[0]))) return null;
  if (exploratoryPurchase.test(text)) return null;

  return { quantity, productText };
}

export function isExplicitPurchase(message: string) {
  const text = words(message);
  if (!text || message.includes("?") || uncertainPurchase.test(text) || exploratoryPurchase.test(text) || afterPayment.test(text)) {
    return false;
  }
  return purchase.test(text) || extractQuantityAndProduct(message) !== null;
}

export function requestedCatalogQuantity(message: string): number | null {
  const text = fold(message).replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, " ").trim();
  const pattern = new RegExp(
    `^(?:peco|quero|queria|manda|envia|fico com|vou levar) (${QTY_TOKEN})(?: unidades?)?(?: (?:por|via) (?:m[- ]?pesa|e[- ]?mola|transferencia bancaria|banco))?(?:,? por favor)?[.!]?$`
  );
  const match = pattern.exec(text);
  return match ? parseQuantityToken(match[1]) : null;
}

export type OrderIntentResolution =
  | { status: "none" }
  | { status: "matched"; productId: string; quantity: number; matchKind: "full" | "partial" }
  | { status: "ambiguous"; quantity: number; candidates: CatalogItem[]; reply: string }
  | { status: "not_found"; reply: string };

export function resolveCatalogOrderIntent(message: string, catalog: CatalogItem[]): OrderIntentResolution {
  const parsed = extractQuantityAndProduct(message);
  if (!parsed) return { status: "none" };

  const { quantity, productText } = parsed;
  const active = catalog.filter((item) => item.id && item.name);

  const exact = active.filter((item) => words(item.name!) === productText);
  if (exact.length === 1) {
    return { status: "matched", productId: exact[0].id!, quantity, matchKind: "full" };
  }

  const candidateTokens = normalizeProductTokens(productText);
  if (candidateTokens.length === 0) return { status: "none" };

  const fullTokenMatches = active.filter((item) => {
    const itemTokens = normalizeProductTokens(item.name!);
    return itemTokens.length > 0 &&
      itemTokens.every((t) => candidateTokens.includes(t)) &&
      candidateTokens.every((t) => itemTokens.includes(t));
  });
  if (fullTokenMatches.length === 1) {
    return { status: "matched", productId: fullTokenMatches[0].id!, quantity, matchKind: "full" };
  }

  const partialMatches = active.filter((item) => {
    const itemTokens = normalizeProductTokens(item.name!);
    return itemTokens.length > 0 && candidateTokens.every((t) => itemTokens.includes(t));
  });

  if (partialMatches.length === 1) {
    return { status: "matched", productId: partialMatches[0].id!, quantity, matchKind: "partial" };
  }

  if (partialMatches.length > 1) {
    const list = partialMatches
      .slice(0, 8)
      .map((item, idx) => `${idx + 1}. ${item.name} · ${item.price} ${item.currency || "MT"} (${item.stock} em stock)`)
      .join("\n");
    return {
      status: "ambiguous",
      quantity,
      candidates: partialMatches.slice(0, 8),
      reply: `Encontrei mais de um produto parecido. Qual deles queres encomendar (${quantity} un.)?\n\n${list}\n\nResponde com o nome completo ou "quero ${quantity} do número 1".`,
    };
  }

  const available = active.filter((item) => Number(item.stock ?? 0) > 0);
  const catalogList = available
    .slice(0, 8)
    .map((item, idx) => `${idx + 1}. ${item.name} · ${item.price} ${item.currency || "MT"}`)
    .join("\n");

  return {
    status: "not_found",
    reply: catalogList
      ? `Não encontrei "${productText}" no catálogo atual.\n\nProdutos disponíveis:\n${catalogList}\n\nResponde com o nome do produto que desejas.`
      : `Não encontrei "${productText}" e não há produtos disponíveis no catálogo neste momento.`,
  };
}

export function parseListedSelection(
  message: string,
  listedProductIds: readonly string[]
): { productId: string; quantity: number } | null {
  if (!listedProductIds.length || message.includes("?")) return null;
  const text = words(message);
  if (!text || uncertainPurchase.test(text) || afterPayment.test(text)) return null;

  const pattern = new RegExp(
    `^(?:eu )?(?:(?:quero|queria|gostaria de|pretendo|vou) (?:(?:comprar|encomendar|levar) )?|(?:peco|manda|envia|fico com|vou levar) )(${QTY_TOKEN})(?: unidades?)? (?:do )?(?:numero |n |#)?([1-9]\\d*)(?: (?:por|via) (?:mpesa|m pesa|emola|e mola|transferencia bancaria|banco))?$`
  );
  const match = pattern.exec(text);
  if (!match) return null;

  const quantity = parseQuantityToken(match[1]);
  const index = Number(match[2]) - 1;
  if (!quantity || index < 0 || index >= listedProductIds.length) return null;
  const productId = listedProductIds[index];
  return productId ? { productId, quantity } : null;
}

/** Recognize a complete, explicit purchase using the published product name (tolerating plurals & connectors). */
export function catalogOrderFromMessage(message: string, catalog: CatalogItem[]) {
  const res = resolveCatalogOrderIntent(message, catalog);
  return res.status === "matched" && res.matchKind === "full"
    ? { productName: res.productId, quantity: res.quantity }
    : null;
}

const paymentMethods: [SellerMethod, RegExp][] = [
  ["mpesa", /\b(?:mpesa|m pesa)\b/],
  ["emola", /\b(?:emola|e mola)\b/],
  ["bank_transfer", /\b(?:banco|bancari[ao]|nib|iban)\b/]
];

export function requestedPaymentMethods(message: string, purchase = false) {
  const text = words(message);
  const paymentText = purchase ? text.match(/\b(?:por|via) (?:m ?pesa|e ?mola|transferencia bancaria|banco)\b.*/)?.[0] ?? "" : text;
  return paymentMethods.filter(([, pattern]) => pattern.test(paymentText)).map(([method]) => method);
}

export function isPaymentQuestion(message: string, context: string[] = []) {
  const text = words(message);
  if (afterPayment.test(text) || isExplicitPurchase(message)) return false;
  if (paymentQuestion.test(text)) return true;
  const shortFollowUp = /^(?:e )?(?:qual(?: e)? |manda |envia |podes (?:mandar|enviar) )?(?:o |a )?(?:numero|conta)(?: por favor)?$/;
  return shortFollowUp.test(text) && context.slice(-2).some((turn) => paymentQuestion.test(words(turn)));
}

export function asksAboutAcceptedMethods(message: string) {
  return /\b(?:aceitam|aceita|formas de pagamento|metodos de pagamento|meios de pagamento|opcoes de pagamento)\b/.test(words(message));
}

export function containsPaymentInstructions(reply: string) {
  return /\b(?:conta|nib|iban|titular)\s*(?::|n[.º°]\s*)\s*[A-Z0-9 -]*\d/i.test(reply) ||
    (paymentQuestion.test(words(reply)) && /(?:\d[\s().+-]*){8}|https?:\/\//i.test(reply));
}

export function suggestsHumanHandoff(reply: string) {
  return /\b(?:encaminh\w*|transfer\w*|pass\w*|envi\w*|notific\w*) (?:a conversa |o atendimento |o pedido |o caso |o teu caso |te |voce |para |a |ao |um |uma ){0,4}(?:equipa|equipe|atendente|humano|pessoa|administrador|atendimento humano)\b/.test(words(reply));
}

export type CatalogOffer = { productId: string; unitPrice: number; currency: string };
type CatalogReply = { text: string; offer?: CatalogOffer; listedProductIds?: string[]; imageUrl?: string | null; askProvider?: true };

export function readCatalogReply(message: string, catalog: CatalogItem[] | null, context: string[] = []): CatalogReply | null {
  const text = words(message);
  if (afterPayment.test(text) || isExplicitPurchase(message)) return null;
  if (catalog === null) {
    return /^(?:ola|oi|bom dia|boa tarde|boa noite|boas|hello)(?: tudo bem)?$/.test(text)
      ? { text: "Olá! Diz-me qual é o produto que procuras ou pede para ver o catálogo." } : null;
  }
  const discovery = discoverCatalog(message, catalog);
  if (discovery) return discovery;

  const products = catalog.filter((item) => typeof item.name === "string" && words(item.name) &&
    item.price != null && String(item.price).trim() && Number.isFinite(Number(item.price)) && Number(item.price) >= 0 &&
    item.stock != null && String(item.stock).trim() && Number.isInteger(Number(item.stock)) && Number(item.stock) >= 0)
    .map((item) => ({
      id: item.id, name: item.name!, category: String(item.category ?? "").trim(),
      price: Number(item.price), currency: item.currency || "MT", stock: Number(item.stock),
      description: String(item.description ?? "").trim().slice(0, 180),
      image_url: typeof item.image_url === "string" && item.image_url.trim() ? item.image_url.trim() : null,
      metadata: item.metadata ?? null
    }));
  if (catalog.length && !products.length) return null;

  const matches = (input: string) => {
    const normalized = words(input);
    const exact = products.filter((item) => (" " + normalized + " ").includes(" " + words(item.name) + " "));
    if (exact.length) return exact;
    const terms = new Set(normalizeProductTokens(input).filter((term) => term.length >= 3 && !stopWords.has(term)));
    return products.filter((item) => normalizeProductTokens(item.name)
      .some((term) => term.length >= 3 && !stopWords.has(term) && terms.has(term)));
  };
  const viewingCatalog = catalogQuestion.test(text);
  let selected = viewingCatalog ? products.filter((item) => item.stock > 0) : matches(text);
  const exactMention = !viewingCatalog && selected.length > 0 && selected.some((item) => (" " + text + " ").includes(" " + words(item.name) + " "));
  const productIntent = /\b(?:tem|tens|ha|vendem|vende|mostra|mostre|fala|sobre|info|quero|queria|procuro|preciso|manda|envia|peco)\b/.test(text);
  if (!viewingCatalog && !productQuestion.test(text) && !exactMention && !(selected.length && (productIntent ||
      selected.some((item) => words(item.name) === text)))) return null;
  // If user asked for a specific model number (e.g. "quero iphone 12") not present in matched product names, be honest and list available options
  const queryNumbers = (text.match(/\b\d+\b/g) || []).filter((n) => n.length <= 4);
  const partialModelMismatch = !viewingCatalog && selected.length > 0 && queryNumbers.length > 0 &&
    !selected.some((item) => queryNumbers.every((n) => words(item.name).split(/\s+/).includes(n)));
  if (partialModelMismatch) {
    const altRows = selected.slice(0, 5).map((product, idx) => {
      const priceLabel = `${product.price.toLocaleString("pt-MZ")} ${product.currency}`;
      const stockLabel = product.stock > 0 ? `${product.stock} em stock` : "Esgotado";
      return `*${idx + 1}. ${product.name}*\n💰 ${priceLabel} · ${stockLabel}`;
    });
    const altIds = selected.slice(0, 5).map((p) => p.id).filter((id): id is string => Boolean(id));
    return {
      text: ["Não encontrei exatamente esse modelo no catálogo, mas tenho estas opções parecidas:", ...altRows, "Responde com o *número* (ex.: *1*) para ver a foto e encomendar."].join("\n\n"),
      ...(altIds.length ? { listedProductIds: altIds } : {})
    };
  }
  if (!selected.length && /^(?:preco|valor|quanto custa|ainda (?:tem|esta disponivel)|tem stock)$/.test(text)) {
    const lastProductMessage = context.slice(-4).reverse().find((turn) => turn.startsWith("User:") && matches(turn).length === 1);
    if (lastProductMessage) selected = matches(lastProductMessage);
  }
  if (!selected.length) {
    if (!products.length) return { text: "O catálogo ainda não tem produtos publicados.", askProvider: true };
    const inStock = products.filter((item) => item.stock > 0).slice(0, 5);
    if (!inStock.length) {
      return { text: "Os produtos do catálogo estão sem stock neste momento." };
    }
    const listRows = inStock.map((product, idx) => {
      const priceLabel = `${product.price.toLocaleString("pt-MZ")} ${product.currency}`;
      return `*${idx + 1}. ${product.name}*\n💰 ${priceLabel} · ${product.stock} em stock`;
    });
    const listIds = inStock.map((p) => p.id).filter((id): id is string => Boolean(id));
    const intro = viewingCatalog
      ? "*🛍️ Produtos disponíveis*"
      : "Não encontrei esse produto no catálogo. Estes são os produtos disponíveis agora:";
    return {
      text: [intro, ...listRows, "Responde com o *número do produto* (ex.: *1*) para ver detalhes ou encomendar."].join("\n\n"),
      ...(listIds.length ? { listedProductIds: listIds } : {})
    };
  }

  const visible = selected.slice(0, 5);
  const categories = new Set(visible.map((p: any) => String(p.category ?? "").trim()).filter(Boolean));
  const showCategories = categories.size > 1;
  let lastCategory = "";

  const rows = visible.map((product: any, idx) => {
    const blocks: string[] = [];
    const cat = String(product.category ?? "").trim();
    if (showCategories && cat && cat !== lastCategory) {
      lastCategory = cat;
      blocks.push(`_${cat}_`);
    }
    const priceLabel = `${product.price.toLocaleString("pt-MZ")} ${product.currency}`;
    const stockLabel = product.stock > 0 ? `${product.stock} em stock` : "Esgotado";
    blocks.push(`*${idx + 1}. ${product.name}*\n💰 ${priceLabel} · ${stockLabel}`);
    const metaLine = formatProductMetadataLine(product.metadata);
    if (metaLine && (!viewingCatalog || selected.length === 1)) {
      blocks.push(metaLine);
    }
    if (!viewingCatalog && selected.length === 1 && product.description) {
      blocks.push(`_${product.description}_`);
    }
    return blocks.join("\n");
  });
  const item = selected.length === 1 ? selected[0] : null;
  const offer = item?.id && item.stock > 0 && item.price > 0 && /^[A-Z]{2,3}$/.test(item.currency)
    ? { productId: item.id, unitPrice: item.price, currency: item.currency } : undefined;
  const listedProductIds = visible.map((p) => p.id).filter((id): id is string => Boolean(id));
  const next = viewingCatalog && selected.length > visible.length
    ? "Estes são alguns dos produtos. Responde com o *número* (ex.: *1*) ou envia o nome para pesquisar mais."
    : offer
      ? "Responde com *1* para encomendar (ou *0* para cancelar)."
      : viewingCatalog || selected.length > 1
        ? "Responde com o *número do produto* (ex.: *1*) para ver detalhes ou encomendar."
        : null;
  const heading = viewingCatalog ? "*🛍️ Produtos disponíveis*" : "*🔎 Preço e stock no catálogo*";
  const imageUrl = item?.image_url || null;
  return {
    text: [heading, ...rows, next].filter(Boolean).join("\n\n"),
    ...(offer ? { offer } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(listedProductIds.length ? { listedProductIds } : {})
  };
}

export function agentFallbackReply(message: string, catalog: CatalogItem[] | null, context: string[] = []): string | null {
  return readCatalogReply(message, catalog, context)?.text ?? null;
}
