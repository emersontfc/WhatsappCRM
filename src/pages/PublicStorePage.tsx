import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Instagram,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";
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
  cover_image_url?: string | null;
  opening_hours_text?: string | null;
  open_hour?: number | null;
  close_hour?: number | null;
  instagram_url?: string | null;
  tiktok_url?: string | null;
  maps_url?: string | null;
}

function getMaputoOpenStatus(openHour?: number | null, closeHour?: number | null): "open" | "closed" | null {
  if (openHour === null || openHour === undefined || closeHour === null || closeHour === undefined) return null;
  try {
    const hourStr = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Maputo",
      hour: "2-digit",
      hour12: false,
    }).format(new Date());
    const h = Number(hourStr);
    if (!Number.isFinite(h)) return null;
    if (openHour === closeHour) return "open";
    if (openHour < closeHour) return h >= openHour && h < closeHour ? "open" : "closed";
    return h >= openHour || h < closeHour ? "open" : "closed";
  } catch {
    return null;
  }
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
  const [cart, setCart] = useState<Record<string, number>>(() => {
    if (preview || !slug) return {};
    try {
      const raw = localStorage.getItem(`agentx_cart_${slug}`);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const [sortBy, setSortBy] = useState<"default" | "price_asc" | "price_desc" | "name_asc">("default");
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackInput, setTrackInput] = useState("");
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackData, setTrackData] = useState<{
    orderNumber: string;
    status: string;
    deliveryStage: string;
    totalAmount: number;
    currency: string;
    updatedAt: string;
    items: Array<{ name: string; quantity: number }>;
    timeline: Array<{ step: string; label: string; at: string }>;
  } | null>(null);

  useEffect(() => {
    if (preview || !slug) return;
    try {
      localStorage.setItem(`agentx_cart_${slug}`, JSON.stringify(cart));
    } catch {}
  }, [cart, slug, preview]);

  const fetchOrderTrack = async (rawOrderNumber: string) => {
    const num = rawOrderNumber.trim().toUpperCase();
    if (!num || !slug) return;
    setTrackLoading(true);
    setTrackError(null);
    setTrackData(null);
    try {
      const res = await fetch(
        resolveApiUrl(`/api/public/pages/${encodeURIComponent(slug)}/orders/${encodeURIComponent(num)}`)
      );
      const json = await res.json();
      if (!res.ok || !json?.success || !json?.data) {
        setTrackError(json?.error || "Pedido não encontrado.");
        return;
      }
      setTrackData(json.data);
    } catch {
      setTrackError("Não foi possível consultar o estado do pedido.");
    } finally {
      setTrackLoading(false);
    }
  };

  useEffect(() => {
    if (preview || !slug) return;
    const params = new URLSearchParams(window.location.search);
    const num = params.get("pedido")?.trim();
    if (num) {
      setTrackInput(num.toUpperCase());
      setTrackOpen(true);
      void fetchOrderTrack(num);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, preview]);

  const handleShareStore = async () => {
    const shareUrl = window.location.href;
    const title = store?.display_name || "Loja Online";
    try {
      if (navigator.share) {
        await navigator.share({ title, text: store?.tagline || title, url: shareUrl });
        return;
      }
    } catch {
      // Fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copiado para partilhar!");
    } catch {
      toast.info(shareUrl);
    }
  };
  const [singleQty, setSingleQty] = useState(1);
  const [ordering, setOrdering] = useState(false);
  const [previewProduct, setPreviewProduct] = useState<PublicProduct | null>(null);

  // Mini-checkout drawer state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutItems, setCheckoutItems] = useState<Array<{ product: PublicProduct; qty: number }> | null>(null);
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [deliveryType, setDeliveryType] = useState<"delivery" | "pickup">("delivery");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"mpesa" | "emola" | "cash">("mpesa");
  const [orderNote, setOrderNote] = useState("");
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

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
        // Update page title dynamically
        if (json.data.store?.display_name) {
          document.title = json.data.product?.name
            ? `${json.data.product.name} · ${json.data.store.display_name}`
            : `${json.data.store.display_name} — Loja Online`;
        }
        // Track view event only on real public visits
        if (!preview && json.data.store?.slug) {
          void fetch(resolveApiUrl(`/api/public/pages/${encodeURIComponent(json.data.store.slug)}/event`), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              event_type: "view",
              product_id: json.data.product?.id || null,
            }),
          }).catch(() => {});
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
    const list = products.filter((p) => {
      const catOk = activeCategory === "Todas" || (p.category || "Geral") === activeCategory;
      const qOk = !term || p.name.toLowerCase().includes(term) || p.description.toLowerCase().includes(term);
      return catOk && qOk;
    });
    if (sortBy === "price_asc") return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === "price_desc") return [...list].sort((a, b) => b.price - a.price);
    if (sortBy === "name_asc") return [...list].sort((a, b) => a.name.localeCompare(b.name, "pt"));
    return list;
  }, [products, query, activeCategory, sortBy]);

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

  const openCheckoutWith = (items?: Array<{ product: PublicProduct; qty: number }>) => {
    setCheckoutError(null);
    if (store) {
      if (store.accepts_mpesa) setPaymentMethod("mpesa");
      else if (store.accepts_emola) setPaymentMethod("emola");
      else setPaymentMethod("cash");
    }
    setCheckoutItems(items ?? null);
    setCheckoutOpen(true);
  };

  const trackWhatsappClick = (productId?: string | null) => {
    if (preview || !store?.slug) return;
    void fetch(resolveApiUrl(`/api/public/pages/${encodeURIComponent(store.slug)}/event`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_type: "whatsapp_click", product_id: productId || null }),
    }).catch(() => {});
  };

  const activeCheckoutLines = checkoutItems ?? cartItems;
  const activeCheckoutTotal = activeCheckoutLines.reduce((sum, it) => sum + it.product.price * it.qty, 0);

  const submitOrderToWhatsApp = async (
    items: Array<{ product_id: string; quantity: number }>,
    extra?: {
      customer_name?: string;
      customer_phone?: string;
      delivery_type?: "delivery" | "pickup";
      delivery_address?: string;
      payment_method?: "mpesa" | "emola" | "cash";
      note?: string;
    }
  ) => {
    if (!store || !items.length || ordering) return;
    if (preview) {
      setCheckoutOpen(false);
      alert("Modo pré-visualização: publica a loja em AgentX Pages para ativar os pedidos reais pelo WhatsApp.");
      return;
    }
    setOrdering(true);
    setCheckoutError(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/public/pages/${encodeURIComponent(store.slug)}/orders`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, ...(extra ?? {}) }),
      });
      const json = await res.json();
      if (json?.success && json.data?.whatsapp_url) {
        trackWhatsappClick(items.length === 1 ? items[0].product_id : null);
        window.open(json.data.whatsapp_url, "_blank", "noopener,noreferrer");
        if (!checkoutItems) setCart({});
        setCheckoutOpen(false);
        return;
      }
      if (!json?.success && json?.error) {
        setCheckoutError(json.error);
        return;
      }
      // Fallback direct wa.me link if order endpoint fails
      if (store.whatsapp_phone) {
        const clean = store.whatsapp_phone.replace(/\D/g, "");
        trackWhatsappClick(items.length === 1 ? items[0].product_id : null);
        window.open(`https://wa.me/${clean}`, "_blank", "noopener,noreferrer");
        setCheckoutOpen(false);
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

  const checkoutModal = checkoutOpen && store && (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => !ordering && setCheckoutOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white/95 backdrop-blur-md border-b border-slate-100 px-5 py-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-slate-900">Finalizar Pedido</h3>
            <p className="text-[11px] text-slate-500">Envia o resumo pronto para o WhatsApp de {store.display_name}.</p>
          </div>
          <button
            type="button"
            onClick={() => setCheckoutOpen(false)}
            className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 hover:bg-slate-200"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Cart items summary */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 divide-y divide-slate-200/70">
            {activeCheckoutLines.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 text-center">O teu carrinho está vazio.</p>
            ) : (
              activeCheckoutLines.map((it) => (
                <div key={it.product.id} className="p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{it.product.name}</p>
                    <p className="text-[11px] font-semibold text-slate-500">
                      {it.qty}x {fmtPrice(it.product.price, it.product.currency)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!checkoutItems && (
                      <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => removeOne(it.product.id)}
                          className="h-6 w-6 rounded flex items-center justify-center hover:bg-slate-100"
                        >
                          {it.qty === 1 ? <Trash2 size={11} className="text-rose-500" /> : <Minus size={11} />}
                        </button>
                        <span className="w-4 text-center text-[11px] font-black">{it.qty}</span>
                        <button
                          type="button"
                          onClick={() => addOne(it.product.id)}
                          className="h-6 w-6 rounded flex items-center justify-center text-white"
                          style={{ backgroundColor: theme }}
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                    )}
                    <span className="text-xs font-black text-slate-900 w-20 text-right">
                      {fmtPrice(it.product.price * it.qty, it.product.currency)}
                    </span>
                  </div>
                </div>
              ))
            )}
            <div className="p-3 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600">Total estimado</span>
              <span className="text-base font-black" style={{ color: theme }}>
                {fmtPrice(activeCheckoutTotal)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 block">O teu nome</label>
              <input
                type="text"
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                placeholder="Ex.: Carlos M."
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 block">Telefone (opcional)</label>
              <input
                type="tel"
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                placeholder="Ex.: 84 123 4567"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-600 block">Como queres receber?</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDeliveryType("delivery")}
                className={`h-10 rounded-xl border text-xs font-bold transition-all ${
                  deliveryType === "delivery"
                    ? "text-white border-transparent shadow-sm"
                    : "bg-white border-slate-200 text-slate-700"
                }`}
                style={deliveryType === "delivery" ? { backgroundColor: theme } : undefined}
              >
                Entrega ao domicílio
              </button>
              <button
                type="button"
                onClick={() => setDeliveryType("pickup")}
                className={`h-10 rounded-xl border text-xs font-bold transition-all ${
                  deliveryType === "pickup"
                    ? "text-white border-transparent shadow-sm"
                    : "bg-white border-slate-200 text-slate-700"
                }`}
                style={deliveryType === "pickup" ? { backgroundColor: theme } : undefined}
              >
                Levantar na loja
              </button>
            </div>
          </div>

          {deliveryType === "delivery" && (
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600 block">Bairro / endereço de entrega</label>
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Ex.: Polana, Av. Julius Nyerere"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          )}

          {paymentBadges.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-600 block">Método de pagamento preferido</label>
              <div className="flex flex-wrap gap-2">
                {store.accepts_mpesa && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("mpesa")}
                    className={`h-9 px-3.5 rounded-xl border text-xs font-bold ${
                      paymentMethod === "mpesa" ? "border-slate-900 bg-slate-900 text-white" : "bg-white border-slate-200 text-slate-700"
                    }`}
                  >
                    M-Pesa
                  </button>
                )}
                {store.accepts_emola && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("emola")}
                    className={`h-9 px-3.5 rounded-xl border text-xs font-bold ${
                      paymentMethod === "emola" ? "border-slate-900 bg-slate-900 text-white" : "bg-white border-slate-200 text-slate-700"
                    }`}
                  >
                    e-Mola
                  </button>
                )}
                {store.accepts_cash && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("cash")}
                    className={`h-9 px-3.5 rounded-xl border text-xs font-bold ${
                      paymentMethod === "cash" ? "border-slate-900 bg-slate-900 text-white" : "bg-white border-slate-200 text-slate-700"
                    }`}
                  >
                    Dinheiro
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 block">Observação (opcional)</label>
            <input
              type="text"
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              placeholder="Ex.: Cor preta, entregar depois das 15h"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {checkoutError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {checkoutError}
            </div>
          )}

          <button
            type="button"
            disabled={ordering || activeCheckoutLines.length === 0}
            onClick={() =>
              void submitOrderToWhatsApp(
                activeCheckoutLines.map((it) => ({ product_id: it.product.id, quantity: it.qty })),
                {
                  customer_name: custName,
                  customer_phone: custPhone,
                  delivery_type: deliveryType,
                  delivery_address: deliveryAddress,
                  payment_method: paymentMethod,
                  note: orderNote,
                }
              )
            }
            className="w-full h-13 rounded-2xl text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
            style={{ backgroundColor: theme }}
          >
            <MessageCircle size={18} />
            {ordering ? "A preparar pedido..." : `Enviar pedido no WhatsApp · ${fmtPrice(activeCheckoutTotal)}`}
          </button>
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // PÁGINA INDIVIDUAL DO PRODUTO (/loja/:slug/:productSlug ou preview)
  // =========================================================================
  const activeProduct = productSlug ? singleProduct : previewProduct;
  if (activeProduct) {
    const img = normalizeImage(activeProduct.image_url);
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-white pb-28">
        {preview && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-bold text-amber-900">
            Modo Pré-visualização (Rascunho) — página de produto.
          </div>
        )}
        <header className="bg-white/80 backdrop-blur-xl border-b border-slate-200/80 sticky top-0 z-20">
          <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
            {preview ? (
              <button
                type="button"
                onClick={() => setPreviewProduct(null)}
                className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 hover:text-slate-950 transition-colors"
              >
                <span className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center">
                  <ArrowLeft size={15} />
                </span>
                <span className="truncate">{store.display_name}</span>
              </button>
            ) : (
              <Link
                to={`/loja/${store.slug}`}
                className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 hover:text-slate-950 transition-colors"
              >
                <span className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center">
                  <ArrowLeft size={15} />
                </span>
                <span className="truncate">{store.display_name}</span>
              </Link>
            )}
            <StockBadge p={activeProduct} />
          </div>
        </header>

        <main className="max-w-5xl mx-auto p-4 sm:p-8 space-y-8">
          <div className="bg-white rounded-[2rem] border border-slate-200/80 overflow-hidden shadow-xl shadow-slate-900/5 grid grid-cols-1 lg:grid-cols-2">
            <div className="relative bg-slate-100 min-h-[300px] lg:min-h-[480px]">
              {img ? (
                <img src={img} alt={activeProduct.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-300">
                  <ShoppingBag size={56} strokeWidth={1.5} />
                  <span className="text-xs font-semibold text-slate-400">Sem imagem</span>
                </div>
              )}
              <div className="absolute top-4 left-4">
                <StockBadge p={activeProduct} />
              </div>
            </div>

            <div className="p-6 sm:p-10 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full text-white"
                    style={{ backgroundColor: theme }}
                  >
                    {activeProduct.category || "Destaque"}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-950 leading-tight">
                  {activeProduct.headline || activeProduct.name}
                </h1>
                {(activeProduct.subheadline || activeProduct.description) && (
                  <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                    {activeProduct.subheadline || activeProduct.description}
                  </p>
                )}

                <div className="flex items-center justify-between border-y border-slate-100 py-5 gap-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Preço</p>
                    <span className="text-3xl sm:text-4xl font-black tracking-tight" style={{ color: theme }}>
                      {fmtPrice(activeProduct.price, activeProduct.currency)}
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

                {activeProduct.benefits.length > 0 && (
                  <ul className="space-y-2.5">
                    {activeProduct.benefits.map((b, idx) => (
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
                  disabled={!activeProduct.in_stock || ordering}
                  onClick={() => openCheckoutWith([{ product: activeProduct, qty: singleQty }])}
                  className="w-full h-14 rounded-2xl text-white font-black text-base flex items-center justify-center gap-2.5 shadow-xl shadow-slate-900/15 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                  style={{ backgroundColor: theme }}
                >
                  <MessageCircle size={20} />
                  {!activeProduct.in_stock
                    ? "Produto esgotado"
                    : `${activeProduct.cta_label || "Comprar agora no WhatsApp"} · ${fmtPrice(activeProduct.price * singleQty, activeProduct.currency)}`}
                </button>
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-400">
            Criado com <strong className="text-slate-600">AgentX Pages</strong>
          </p>
        </main>
        {checkoutModal}
      </div>
    );
  }

  // =========================================================================
  // LOJA PÚBLICA (/loja/:slug) — Templates: store | offer | menu
  // =========================================================================
  const heroProduct = products[0] || null;
  const whatsappClean = (store.whatsapp_phone || "").replace(/\D/g, "");
  const openStatus = getMaputoOpenStatus(store.open_hour, store.close_hour);
  const coverImg = normalizeImage(store.cover_image_url || null);

  return (
    <div className="min-h-screen bg-slate-50 pb-32">
      {preview && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-bold text-amber-900 sticky top-0 z-30">
          Modo Pré-visualização (Rascunho) — apenas tu vês esta página antes de publicar.
        </div>
      )}

      {/* Premium Gradient Hero Header (+ optional cover image) */}
      <header
        className="relative overflow-hidden text-white"
        style={{
          background: `linear-gradient(135deg, ${theme} 0%, #0f172a 125%)`,
        }}
      >
        {coverImg && (
          <>
            <img
              src={coverImg}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: `linear-gradient(135deg, ${theme}CC 0%, rgba(15,23,42,0.88) 100%)`,
              }}
            />
          </>
        )}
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
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-[10px] font-bold uppercase tracking-wider">
                  <ShieldCheck size={12} className="text-emerald-200" />
                  Loja verificada · AgentX
                </div>
                {openStatus && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      openStatus === "open"
                        ? "bg-emerald-500/90 text-white"
                        : "bg-slate-900/70 text-slate-200 border border-white/20"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        openStatus === "open" ? "bg-emerald-200 animate-pulse" : "bg-slate-400"
                      }`}
                    />
                    {openStatus === "open" ? "Aberto agora" : "Fechado"}
                  </span>
                )}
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
                {store.opening_hours_text && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-black/20 backdrop-blur-sm border border-white/10">
                    <Clock size={12} /> {store.opening_hours_text}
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
              {(store.instagram_url || store.tiktok_url || store.maps_url) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {store.instagram_url && (
                    <a
                      href={store.instagram_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 transition-colors"
                    >
                      <Instagram size={12} /> Instagram
                    </a>
                  )}
                  {store.tiktok_url && (
                    <a
                      href={store.tiktok_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 transition-colors"
                    >
                      TikTok
                    </a>
                  )}
                  {store.maps_url && (
                    <a
                      href={store.maps_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 transition-colors"
                    >
                      <Navigation size={11} /> Mapa
                    </a>
                  )}
                </div>
              )}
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
                onClick={() => openCheckoutWith([{ product: heroProduct, qty: 1 }])}
                className="w-full h-14 rounded-2xl text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-slate-900/15 transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                style={{ backgroundColor: theme }}
              >
                <MessageCircle size={19} />
                {heroProduct.cta_label || "Comprar agora no WhatsApp"}
              </button>
            </div>
          </div>
        )}

        {/* Search, Sort, Track & Share */}
        {products.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="text"
                  placeholder="Pesquisar produto..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full h-11 pl-10 pr-4 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  aria-label="Ordenar produtos"
                  className="h-11 px-3 rounded-2xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 flex-1 sm:flex-none"
                >
                  <option value="default">Ordenar</option>
                  <option value="price_asc">Menor preço</option>
                  <option value="price_desc">Maior preço</option>
                  <option value="name_asc">A–Z</option>
                </select>
                {!preview && (
                  <button
                    type="button"
                    onClick={() => setTrackOpen(true)}
                    className="h-11 px-3 rounded-2xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0"
                    title="Rastrear pedido"
                  >
                    <Truck size={15} className="text-emerald-600" />
                    <span className="hidden sm:inline">Rastrear</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleShareStore()}
                  className="h-11 w-11 rounded-2xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center shrink-0"
                  title="Partilhar loja"
                  aria-label="Partilhar loja"
                >
                  <Share2 size={15} />
                </button>
              </div>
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
                            <button
                              type="button"
                              onClick={() => {
                                setSingleQty(1);
                                setPreviewProduct(p);
                              }}
                              className="text-sm font-bold text-slate-900 hover:underline line-clamp-1 text-left"
                            >
                              {p.name}
                            </button>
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
                    <button
                      type="button"
                      onClick={() => {
                        setSingleQty(1);
                        setPreviewProduct(p);
                      }}
                      className="block relative text-left"
                    >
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
                    </button>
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
                        <button
                          type="button"
                          onClick={() => {
                            setSingleQty(1);
                            setPreviewProduct(p);
                          }}
                          className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 hover:underline text-left"
                        >
                          {p.name}
                        </button>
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
            onClick={() => openCheckoutWith()}
            className="w-full max-w-md h-15 px-5 rounded-2xl text-white font-black text-sm shadow-2xl shadow-slate-900/30 flex items-center justify-between gap-3 transition-transform active:scale-[0.99] ring-1 ring-white/20"
            style={{ backgroundColor: theme }}
          >
            <span className="flex items-center gap-2.5">
              <span className="h-7 min-w-[28px] px-1.5 rounded-xl bg-white/20 flex items-center justify-center text-xs font-black">
                {cartItems.reduce((a, b) => a + b.qty, 0)}
              </span>
              <MessageCircle size={18} />
              Finalizar pedido
            </span>
            <span className="text-base font-black">{fmtPrice(cartTotal)}</span>
          </button>
        </div>
      )}
      {checkoutModal}

      {trackOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setTrackOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Truck size={18} style={{ color: theme }} /> Rastrear pedido
                </h3>
                <p className="text-xs text-slate-500">Insere o código do pedido (ex.: WEB-A1B2C3).</p>
              </div>
              <button type="button" onClick={() => setTrackOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchOrderTrack(trackInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={trackInput}
                onChange={(e) => setTrackInput(e.target.value.toUpperCase())}
                placeholder="Ex.: WEB-A1B2C3"
                className="flex-1 h-11 px-3.5 rounded-xl border border-slate-200 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="submit"
                disabled={trackLoading || !trackInput.trim()}
                className="h-11 px-4 rounded-xl text-white font-bold text-xs disabled:opacity-50"
                style={{ backgroundColor: theme }}
              >
                {trackLoading ? "A ver…" : "Ver"}
              </button>
            </form>
            {trackError && <p className="text-xs font-semibold text-rose-600">{trackError}</p>}
            {trackData && (
              <div className="space-y-3 rounded-2xl bg-slate-50 border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-black text-sm text-slate-900">{trackData.orderNumber}</span>
                  <span
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold text-white"
                    style={{ backgroundColor: theme }}
                  >
                    {trackData.deliveryStage === "delivered"
                      ? "Entregue"
                      : trackData.deliveryStage === "in_transit"
                        ? "Em transporte (delivery)"
                        : trackData.deliveryStage === "ready_for_pickup"
                          ? "Pronto p/ levantamento"
                          : trackData.deliveryStage === "preparing"
                            ? "A preparar"
                            : trackData.deliveryStage === "paid"
                              ? "Pago"
                              : trackData.deliveryStage === "cancelled"
                                ? "Cancelado"
                                : "Pedido recebido"}
                  </span>
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  {trackData.items.map((it, i) => (
                    <div key={i}>• {it.quantity}x {it.name}</div>
                  ))}
                </div>
                <div className="text-sm font-black text-slate-900 border-t border-slate-200 pt-2">
                  Total: {trackData.totalAmount.toLocaleString("pt-MZ")} {trackData.currency}
                </div>
                {trackData.timeline.length > 0 && (
                  <div className="border-t border-slate-200 pt-2 space-y-1.5">
                    {trackData.timeline.map((ev, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-800">{ev.label}</span>
                        <span>{new Date(ev.at).toLocaleString("pt-MZ", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
