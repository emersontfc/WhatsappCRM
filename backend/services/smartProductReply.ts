import { supabaseAdmin } from "../supabaseAdmin.ts";
import { loadCatalogCover, ownedCatalogCover } from "./catalogCampaigns.ts";

type CatalogRow = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number | string | null;
  currency: string | null;
  stock: number | string | null;
  catalog_cover_path: string | null;
};

const fold = (v: string) => v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const tokenize = (v: string) =>
  fold(v)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

const STOP = new Set([
  "o","a","os","as","um","uma","de","do","da","dos","das","em","no","na","e","ou","por","para","com",
  "que","qual","quais","tem","tens","ha","existe","vendem","vende","quero","queria","gostaria","ver",
  "mostra","mostre","manda","envia","preco","precos","quanto","custa","fica","valor","stock","estoque",
  "disponivel","produto","produtos","artigo","artigos","catalogo","lista","info","detalhes","foto","imagem"
]);

const GREETING_ONLY = /^(?:ola|oi|bom dia|boa tarde|boa noite|boas|hello|hi|obrigado|obrigada|ok|sim|nao|valeu|tudo bem)[!.?\s]*$/i;
const PRODUCT_INTENT = /\b(?:tem|tens|ha|vende(?:s|m)?|quanto|custa|preco|valor|stock|estoque|disponivel|quero|queria|info|detalhe|catalogo|produtos?|lista|foto|imagem)\b/i;

function formatPrice(price: number | string | null, currency: string | null) {
  const n = Number(price ?? 0);
  return `${Number.isFinite(n) ? n.toLocaleString("pt-MZ") : "0"} ${(currency || "MT").toUpperCase()}`;
}

function formatProductCard(p: CatalogRow) {
  const stockNum = Number(p.stock ?? 0);
  const stockLine = stockNum > 0 ? `${stockNum} unidade(s) em stock` : "Esgotado de momento";
  const lines = [
    `*${p.name}*`,
    `Preço: *${formatPrice(p.price, p.currency)}*`,
    `Stock: ${stockLine}`,
  ];
  if (p.category) lines.push(`Categoria: ${p.category}`);
  if (p.description?.trim()) lines.push("", p.description.trim().slice(0, 400));
  lines.push("", stockNum > 0 ? "Responde com *comprar* ou indica a quantidade que pretendes." : "Queres que te avise quando voltar ao stock ou preferes ver alternativas?");
  return lines.join("\n");
}

function formatProductList(items: CatalogRow[], intro: string) {
  const rows = items.slice(0, 12).map((p, i) => {
    const s = Number(p.stock ?? 0);
    return `*${i + 1}. ${p.name}* — ${formatPrice(p.price, p.currency)} (${s > 0 ? `${s} em stock` : "esgotado"})`;
  });
  return [intro, "", ...rows, "", "Escreve o *nome do produto* (ex.: iPhone X) ou o *número* para ver detalhes e foto."].join("\n");
}

async function sendTextOrImage(manager: any, userId: string, jid: string, caption: string, coverPath: string | null) {
  if (ownedCatalogCover(userId, coverPath)) {
    try {
      const cover = await loadCatalogCover(userId, coverPath);
      if (cover?.image) {
        if (typeof manager.sendImage === "function") {
          await manager.sendImage(userId, jid, cover.image, caption, cover.mimetype);
          return;
        }
        const sock = manager.getSocket?.(userId) ?? manager.sessions?.get?.(userId)?.sock;
        if (sock?.sendMessage) {
          await sock.sendMessage(jid, { image: cover.image, caption, mimetype: cover.mimetype || "image/jpeg" });
          return;
        }
      }
    } catch (err) {
      console.warn("[SmartProduct] Falha ao enviar imagem, a cair para texto:", (err as Error)?.message);
    }
  }
  await manager.sendMessage(userId, jid, caption);
}

export async function handleSmartProductReply(manager: any, userId: string, jid: string, rawText: string): Promise<boolean> {
  const text = (rawText || "").trim();
  if (!text || text.length < 2 || text.length > 140) return false;
  if (/^\d+$/.test(text) || text.startsWith("/") || GREETING_ONLY.test(fold(text))) return false;
  if (/\b(?:confirmado|mpesa|m-pesa|emola|e-mola|referencia|transacao|comprovativo|paguei)\b/i.test(fold(text))) return false;

  const { data, error } = await supabaseAdmin
    .from("products")
    .select("id,name,description,category,price,currency,stock,catalog_cover_path")
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("stock", { ascending: false })
    .limit(100);
  if (error || !data?.length) return false;

  const products = data as CatalogRow[];
  const queryFold = fold(text);
  const queryTokens = tokenize(text).filter((t) => !STOP.has(t));
  if (!queryTokens.length && !PRODUCT_INTENT.test(queryFold)) return false;

  // Pedido direto de lista/catálogo
  if (/^\s*(?:catalogo|produtos|lista|ver produtos|mostrar produtos|ver catalogo)\s*$/i.test(queryFold)) {
    await manager.sendMessage(userId, jid, formatProductList(products, "*Catálogo disponível:*"));
    return true;
  }

  let best: { p: CatalogRow; score: number } | null = null;
  for (const p of products) {
    const nameFold = fold(p.name || "");
    const hay = fold([p.name, p.category, p.description].filter(Boolean).join(" "));
    let score = 0;
    if (nameFold && queryFold.includes(nameFold)) score += 100;
    else if (queryTokens.length && nameFold && tokenize(p.name).every((t) => queryTokens.includes(t))) score += 85;
    for (const qt of queryTokens) {
      if (nameFold.includes(qt)) score += 25;
      else if (hay.includes(qt)) score += 8;
    }
    if (score > (best?.score ?? 0)) best = { p, score };
  }

  if (best && best.score >= 25) {
    await sendTextOrImage(manager, userId, jid, formatProductCard(best.p), best.p.catalog_cover_path);
    return true;
  }

  // Não encontrou o produto mencionado -> envia a lista completa disponível
  if (PRODUCT_INTENT.test(queryFold) || (queryTokens.length >= 1 && queryTokens.length <= 4)) {
    const term = queryTokens.join(" ").trim() || text;
    await manager.sendMessage(
      userId,
      jid,
      formatProductList(products, `Não encontrei *${term}* no catálogo de momento, mas aqui está o que temos disponível:`)
    );
    return true;
  }

  return false;
}
