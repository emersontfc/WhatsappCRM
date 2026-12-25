import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  CheckCircle2,
  AlertTriangle,
  Banknote,
  Smartphone,
  CreditCard,
  Building2,
  RefreshCw,
  Receipt,
  ArrowRight,
  Package,
  FileDown,
  Printer,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { usePlanAccess } from "../lib/usePlanAccess";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../components/ui/Card";

interface PosProduct {
  id: string;
  name: string;
  sku?: string | null;
  category?: string | null;
  price: number;
  currency?: string;
  stock: number;
  min_stock?: number;
  track_stock?: boolean;
  image_url?: string | null;
}

interface PosSaleHistoryRow {
  id: string;
  order_number: string;
  total_amount: number;
  currency?: string;
  payment_method: string;
  payment_status: string;
  pos_note?: string | null;
  created_at: string;
  order_items?: Array<{
    id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }>;
}

interface SaleConfirmation {
  order_id: string;
  order_number: string;
  product_name: string;
  quantity: number;
  total_amount: number;
  payment_method: string;
  previous_stock: number;
  new_stock: number;
  currency: string;
}

const PAYMENT_METHODS = [
  { id: "cash", label: "Dinheiro", icon: Banknote },
  { id: "mpesa", label: "M-Pesa", icon: Smartphone },
  { id: "emola", label: "e-Mola", icon: Smartphone },
  { id: "card", label: "Cartão", icon: CreditCard },
  { id: "transfer", label: "Transferência", icon: Building2 },
] as const;

const METHOD_LABEL: Record<string, string> = {
  cash: "Dinheiro",
  mpesa: "M-Pesa",
  emola: "e-Mola",
  card: "Cartão",
  transfer: "Transferência",
  other: "Outro",
};

function formatMT(value: number, currency = "MT") {
  return `${Number(value || 0).toLocaleString("pt-MZ", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

function formatTimeMZ(iso: string) {
  try {
    return new Intl.DateTimeFormat("pt-MZ", {
      timeZone: "Africa/Maputo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function Pos() {
  const { hasFeature, loading: planLoading } = usePlanAccess();
  const hasPosAccess = hasFeature("pos");
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [recentSales, setRecentSales] = useState<PosSaleHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<string>("cash");
  const [posNote, setPosNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<SaleConfirmation | null>(null);
  const [sendingReceiptId, setSendingReceiptId] = useState<string | null>(null);

  const openReceiptPdf = async (orderId: string, format: "a4" | "thermal" = "a4") => {
    try {
      const blob = await apiFetch(`/api/receipts/${encodeURIComponent(orderId)}/pdf?format=${format}`, {
        responseType: "blob",
      });
      if (!(blob instanceof Blob)) throw new Error("PDF inválido");
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível abrir o recibo PDF.");
    }
  };

  const sendReceiptWhatsApp = async (orderId: string, format: "a4" | "thermal" = "a4") => {
    const phone = window.prompt("Indica o número de WhatsApp do cliente (ex.: 258841234567):");
    if (!phone || !phone.trim()) return;
    setSendingReceiptId(orderId);
    try {
      const res = await apiFetch(`/api/receipts/${encodeURIComponent(orderId)}/send`, {
        method: "POST",
        body: JSON.stringify({ phone: phone.trim(), format }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao enviar recibo.");
      toast.success(`Recibo enviado no WhatsApp para ${res.sentTo}!`);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar o recibo pelo WhatsApp.");
    } finally {
      setSendingReceiptId(null);
    }
  };

  async function loadData() {
    setLoading(true);
    try {
      const [prodJson, salesJson] = await Promise.all([
        apiFetch("/api/commerce/products"),
        apiFetch("/api/pos/sales?limit=15").catch(() => ({ success: false, data: [] })),
      ]);
      if (prodJson?.success) setProducts(prodJson.data ?? []);
      if (salesJson?.success) setRecentSales(salesJson.data ?? []);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível carregar os produtos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!hasPosAccess) return;
    void loadData();
  }, [hasPosAccess]);

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        (p.sku || "").toLowerCase().includes(term) ||
        (p.category || "").toLowerCase().includes(term)
    );
  }, [products, query]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedId) ?? null,
    [products, selectedId]
  );

  const selectProduct = (p: PosProduct) => {
    const tracks = p.track_stock !== false;
    if (tracks && Number(p.stock) <= 0) {
      toast.error(`"${p.name}" está sem stock disponível.`);
      return;
    }
    setSelectedId(p.id);
    setQuantity(1);
    setConfirmation(null);
  };

  const handleRegisterSale = async () => {
    if (!selectedProduct || submitting) return;
    const tracks = selectedProduct.track_stock !== false;
    if (tracks && quantity > Number(selectedProduct.stock)) {
      toast.error(`Stock insuficiente. Disponível: ${selectedProduct.stock} un.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch("/api/pos/sales", {
        method: "POST",
        body: JSON.stringify({
          product_id: selectedProduct.id,
          quantity,
          payment_method: paymentMethod,
          pos_note: posNote.trim() || undefined,
          allow_negative: false,
        }),
      });
      if (!res?.success || !res?.data) {
        throw new Error(res?.error || "Não foi possível registar a venda.");
      }

      const d = res.data;
      const newStock = Number(d.new_stock ?? selectedProduct.stock - quantity);
      setProducts((prev) =>
        prev.map((p) => (p.id === selectedProduct.id ? { ...p, stock: newStock } : p))
      );

      setConfirmation({
        order_id: String(d.order_id || ""),
        order_number: d.order_number,
        product_name: selectedProduct.name,
        quantity: Number(d.quantity ?? quantity),
        total_amount: Number(d.total_amount ?? selectedProduct.price * quantity),
        payment_method: d.payment_method ?? paymentMethod,
        previous_stock: Number(d.previous_stock ?? selectedProduct.stock),
        new_stock: newStock,
        currency: selectedProduct.currency || "MT",
      });

      setQuantity(1);
      setPosNote("");
      toast.success(`Venda ${d.order_number} registada!`);

      // Refresh recent sales list
      void apiFetch("/api/pos/sales?limit=15")
        .then((s) => s?.success && setRecentSales(s.data ?? []))
        .catch(() => {});
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registar venda de balcão.");
    } finally {
      setSubmitting(false);
    }
  };

  const totalPreview = selectedProduct
    ? Number(selectedProduct.price || 0) * quantity
    : 0;

  if (!planLoading && !hasPosAccess) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4">
        <Card className="border-emerald-200 bg-white shadow-sm">
          <CardContent className="p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <ShoppingBag size={28} />
            </div>
            <div className="space-y-2">
              <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Add-on · 390 MT/mês
              </span>
              <h1 className="text-2xl font-black text-slate-900">
                PDV / Balcão &amp; Stock Inteligente
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Regista vendas presenciais no balcão (Dinheiro, M-Pesa, e-Mola, Cartão e Transferência) com baixa automática de stock, alertas de rutura e relatórios diários unificados com o WhatsApp.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <Link
                to="/plans"
                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm"
              >
                Ativar Add-on em Planos
                <ArrowRight size={16} />
              </Link>
              <Link
                to="/orders?tab=products"
                className="inline-flex items-center justify-center w-full sm:w-auto h-11 px-5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Ver catálogo
              </Link>
            </div>
            <p className="text-xs text-slate-400">
              Incluído gratuitamente no plano <strong>Enterprise</strong>.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-24">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2.5">
            <ShoppingBag className="text-emerald-600" size={26} />
            PDV / Balcão
          </h1>
          <p className="text-sm text-slate-500">
            Regista vendas presenciais em segundos com baixa automática de stock.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading} className="rounded-xl">
            <RefreshCw size={15} className={`mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Link
            to="/orders?tab=products"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Package size={15} />
            Gerir Stock
          </Link>
        </div>
      </div>

      {/* Confirmation Banner */}
      {confirmation && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="text-emerald-600 shrink-0 mt-0.5" size={22} />
            <div>
              <p className="text-sm font-bold text-emerald-900">
                Venda {confirmation.order_number} confirmada (Pago · {METHOD_LABEL[confirmation.payment_method] || confirmation.payment_method})
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">
                {confirmation.quantity}× {confirmation.product_name} ·{" "}
                <strong>{formatMT(confirmation.total_amount, confirmation.currency)}</strong> ·{" "}
                Stock atualizado: {confirmation.previous_stock} →{" "}
                <strong>{confirmation.new_stock} un</strong>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {confirmation.order_id && (
              <>
                <Button
                  size="sm"
                  onClick={() => void openReceiptPdf(confirmation.order_id, "a4")}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <FileDown size={14} className="mr-1.5" />
                  Recibo PDF
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void openReceiptPdf(confirmation.order_id, "thermal")}
                  className="rounded-xl border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                >
                  <Printer size={14} className="mr-1.5" />
                  Talão 80mm
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void sendReceiptWhatsApp(confirmation.order_id, "a4")}
                  disabled={sendingReceiptId === confirmation.order_id}
                  className="rounded-xl border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                >
                  <Send size={14} className="mr-1.5" />
                  WhatsApp
                </Button>
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmation(null)}
              className="rounded-xl border-emerald-300 text-emerald-800 hover:bg-emerald-100"
            >
              Fechar
            </Button>
          </div>
        </div>
      )}

      {/* Main Layout: Product Grid + Checkout Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Search & Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <Input
              placeholder="Pesquisar produto, SKU ou categoria..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-10 h-12 rounded-2xl bg-white border-slate-200"
            />
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-32 rounded-2xl bg-white border border-slate-200 animate-pulse" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <Card className="border-slate-200 bg-white">
              <CardContent className="py-12 text-center space-y-2">
                <Package className="mx-auto text-slate-300" size={32} />
                <p className="text-sm font-semibold text-slate-700">Nenhum produto encontrado.</p>
                <Link
                  to="/orders?tab=products"
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 hover:underline"
                >
                  Adicionar produtos no catálogo <ArrowRight size={13} />
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filteredProducts.map((p) => {
                const tracks = p.track_stock !== false;
                const stock = Number(p.stock ?? 0);
                const minStock = Number(p.min_stock ?? 0);
                const outOfStock = tracks && stock <= 0;
                const isLow = tracks && stock > 0 && stock <= minStock;
                const active = selectedId === p.id;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectProduct(p)}
                    disabled={outOfStock}
                    className={`text-left rounded-2xl border p-3.5 transition-all flex flex-col justify-between min-h-[126px] ${
                      outOfStock
                        ? "bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed"
                        : active
                          ? "bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm"
                          : "bg-white border-slate-200 hover:border-emerald-300 hover:shadow-xs"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                          {p.name}
                        </p>
                      </div>
                      {(p.sku || p.category) && (
                        <p className="text-[11px] text-slate-400 truncate">
                          {[p.sku, p.category].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 flex items-end justify-between gap-1.5">
                      <span className="text-base font-black text-slate-900">
                        {formatMT(p.price, p.currency || "MT")}
                      </span>
                      {tracks ? (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                            outOfStock
                              ? "bg-rose-100 text-rose-700"
                              : isLow
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {(isLow || outOfStock) && <AlertTriangle size={10} />}
                          {outOfStock ? "Esgotado" : `${stock} un`}
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          Livre
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Checkout Card */}
        <div className="lg:col-span-5 xl:col-span-4">
          <Card className="border-slate-200 bg-white lg:sticky lg:top-20 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100">
              <CardTitle className="text-base text-slate-900">Checkout de Balcão</CardTitle>
              <CardDescription>
                {selectedProduct
                  ? `Selecionado: ${selectedProduct.name}`
                  : "Toca num produto ao lado para iniciar."}
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5 space-y-5">
              {selectedProduct ? (
                <>
                  {/* Quantity */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-semibold text-slate-600">
                      <span>Quantidade</span>
                      {selectedProduct.track_stock !== false && (
                        <span>Disponível: {selectedProduct.stock} un</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11 w-11 rounded-xl p-0"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      >
                        <Minus size={18} />
                      </Button>
                      <Input
                        type="number"
                        min={1}
                        max={selectedProduct.track_stock !== false ? Math.max(1, selectedProduct.stock) : 9999}
                        value={quantity}
                        onChange={(e) => {
                          const v = Math.max(1, parseInt(e.target.value, 10) || 1);
                          const max = selectedProduct.track_stock !== false ? selectedProduct.stock : 9999;
                          setQuantity(Math.min(v, Math.max(1, max)));
                        }}
                        className="h-11 text-center text-lg font-black rounded-xl"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-11 w-11 rounded-xl p-0"
                        onClick={() =>
                          setQuantity((q) => {
                            const max = selectedProduct.track_stock !== false ? selectedProduct.stock : 9999;
                            return Math.min(max, q + 1);
                          })
                        }
                      >
                        <Plus size={18} />
                      </Button>
                    </div>
                  </div>

                  {/* Payment method buttons */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-600 block">
                      Método de pagamento
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {PAYMENT_METHODS.map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setPaymentMethod(id)}
                          className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                            paymentMethod === id
                              ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <Icon size={16} />
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Note */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 block">
                      Nota (opcional)
                    </label>
                    <Input
                      placeholder="Ex.: Nome do cliente, troco, balcão..."
                      value={posNote}
                      onChange={(e) => setPosNote(e.target.value)}
                      className="rounded-xl"
                    />
                  </div>

                  {/* Total & CTA */}
                  <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span>
                        {quantity}× {formatMT(selectedProduct.price, selectedProduct.currency || "MT")}
                      </span>
                      <span>Pago na hora</span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Total
                      </span>
                      <span className="text-2xl font-black text-emerald-400">
                        {formatMT(totalPreview, selectedProduct.currency || "MT")}
                      </span>
                    </div>
                    <Button
                      type="button"
                      onClick={handleRegisterSale}
                      disabled={submitting}
                      className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm"
                    >
                      {submitting ? "A registar..." : "Registar Venda (Pago)"}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center space-y-2 text-slate-400">
                  <ShoppingBag className="mx-auto text-slate-300" size={32} />
                  <p className="text-sm font-medium text-slate-500">
                    Escolhe um produto na grelha para começar a venda.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Recent POS Sales */}
      <Card className="border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2 text-slate-900">
            <Receipt size={18} className="text-emerald-600" />
            Vendas recentes no balcão
          </CardTitle>
          <CardDescription>Últimas vendas registadas neste modo (hora de Maputo).</CardDescription>
        </CardHeader>
        <CardContent>
          {recentSales.length === 0 ? (
            <p className="text-sm text-slate-500 py-3">Ainda não registaste nenhuma venda de balcão.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentSales.map((s) => (
                <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">
                      {s.order_number}{" "}
                      <span className="text-xs font-medium text-slate-500">
                        · {formatTimeMZ(s.created_at)}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      {(s.order_items ?? []).map((i) => `${i.quantity}× ${i.product_name}`).join(", ") || "Venda presencial"}
                      {s.pos_note ? ` · ${s.pos_note}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {METHOD_LABEL[s.payment_method] || s.payment_method}
                    </span>
                    <span className="text-sm font-black text-emerald-700">
                      {formatMT(s.total_amount, s.currency || "MT")}
                    </span>
                    <button
                      type="button"
                      onClick={() => void openReceiptPdf(s.id, "a4")}
                      title="Recibo PDF (A4)"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-emerald-700 hover:border-emerald-300"
                    >
                      <FileDown size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void sendReceiptWhatsApp(s.id, "a4")}
                      disabled={sendingReceiptId === s.id}
                      title="Enviar recibo por WhatsApp"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-emerald-700 hover:border-emerald-300"
                    >
                      <Send size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
