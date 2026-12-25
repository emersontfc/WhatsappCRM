import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Boxes,
  History,
  Pencil,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";

interface StockSummaryProduct {
  id: string;
  name: string;
  sku?: string | null;
  category?: string | null;
  stock: number;
  min_stock: number;
  unit_cost: number | null;
  price: number;
  currency: string;
  track_stock: boolean;
  sold_last_30d: number;
  daily_velocity: number;
  days_until_stockout: number | null;
}

interface StockSummaryData {
  total_products: number;
  total_units: number;
  total_stock_value: number;
  low_stock_count: number;
  low_stock_products: StockSummaryProduct[];
  stockout_forecast: StockSummaryProduct[];
}

interface StockMovementRow {
  id: string;
  product_id: string;
  movement_type: string;
  quantity_delta: number;
  previous_stock: number;
  new_stock: number;
  unit_cost?: number | null;
  unit_price?: number | null;
  note?: string | null;
  created_at: string;
  products?: { name?: string; sku?: string | null } | null;
}

interface SmartStockPanelProps {
  products: Array<{
    id: string;
    name: string;
    stock: number;
    min_stock?: number;
    unit_cost?: number | null;
    sku?: string | null;
    track_stock?: boolean;
    currency?: string;
  }>;
  onStockChanged: () => void;
}

const MOVEMENT_LABELS: Record<string, { label: string; badge: string }> = {
  whatsapp_sale: { label: "Venda WhatsApp", badge: "bg-emerald-100 text-emerald-800" },
  pos_sale: { label: "Venda Balcão", badge: "bg-teal-100 text-teal-800" },
  restock: { label: "Reposição", badge: "bg-blue-100 text-blue-800" },
  shrinkage: { label: "Quebra / Perda", badge: "bg-rose-100 text-rose-700" },
  adjustment: { label: "Ajuste", badge: "bg-amber-100 text-amber-800" },
  return: { label: "Devolução", badge: "bg-slate-200 text-slate-700" },
};

function formatMT(val: number) {
  return `${Number(val || 0).toLocaleString("pt-MZ", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} MT`;
}

function formatDateMZ(iso: string) {
  try {
    return new Intl.DateTimeFormat("pt-MZ", {
      timeZone: "Africa/Maputo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function SmartStockPanel({ products, onStockChanged }: SmartStockPanelProps) {
  const [summary, setSummary] = useState<StockSummaryData | null>(null);
  const [loading, setLoading] = useState(false);

  // Adjust / Restock Modal
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustProductId, setAdjustProductId] = useState("");
  const [adjustType, setAdjustType] = useState<"restock" | "shrinkage" | "adjustment" | "return">("restock");
  const [adjustQty, setAdjustQty] = useState("10");
  const [adjustCost, setAdjustCost] = useState("");
  const [adjustNote, setAdjustNote] = useState("");
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Edit Smart Stock Config Modal (min_stock, unit_cost, sku, track_stock)
  const [editProduct, setEditProduct] = useState<SmartStockPanelProps["products"][number] | null>(null);
  const [editSku, setEditSku] = useState("");
  const [editMinStock, setEditMinStock] = useState("0");
  const [editUnitCost, setEditUnitCost] = useState("");
  const [editTrackStock, setEditTrackStock] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Movements History Modal
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyProductId, setHistoryProductId] = useState("");
  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const json = await apiFetch("/api/stock/summary");
      if (json?.success && json?.data) setSummary(json.data);
    } catch {
      // silent fallback if migration not yet visible
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, products.length]);

  const openAdjust = (productId?: string) => {
    setAdjustProductId(productId || products[0]?.id || "");
    setAdjustType("restock");
    setAdjustQty("10");
    setAdjustCost("");
    setAdjustNote("");
    setAdjustOpen(true);
  };

  const handleSaveAdjust = async () => {
    const qty = parseInt(adjustQty, 10);
    if (!adjustProductId || !Number.isInteger(qty) || qty === 0) {
      toast.error("Escolhe um produto e uma quantidade válida.");
      return;
    }
    setSavingAdjust(true);
    try {
      const json = await apiFetch("/api/stock/movements", {
        method: "POST",
        body: JSON.stringify({
          product_id: adjustProductId,
          movement_type: adjustType,
          quantity: qty,
          unit_cost: adjustCost.trim() ? Number(adjustCost) : undefined,
          note: adjustNote.trim() || undefined,
        }),
      });
      if (!json?.success) throw new Error(json?.error || "Erro ao registar movimento.");
      const p = json.data?.product;
      toast.success(
        `Stock atualizado: ${p?.name ?? "Produto"} (${p?.previous_stock} → ${p?.new_stock} un)`
      );
      setAdjustOpen(false);
      await loadSummary();
      onStockChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao ajustar stock.");
    } finally {
      setSavingAdjust(false);
    }
  };

  const openEditConfig = (p: SmartStockPanelProps["products"][number]) => {
    setEditProduct(p);
    setEditSku(p.sku || "");
    setEditMinStock(String(p.min_stock ?? 0));
    setEditUnitCost(p.unit_cost !== null && p.unit_cost !== undefined ? String(p.unit_cost) : "");
    setEditTrackStock(p.track_stock !== false);
  };

  const handleSaveEditConfig = async () => {
    if (!editProduct) return;
    setSavingEdit(true);
    try {
      const json = await apiFetch(`/api/commerce/products/${encodeURIComponent(editProduct.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          sku: editSku.trim() || null,
          min_stock: Math.max(0, parseInt(editMinStock, 10) || 0),
          unit_cost: editUnitCost.trim() === "" ? null : Number(editUnitCost),
          track_stock: editTrackStock,
        }),
      });
      if (!json?.success) throw new Error(json?.error || "Erro ao atualizar regras de stock.");
      toast.success("Configuração de stock guardada!");
      setEditProduct(null);
      await loadSummary();
      onStockChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao guardar regras de stock.");
    } finally {
      setSavingEdit(false);
    }
  };

  const openHistory = async (productId = "") => {
    setHistoryProductId(productId);
    setHistoryOpen(true);
    setLoadingHistory(true);
    try {
      const q = productId ? `?product_id=${encodeURIComponent(productId)}&limit=30` : "?limit=30";
      const json = await apiFetch(`/api/stock/movements${q}`);
      if (json?.success) setMovements(json.data ?? []);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível carregar o histórico.");
    } finally {
      setLoadingHistory(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Boxes size={17} className="text-emerald-600" />
            Stock Inteligente
          </h3>
          <p className="text-xs text-slate-500">
            Alertas de rutura, valor imobilizado e histórico de entradas/saídas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openAdjust()}
            className="rounded-xl border-emerald-200 text-emerald-700 hover:bg-emerald-50"
          >
            Repor / Ajustar Stock
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openHistory("")}
            className="rounded-xl"
          >
            <History size={14} className="mr-1.5" />
            Histórico
          </Button>
          <Link
            to="/pos"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            <ShoppingBag size={14} />
            Abrir PDV
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Valor imobilizado
            </p>
            <p className="text-lg font-black text-slate-900 mt-0.5">
              {formatMT(summary?.total_stock_value ?? 0)}
            </p>
          </div>
          <Wallet size={20} className="text-emerald-600" />
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Alertas de stock baixo
            </p>
            <p
              className={`text-lg font-black mt-0.5 ${
                (summary?.low_stock_count ?? 0) > 0 ? "text-amber-600" : "text-slate-900"
              }`}
            >
              {summary?.low_stock_count ?? 0}
            </p>
          </div>
          <AlertTriangle
            size={20}
            className={(summary?.low_stock_count ?? 0) > 0 ? "text-amber-500" : "text-slate-400"}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Unidades em stock
            </p>
            <p className="text-lg font-black text-slate-900 mt-0.5">
              {(summary?.total_units ?? 0).toLocaleString("pt-MZ")} un
            </p>
          </div>
          <button
            type="button"
            onClick={loadSummary}
            className="text-slate-400 hover:text-slate-700"
            title="Atualizar resumo"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Low Stock & Forecast Pills */}
      {summary && (summary.low_stock_products.length > 0 || summary.stockout_forecast.length > 0) && (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap gap-2">
            {summary.low_stock_products.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => openAdjust(item.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                <TrendingDown size={12} className="text-amber-600" />
                {item.name}: {item.stock} un (mín. {item.min_stock})
                {item.days_until_stockout !== null && (
                  <span className="text-amber-700">· dura ~{item.days_until_stockout} dias</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Quick Config Strip for Products */}
      {products.length > 0 && (
        <div className="pt-2 border-t border-slate-100 flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
            Regras de stock:
          </span>
          {products.slice(0, 8).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => openEditConfig(p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-emerald-300 shrink-0"
            >
              <Pencil size={11} className="text-slate-400" />
              {p.name}
            </button>
          ))}
        </div>
      )}

      {/* Adjust / Restock Modal */}
      {adjustOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => !savingAdjust && setAdjustOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Repor / Ajustar Stock</h3>
              <button type="button" onClick={() => setAdjustOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Produto</label>
                <select
                  value={adjustProductId}
                  onChange={(e) => setAdjustProductId(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.stock} un)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Tipo</label>
                  <select
                    value={adjustType}
                    onChange={(e) => setAdjustType(e.target.value as any)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"
                  >
                    <option value="restock">Reposição (+)</option>
                    <option value="return">Devolução (+)</option>
                    <option value="shrinkage">Quebra / Perda (-)</option>
                    <option value="adjustment">Ajuste (+/-)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Quantidade</label>
                  <Input
                    type="number"
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    placeholder="Ex.: 10"
                    className="rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  Custo unitário (MT, opcional)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  value={adjustCost}
                  onChange={(e) => setAdjustCost(e.target.value)}
                  placeholder="Atualiza o custo do produto se preenchido"
                  className="rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Nota (opcional)</label>
                <Input
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="Ex.: Fornecedor Maputo, fatura #123"
                  className="rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setAdjustOpen(false)} className="rounded-xl">
                Cancelar
              </Button>
              <Button
                onClick={handleSaveAdjust}
                disabled={savingAdjust}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {savingAdjust ? "A guardar..." : "Guardar movimento"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Product Smart Stock Modal */}
      {editProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => !savingEdit && setEditProduct(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Configurar stock — {editProduct.name}
              </h3>
              <button type="button" onClick={() => setEditProduct(null)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">SKU / Código</label>
                <Input
                  value={editSku}
                  onChange={(e) => setEditSku(e.target.value)}
                  placeholder="Ex.: IPH11-256"
                  className="rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Stock mínimo</label>
                  <Input
                    type="number"
                    min="0"
                    value={editMinStock}
                    onChange={(e) => setEditMinStock(e.target.value)}
                    className="rounded-xl"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 block mb-1">Custo unitário (MT)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editUnitCost}
                    onChange={(e) => setEditUnitCost(e.target.value)}
                    placeholder="Ex.: 8000"
                    className="rounded-xl"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editTrackStock}
                  onChange={(e) => setEditTrackStock(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                Controlar stock deste produto (impede vendas sem unidades)
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditProduct(null)} className="rounded-xl">
                Cancelar
              </Button>
              <Button
                onClick={handleSaveEditConfig}
                disabled={savingEdit}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {savingEdit ? "A guardar..." : "Guardar"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Movements History Modal */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Histórico de movimentos de stock</h3>
                <p className="text-xs text-slate-500">Últimos 30 movimentos (hora de Maputo).</p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={historyProductId}
                  onChange={(e) => void openHistory(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="">Todos os produtos</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => setHistoryOpen(false)} className="text-slate-400 hover:text-slate-600">
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {loadingHistory ? (
                <p className="text-sm text-slate-500">A carregar movimentos...</p>
              ) : movements.length === 0 ? (
                <p className="text-sm text-slate-500">Ainda não existem movimentos registados.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {movements.map((m) => {
                    const meta = MOVEMENT_LABELS[m.movement_type] || {
                      label: m.movement_type,
                      badge: "bg-slate-100 text-slate-700",
                    };
                    return (
                      <div key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${meta.badge}`}>
                              {meta.label}
                            </span>
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {m.products?.name || "Produto"}
                            </span>
                            <span className="text-[11px] text-slate-400">{formatDateMZ(m.created_at)}</span>
                          </div>
                          {m.note && <p className="text-xs text-slate-500 truncate">{m.note}</p>}
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-xs font-bold">
                          <span className={m.quantity_delta >= 0 ? "text-emerald-600" : "text-rose-600"}>
                            {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta} un
                          </span>
                          <span className="text-slate-400 font-medium">
                            {m.previous_stock} → {m.new_stock}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
