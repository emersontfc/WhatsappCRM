import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
} from "lucide-react";
import { apiFetch, resolveApiUrl } from "../lib/api";

interface PublicStore {
  slug: string;
  display_name: string;
  tagline: string | null;
  template: "store" | "offer" | "menu";
  theme_color: string;
  logo_url: string | null;
  whatsapp_phone: string | null;
  location_text: string | null;
  show_stock_badge: boolean;
  accepts_mpesa: boolean;
  accepts_emola: boolean;
  accepts_cash: boolean;
}

interface PublicProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  category: string;
  image_url: string | null;
  headline: string | null;
  subheadline: string | null;
  benefits: string[];
  cta_label: string;
  in_stock: boolean;
  stock_status: "in_stock" | "low_stock" | "out_of_stock";
}

function fmtPrice(val: number, cur = "MT") {
  return `${Number(val || 0).toLocaleString("pt-MZ", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${cur}`;
}

function normalizeImage(url: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return resolveApiUrl(url.startsWith("/") ? url : `/${url}`);
}

export default function PublicStorePage({ preview = false }: { preview?: boolean }) {
  const { slug = "", productSlug } = useParams<{ slug: string; productSlug?: string }>();
  const [store, setStore] = useState<PublicStore | null>(null);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [singleProduct, setSingleProduct] = useState<PublicProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("Todas");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [singleQty, setSingleQty] = useState(1);
  const [ordering, setOrdering] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const loader = preview
      ? apiFetch("/api/pages/preview")
      : fetch(
          resolveApiUrl(
            productSlug
              ? `/api/public/pages/${encodeURIComponent(slug)}/${encodeURIComponent(productSlug)}`
              : `/api/public/pages/${encodeURIComponent(slug)}`
          )
        ).then((r) => r.json());

    loader
      .then((json) => {
        if (!active) return;
        if (!json?.success || !json?.data) {
          setError(json?.error || "Loja ou produto não encontrado.");
          return;
        }
        setStore(json.data.store);
        if (productSlug) {
          setSingleProduct(json.data.product);
        } else {
          setProducts(json.data.products ?? []);
        }
      })
      .catch(() => {
        if (active) setError("Não foi possível carregar a página.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, productSlug, preview]);

  const categories = useMemo(() => {
    const set = new Set<string>(["Todas"]);
    for (const p of products) set.add(p.category || "Geral");
    return [...set];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products.filter((p) => {
      const catOk = activeCategory === "Todas" || (p.category || "Geral") === activeCategory;
      const qOk = !term || p.name.toLowerCase().includes(term) || p.description.toLowerCase().includes(term);
      return catOk && qOk;
    });
  }, [products, query, activeCategory]);

  const groupedByCategory = useMemo(() => {
    const map = new Map<string, PublicProduct[]>();
    for (const p of filteredProducts) {
      const k = p.category || "Geral";
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(p);
    }
    return [...map.entries()];
  }, [filteredProducts]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([id, qty]) => {
        const p = products.find((x) => x.id === id);
        return p ? { product: p, qty } : null;
      })
      .filter((x): x is { product: PublicProduct; qty: number } => Boolean(x));
  }, [cart, products]);

  const cartTotal = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.product.price * it.qty, 0),
    [cartItems]
  );

  const addOne = (id: string) => {
    setCart((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  };

  const removeOne = (id: string) => {
    setCart((prev) => {
      const next = (prev[id] ?? 0) - 1;
      if (next <= 0) {
        const { [id]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [id]: next };
    });
  };

  const submitOrderToWhatsApp = async (items: Array<{ product_id: string; quantity: number }>) => {
    if (!store || !items.length || ordering) return;
    if (preview) {
      alert("Modo pré-visualização: publica a loja em AgentX Pages para ativar os pedidos reais pelo WhatsApp.");
      return;
    }
    setOrdering(true);
    try {
      const res = await fetch(resolveApiUrl(`/api/public/pages/${encodeURIComponent(store.slug)}/orders`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const json = await res.json();
      if (json?.success && json.data?.whatsapp_url) {
        window.open(json.data.whatsapp_url, "_blank", "noopener,noreferrer");
        setCart({});
        return;
      }
      // Fallback direct wa.me link if order endpoint fails
      if (store.whatsapp_phone) {
        const clean = store.whatsapp_phone.replace(/\D/g, "");
        window.open(`https://wa.me/${clean}`, "_blank", "noopener,noreferrer");
      }
    } finally {
      setOrdering(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-500">
        <div className="h-8 w-8 rounded-full border-4 border-emerald-600 border-t-transparent animate-spin" />
        <span className="text-sm font-medium">A carregar loja...</span>
      </div>
    );
  }

  if (error || !store) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
          <Store className="mx-auto text-slate-300" size={40} />
          <h1 className="text-xl font-black text-slate-900">Loja indisponível</h1>
          <p className="text-sm text-slate-500">{error || "Verifica o endereço da loja."}</p>
        </div>
      </div>
    );
  }

  const theme = store.theme_color || "#10b981";
  const paymentBadges = [
    store.accepts_mpesa ? "M-Pesa" : null,
    store.accepts_emola ? "e-Mola" : null,
    store.accepts_cash ? "Dinheiro" : null,
  ].filter(Boolean) as string[];

  const StockBadge = ({ p }: { p: PublicProduct }) => {
    if (!store.show_stock_badge) return null;
    if (!p.in_stock) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-rose-600/95 text-white shadow-sm backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-white/80" />
          Esgotado
        </span>
      );
    }
    if (p.stock_status === "low_stock") {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-500/95 text-white shadow-sm backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
          Últimas un.
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-600/95 text-white shadow-sm backdrop-blur-sm">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-200" />
        Em stock
      </span>
    );
  };

  // =========================================================================
  // PÁGINA INDIVIDUAL DO PRODUTO (/loja/:slug/:productSlug)
  // =========================================================================
  if (productSlug && singleProduct) {
    const img = normalizeImage(singleProduct.image_url);
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-white pb-28">
        <header className="bg-white/80 backdrop-blur-xl border-b border-slate-200/80 sticky top-0 z-20">
          <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
            <Link
              to={`/loja/${store.slug}`}
              className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 hover:text-slate-950 transition-colors"
            >
              <span className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center">
                <ArrowLeft size={15} />
              </span>
              <span className="truncate">{store.display_name}</span>
            </Link>
            <StockBadge p={singleProduct} />
          </div>
        </header>

        <main className="max-w-5xl mx-auto p-4 sm:p-8 space-y-8">
          <div className="bg-white rounded-[2rem] border border-slate-200/80 overflow-hidden shadow-xl shadow-slate-900/5 grid grid-cols-1 lg:grid-cols-2">
            <div className="relative bg-slate-100 min-h-[300px] lg:min-h-[480px]">
              {img ? (
                <img
                  src={img}
                  alt={singleProduct.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-300">
                  <ShoppingBag size={56} strokeWidth={1.5} />
                  <span className="text-xs font-semibold text-slate-400">Sem imagem</span>
                </div>
              )}
              <div className="absolute top-4 left-4">
                <StockBadge p={singleProduct} />
              </div>
            </div>

            <div className="p-6 sm:p-10 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full text-white"
                    style={{ backgroundColor: theme }}
                  >
                    {singleProduct.category || "Destaque"}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-950 leading-tight">
                  {singleProduct.headline || singleProduct.name}
                </h1>
                {(singleProduct.subheadline || singleProduct.description) && (
                  <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                    {singleProduct.subheadline || singleProduct.description}
                  </p>
                )}

                <div className="flex items-center justify-between border-y border-slate-100 py-5 gap-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Preço</p>
                    <span className="text-3xl sm:text-4xl font-black tracking-tight" style={{ color: theme }}>
                      {fmtPrice(singleProduct.price, singleProduct.currency)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-1.5">
                    <button
                      type="button"
                      onClick={() => setSingleQty((q) => Math.max(1, q - 1))}
                      className="h-9 w-9 rounded-xl bg-white shadow-sm flex items-center justify-center font-bold text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <Minus size={15} />
                    </button>
                    <span className="w-8 text-center font-black text-slate-900">{singleQty}</span>
                    <button
                      type="button"
                      onClick={() => setSingleQty((q) => q + 1)}
                      className="h-9 w-9 rounded-xl text-white shadow-sm flex items-center justify-center font-bold transition-transform active:scale-95"
                      style={{ backgroundColor: theme }}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>

                {singleProduct.benefits.length > 0 && (
                  <ul className="space-y-2.5">
                    {singleProduct.benefits.map((b, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                        <CheckCircle2 size={18} className="shrink-0 mt-0.5" style={{ color: theme }} />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <ShieldCheck size={16} style={{ color: theme }} />
                    Pedido seguro no WhatsApp · Recibo PDF
                  </span>
                  {paymentBadges.length > 0 && (
                    <span className="font-bold text-slate-900">{paymentBadges.join(" · ")}</span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!singleProduct.in_stock || ordering}
                  onClick={() => void submitOrderToWhatsApp([{ product_id: singleProduct.id, quantity: singleQty }])}
                  className="w-full h-14 rounded-2xl text-white font-black text-base flex items-center justify-center gap-2.5 shadow-xl shadow-slate-900/15 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                  style={{ backgroundColor: theme }}
                >
                  <MessageCircle size={20} />
                  {ordering
                    ? "A preparar pedido..."
                    : !singleProduct.in_stock
                      ? "Produto esgotado"
                      : `${singleProduct.cta_label || "Comprar agora no WhatsApp"} · ${fmtPrice(singleProduct.price * singleQty, singleProduct.currency)}`}
                </button>
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-400">
            Criado com <strong className="text-slate-600">AgentX Pages</strong>
          </p>
        </main>
      </div>
    );
  }

  // =========================================================================
  // LOJA PÚBLICA (/loja/:slug) — Templates: store | offer | menu
  // =========================================================================
  const heroProduct = products[0] || null;
  const whatsappClean = (store.whatsapp_phone || "").replace(/\D/g, "");

  return (
    <div className="min-h-screen bg-slate-50 pb-32">
      {preview && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-bold text-amber-900 sticky top-0 z-30">
          Modo Pré-visualização (Rascunho) — apenas tu vês esta página antes de publicar.
        </div>
      )}

      {/* Premium Gradient Hero Header */}
      <header
        className="relative overflow-hidden text-white"
        style={{
          background: `linear-gradient(135deg, ${theme} 0%, #0f172a 125%)`,
        }}
      >
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
          style={{ backgroundColor: "#ffffff" }}
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: theme }}
        />

        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 pt-8 pb-12 sm:pt-12 sm:pb-16">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-6">
            {store.logo_url ? (
              <img
                src={normalizeImage(store.logo_url) || store.logo_url}
                alt={store.display_name}
                className="h-20 w-20 sm:h-24 sm:w-24 rounded-3xl object-cover bg-white ring-4 ring-white/25 shadow-2xl shrink-0"
              />
            ) : (
              <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-3xl flex items-center justify-center bg-white/15 backdrop-blur-md ring-4 ring-white/20 text-white font-black text-3xl shadow-2xl shrink-0">
                {store.display_name.charAt(0).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-[10px] font-bold uppercase tracking-wider">
                <ShieldCheck size={12} className="text-emerald-200" />
                Loja verificada · AgentX
              </div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
                {store.display_name}
              </h1>
              {store.tagline && (
                <p className="text-sm sm:text-base text-white/85 max-w-2xl leading-relaxed">
                  {store.tagline}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {store.location_text && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-black/20 backdrop-blur-sm border border-white/10">
                    <MapPin size={12} /> {store.location_text}
                  </span>
                )}
                {paymentBadges.map((pay) => (
                  <span
                    key={pay}
                    className="inline-flex items-center text-[11px] font-bold px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/15"
                  >
                    {pay}
                  </span>
                ))}
              </div>
            </div>

            {whatsappClean && (
              <a
                href={`https://wa.me/${whatsappClean}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-2xl bg-white text-slate-950 font-black text-xs shadow-xl hover:bg-slate-100 transition-all active:scale-95 shrink-0 self-start sm:self-center"
              >
                <MessageCircle size={16} style={{ color: theme }} />
                Falar no WhatsApp
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 -mt-6 space-y-6 relative z-10">
        {/* Trust / Info strip */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 bg-white rounded-2xl border border-slate-200/80 shadow-lg shadow-slate-900/5 p-3 sm:p-4 text-center">
          <div>
            <p className="text-base sm:text-lg font-black text-slate-900">{products.length}</p>
            <p className="text-[10px] sm:text-xs font-medium text-slate-500">
              {products.length === 1 ? "Produto" : "Produtos"}
            </p>
          </div>
          <div className="border-x border-slate-100">
            <p className="text-base sm:text-lg font-black text-emerald-600">Direto</p>
            <p className="text-[10px] sm:text-xs font-medium text-slate-500">Pedido WhatsApp</p>
          </div>
          <div>
            <p className="text-base sm:text-lg font-black text-slate-900">
              {paymentBadges.length > 0 ? paymentBadges.length : "—"}
            </p>
            <p className="text-[10px] sm:text-xs font-medium text-slate-500">Pagamentos</p>
          </div>
        </div>

        {/* Template: OFFER (Hero Landing Page — 2-col desktop split) */}
        {store.template === "offer" && heroProduct && (
          <div className="bg-white rounded-[2rem] border border-slate-200/80 overflow-hidden shadow-xl shadow-slate-900/5 grid grid-cols-1 md:grid-cols-2">
            <div className="relative bg-slate-100 min-h-[260px] md:min-h-[380px]">
              {normalizeImage(heroProduct.image_url) ? (
                <img
                  src={normalizeImage(heroProduct.image_url)!}
                  alt={heroProduct.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-300">
                  <Sparkles size={48} />
                </div>
              )}
              <div className="absolute top-4 left-4 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-amber-400 text-slate-950 shadow-md">
                  <Sparkles size={12} /> Oferta em destaque
                </span>
              </div>
            </div>
            <div className="p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {heroProduct.category || "Destaque"}
                  </span>
                  <StockBadge p={heroProduct} />
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-slate-950 leading-tight">
                  {heroProduct.headline || heroProduct.name}
                </h2>
                {(heroProduct.subheadline || heroProduct.description) && (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {heroProduct.subheadline || heroProduct.description}
                  </p>
                )}
                <p className="text-3xl sm:text-4xl font-black tracking-tight pt-1" style={{ color: theme }}>
                  {fmtPrice(heroProduct.price, heroProduct.currency)}
                </p>
                {heroProduct.benefits.length > 0 && (
                  <ul className="space-y-2 pt-1">
                    {heroProduct.benefits.map((b, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                        <CheckCircle2 size={16} className="shrink-0 mt-0.5" style={{ color: theme }} />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                type="button"
                disabled={!heroProduct.in_stock || ordering}
                onClick={() => void submitOrderToWhatsApp([{ product_id: heroProduct.id, quantity: 1 }])}
                className="w-full h-14 rounded-2xl text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-slate-900/15 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                style={{ backgroundColor: theme }}
              >
                <MessageCircle size={19} />
                {heroProduct.cta_label || "Comprar agora no WhatsApp"}
              </button>
            </div>
          </div>
        )}

        {/* Search & Categories */}
        {products.length > 0 && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Pesquisar produto..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full h-11 pl-10 pr-4 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            {categories.length > 2 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                      activeCategory === cat ? "text-white" : "bg-white border border-slate-200 text-slate-600"
                    }`}
                    style={activeCategory === cat ? { backgroundColor: theme } : undefined}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Template: MENU (Restaurant / Takeaway list grouped by category) */}
        {store.template === "menu" ? (
          <div className="space-y-6">
            {groupedByCategory.map(([cat, list]) => (
              <section key={cat} className="space-y-2.5">
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-500 px-1">{cat}</h2>
                <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                  {list.map((p) => {
                    const img = normalizeImage(p.image_url);
                    const qty = cart[p.id] ?? 0;
                    return (
                      <div key={p.id} className="p-3.5 flex items-center gap-3">
                        {img ? (
                          <img src={img} alt={p.name} className="h-16 w-16 rounded-xl object-cover shrink-0 bg-slate-100" />
                        ) : (
                          <div className="h-16 w-16 rounded-xl bg-slate-100 flex items-center justify-center text-slate-300 shrink-0">
                            <ShoppingBag size={20} />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          {preview ? (
                            <span className="text-sm font-bold text-slate-900 line-clamp-1">{p.name}</span>
                          ) : (
                            <Link to={`/loja/${store.slug}/${p.slug}`} className="text-sm font-bold text-slate-900 hover:underline line-clamp-1">
                              {p.name}
                            </Link>
                          )}
                          {p.description && <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{p.description}</p>}
                          <p className="text-sm font-black mt-1" style={{ color: theme }}>
                            {fmtPrice(p.price, p.currency)}
                          </p>
                        </div>
                        <div className="shrink-0">
                          {qty > 0 ? (
                            <div className="flex items-center gap-1.5">
                              <button type="button" onClick={() => removeOne(p.id)} className="h-7 w-7 rounded-lg border border-slate-200 flex items-center justify-center">
                                <Minus size={12} />
                              </button>
                              <span className="w-5 text-center text-xs font-black">{qty}</span>
                              <button type="button" onClick={() => addOne(p.id)} className="h-7 w-7 rounded-lg text-white flex items-center justify-center" style={{ backgroundColor: theme }}>
                                <Plus size={12} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!p.in_stock}
                              onClick={() => addOne(p.id)}
                              className="h-8 px-3 rounded-xl text-xs font-bold text-white disabled:opacity-40"
                              style={{ backgroundColor: theme }}
                            >
                              {p.in_stock ? "Adicionar" : "Esgotado"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          /* Template: STORE (2-column modern grid) */
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            {filteredProducts.map((p) => {
              const img = normalizeImage(p.image_url);
              const qty = cart[p.id] ?? 0;
              return (
                <div key={p.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
                  {preview ? (
                    <div className="block relative">
                      {img ? (
                        <img src={img} alt={p.name} className="w-full h-36 sm:h-44 object-cover bg-slate-100" />
                      ) : (
                        <div className="w-full h-36 sm:h-44 bg-slate-100 flex items-center justify-center text-slate-300">
                          <ShoppingBag size={28} />
                        </div>
                      )}
                      <div className="absolute top-2 left-2">
                        <StockBadge p={p} />
                      </div>
                    </div>
                  ) : (
                    <Link to={`/loja/${store.slug}/${p.slug}`} className="block relative">
                      {img ? (
                        <img src={img} alt={p.name} className="w-full h-36 sm:h-44 object-cover bg-slate-100" />
                      ) : (
                        <div className="w-full h-36 sm:h-44 bg-slate-100 flex items-center justify-center text-slate-300">
                          <ShoppingBag size={28} />
                        </div>
                      )}
                      <div className="absolute top-2 left-2">
                        <StockBadge p={p} />
                      </div>
                    </Link>
                  )}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      {preview ? (
                        <span className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2">{p.name}</span>
                      ) : (
                        <Link to={`/loja/${store.slug}/${p.slug}`} className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 hover:underline">
                          {p.name}
                        </Link>
                      )}
                      <p className="text-sm sm:text-base font-black mt-1" style={{ color: theme }}>
                        {fmtPrice(p.price, p.currency)}
                      </p>
                    </div>
                    {qty > 0 ? (
                      <div className="flex items-center justify-between border border-slate-200 rounded-xl p-1">
                        <button type="button" onClick={() => removeOne(p.id)} className="h-7 w-7 rounded-lg bg-slate-100 flex items-center justify-center">
                          <Minus size={12} />
                        </button>
                        <span className="text-xs font-black">{qty}</span>
                        <button type="button" onClick={() => addOne(p.id)} className="h-7 w-7 rounded-lg text-white flex items-center justify-center" style={{ backgroundColor: theme }}>
                          <Plus size={12} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!p.in_stock}
                        onClick={() => addOne(p.id)}
                        className="w-full h-9 rounded-xl text-xs font-bold text-white disabled:opacity-40"
                        style={{ backgroundColor: theme }}
                      >
                        {p.in_stock ? "Adicionar" : "Esgotado"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="text-center text-[11px] text-slate-400 pt-4">
          Loja criada com <strong>AgentX Pages</strong> · Atendimento seguro no WhatsApp
        </p>
      </main>

        {/* Floating WhatsApp Cart Button */}
      {cartItems.length > 0 && (
        <div className="fixed bottom-5 left-4 right-4 z-30 flex justify-center">
          <button
            type="button"
            disabled={ordering}
            onClick={() =>
              void submitOrderToWhatsApp(cartItems.map((it) => ({ product_id: it.product.id, quantity: it.qty })))
            }
            className="w-full max-w-md h-15 px-5 rounded-2xl text-white font-black text-sm shadow-2xl shadow-slate-900/30 flex items-center justify-between gap-3 transition-transform active:scale-[0.99] ring-1 ring-white/20"
            style={{ backgroundColor: theme }}
          >
            <span className="flex items-center gap-2.5">
              <span className="h-7 min-w-[28px] px-1.5 rounded-xl bg-white/20 flex items-center justify-center text-xs font-black">
                {cartItems.reduce((a, b) => a + b.qty, 0)}
              </span>
              <MessageCircle size={18} />
              {ordering ? "A preparar..." : "Pedir no WhatsApp"}
            </span>
            <span className="text-base font-black">{fmtPrice(cartTotal)}</span>
          </button>
        </div>
      )}
    </div>
  );
}
