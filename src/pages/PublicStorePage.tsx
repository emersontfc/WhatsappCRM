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
      return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">Esgotado</span>;
    }
    if (p.stock_status === "low_stock") {
      return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Últimas un.</span>;
    }
    return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Em stock</span>;
  };

  // =========================================================================
  // PÁGINA INDIVIDUAL DO PRODUTO (/loja/:slug/:productSlug)
  // =========================================================================
  if (productSlug && singleProduct) {
    const img = normalizeImage(singleProduct.image_url);
    return (
      <div className="min-h-screen bg-slate-50 pb-28">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
          <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <Link to={`/loja/${store.slug}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-700 hover:text-slate-900">
              <ArrowLeft size={16} />
              {store.display_name}
            </Link>
            <StockBadge p={singleProduct} />
          </div>
        </header>

        <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
            {img ? (
              <img src={img} alt={singleProduct.name} className="w-full h-72 sm:h-96 object-cover bg-slate-100" />
            ) : (
              <div className="w-full h-56 bg-slate-100 flex items-center justify-center text-slate-300">
                <ShoppingBag size={48} />
              </div>
            )}
            <div className="p-6 space-y-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{singleProduct.category}</p>
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
                  {singleProduct.headline || singleProduct.name}
                </h1>
                {(singleProduct.subheadline || singleProduct.description) && (
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    {singleProduct.subheadline || singleProduct.description}
                  </p>
                )}
              </div>

              <div className="flex items-baseline justify-between border-y border-slate-100 py-4">
                <span className="text-3xl font-black" style={{ color: theme }}>
                  {fmtPrice(singleProduct.price, singleProduct.currency)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSingleQty((q) => Math.max(1, q - 1))}
                    className="h-9 w-9 rounded-xl border border-slate-200 flex items-center justify-center font-bold text-slate-700"
                  >
                    <Minus size={15} />
                  </button>
                  <span className="w-8 text-center font-black text-slate-900">{singleQty}</span>
                  <button
                    type="button"
                    onClick={() => setSingleQty((q) => q + 1)}
                    className="h-9 w-9 rounded-xl border border-slate-200 flex items-center justify-center font-bold text-slate-700"
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </div>

              {singleProduct.benefits.length > 0 && (
                <ul className="space-y-2">
                  {singleProduct.benefits.map((b, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                      <CheckCircle2 size={17} className="shrink-0 mt-0.5" style={{ color: theme }} />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck size={15} style={{ color: theme }} />
                  Atendimento direto no WhatsApp · Recibo PDF
                </span>
                <span className="font-bold text-slate-800">{paymentBadges.join(" · ")}</span>
              </div>

              <button
                type="button"
                disabled={!singleProduct.in_stock || ordering}
                onClick={() => void submitOrderToWhatsApp([{ product_id: singleProduct.id, quantity: singleQty }])}
                className="w-full h-14 rounded-2xl text-white font-black text-base flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                style={{ backgroundColor: theme }}
              >
                <MessageCircle size={20} />
                {ordering
                  ? "A preparar pedido..."
                  : !singleProduct.in_stock
                    ? "Produto esgotado"
                    : `${singleProduct.cta_label || "Comprar agora no WhatsApp"} (${fmtPrice(singleProduct.price * singleQty, singleProduct.currency)})`}
              </button>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-400">
            Powered by <strong>AgentX Pages</strong>
          </p>
        </main>
      </div>
    );
  }

  // =========================================================================
  // LOJA PÚBLICA (/loja/:slug) — Templates: store | offer | menu
  // =========================================================================
  const heroProduct = products[0] || null;

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      {preview && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-bold text-amber-900">
          Modo Pré-visualização (Rascunho) — apenas tu vês esta página antes de publicar.
        </div>
      )}
      {/* Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 py-5 flex items-center gap-4">
          {store.logo_url ? (
            <img
              src={normalizeImage(store.logo_url) || store.logo_url}
              alt={store.display_name}
              className="h-14 w-14 rounded-2xl object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div
              className="h-14 w-14 rounded-2xl flex items-center justify-center text-white font-black text-xl shrink-0"
              style={{ backgroundColor: theme }}
            >
              {store.display_name.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 truncate">{store.display_name}</h1>
            {store.tagline && <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{store.tagline}</p>}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-slate-500">
              {store.location_text && (
                <span className="inline-flex items-center gap-1">
                  <MapPin size={11} /> {store.location_text}
                </span>
              )}
              {paymentBadges.length > 0 && (
                <span className="font-semibold text-slate-700">Aceita: {paymentBadges.join(" · ")}</span>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Template: OFFER (Hero Landing Page) */}
        {store.template === "offer" && heroProduct && (
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
            {normalizeImage(heroProduct.image_url) && (
              <img
                src={normalizeImage(heroProduct.image_url)!}
                alt={heroProduct.name}
                className="w-full h-64 sm:h-80 object-cover bg-slate-100"
              />
            )}
            <div className="p-6 space-y-4">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                <Sparkles size={12} /> Destaque
              </span>
              <h2 className="text-2xl font-black text-slate-900">{heroProduct.headline || heroProduct.name}</h2>
              {(heroProduct.subheadline || heroProduct.description) && (
                <p className="text-sm text-slate-600">{heroProduct.subheadline || heroProduct.description}</p>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-3xl font-black" style={{ color: theme }}>
                  {fmtPrice(heroProduct.price, heroProduct.currency)}
                </span>
                <StockBadge p={heroProduct} />
              </div>
              {heroProduct.benefits.length > 0 && (
                <ul className="space-y-1.5">
                  {heroProduct.benefits.map((b, i) => (
                    <li key={i} className="flex items-center gap-2 text-sm text-slate-700">
                      <CheckCircle2 size={15} style={{ color: theme }} /> {b}
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                disabled={!heroProduct.in_stock || ordering}
                onClick={() => void submitOrderToWhatsApp([{ product_id: heroProduct.id, quantity: 1 }])}
                className="w-full h-13 rounded-2xl text-white font-black text-sm flex items-center justify-center gap-2 shadow-md"
                style={{ backgroundColor: theme }}
              >
                <MessageCircle size={18} />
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
        <div className="fixed bottom-4 left-4 right-4 z-30 flex justify-center">
          <button
            type="button"
            disabled={ordering}
            onClick={() =>
              void submitOrderToWhatsApp(cartItems.map((it) => ({ product_id: it.product.id, quantity: it.qty })))
            }
            className="w-full max-w-md h-14 px-5 rounded-2xl text-white font-black text-sm shadow-2xl flex items-center justify-between gap-3"
            style={{ backgroundColor: theme }}
          >
            <span className="flex items-center gap-2">
              <MessageCircle size={19} />
              {ordering ? "A preparar..." : `Pedir no WhatsApp (${cartItems.reduce((a, b) => a + b.qty, 0)})`}
            </span>
            <span>{fmtPrice(cartTotal)}</span>
          </button>
        </div>
      )}
    </div>
  );
}
