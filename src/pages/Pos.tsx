import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Search,
  ScanBarcode,
  PauseCircle,
  PlayCircle,
  WifiOff,
  CloudUpload,
  ShoppingBag,
  ShoppingCart,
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
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { usePlanAccess } from "../lib/usePlanAccess";
import { confirmAction } from "../components/ConfirmDialog";
import PosAccountingPanel from "../components/PosAccountingPanel";
import BarcodeScannerModal from "../components/BarcodeScannerModal";
import { playScanBeep, useBarcodeScanner } from "../hooks/useBarcodeScanner";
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

interface CartItem {
  product: PosProduct;
  quantity: number;
}

interface PosSaleHistoryRow {
  id: string;
  order_number: string;
  customer_phone?: string | null;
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
  items_summary: string;
  total_amount: number;
  payment_method: string;
  currency: string;
  receipt_sent: boolean;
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

  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<string>("cash");
  const [customerPhone, setCustomerPhone] = useState("");
  const [posNote, setPosNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<SaleConfirmation | null>(null);

  // Clean inline WhatsApp receipt modal (no window.prompt!)
  const [sendModalOrderId, setSendModalOrderId] = useState<string | null>(null);
  const [sendModalPhone, setSendModalPhone] = useState("");
  const [sendingReceiptId, setSendingReceiptId] = useState<string | null>(null);
  const [deletingSaleId, setDeletingSaleId] = useState<string | null>(null);
  const [summaryDate, setSummaryDate] = useState<string>(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Maputo" }).format(new Date())
  );
  const [todaySummary, setTodaySummary] = useState<{
    date: string;
    sales_count: number;
    total_amount: number;
    by_method: Record<string, number>;
    sales?: Array<{
      order_number: string;
      total_amount: number;
      payment_method: string;
      pos_note: string | null;
      created_at: string;
    }>;
  } | null>(null);

  const loadTodaySummary = async (dateOverride?: string) => {
    const target = dateOverride || summaryDate;
    try {
      const res = await apiFetch(`/api/pos/today-summary?date=${encodeURIComponent(target)}`);
      if (res?.success && res?.data) setTodaySummary(res.data);
    } catch {}
  };

  const handleExportSummaryCsv = () => {
    if (!todaySummary) return;
    const rows = todaySummary.sales ?? [];
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const header = ["Numero", "Data/Hora", "Metodo", "Total (MT)", "Nota"].join(",");
    const body = rows.map((r) =>
      [
        escapeCsv(r.order_number),
        escapeCsv(formatTimeMZ(r.created_at)),
        escapeCsv(METHOD_LABEL[r.payment_method] || r.payment_method),
        String(r.total_amount),
        escapeCsv(r.pos_note || ""),
      ].join(",")
    );
    const csv = [header, ...body].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fecho-pdv-${todaySummary.date}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDeleteSale = async (sale: PosSaleHistoryRow) => {
    const ok = await confirmAction({
      title: `Apagar venda ${sale.order_number}?`,
      description: "A venda será removida do histórico e o stock dos produtos vendidos será reposto automaticamente.",
      confirmLabel: "Apagar e repor stock",
      variant: "danger",
    });
    if (!ok) return;

    setDeletingSaleId(sale.id);
    try {
      const res = await apiFetch(`/api/pos/sales/${encodeURIComponent(sale.id)}`, {
        method: "DELETE",
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao apagar venda.");
      setRecentSales((prev) => prev.filter((s) => s.id !== sale.id));
      if (confirmation?.order_id === sale.id) setConfirmation(null);
      if (Array.isArray(res.updated_stocks) && res.updated_stocks.length > 0) {
        const stockMap = new Map<string, number>(
          res.updated_stocks.map((u: any) => [String(u.product_id), Number(u.new_stock)])
        );
        setProducts((prev) =>
          prev.map((p) => (stockMap.has(p.id) ? { ...p, stock: stockMap.get(p.id)! } : p))
        );
      }
      toast.success(`Venda ${sale.order_number} apagada e stock reposto!`);
      void loadTodaySummary();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível apagar a venda.");
    } finally {
      setDeletingSaleId(null);
    }
  };

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<
    Array<{
      localId: string;
      createdAt: string;
      total: number;
      itemsSummary: string;
      payload: {
        items: Array<{ product_id: string; quantity: number }>;
        payment_method: string;
        pos_note?: string;
        customer_phone?: string;
        send_whatsapp_receipt?: boolean;
        allow_negative: boolean;
      };
    }>
  >(() => {
    try {
      const raw = localStorage.getItem("agentx_pos_offline_queue");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("agentx_pos_offline_queue", JSON.stringify(offlineQueue));
    } catch {}
  }, [offlineQueue]);

  const syncOfflineQueue = async () => {
    if (syncingOffline || offlineQueue.length === 0) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.info("Ainda sem internet. Tenta novamente quando voltar a ligação.");
      return;
    }
    setSyncingOffline(true);
    let synced = 0;
    const remaining: typeof offlineQueue = [];
    for (const entry of offlineQueue) {
      try {
        const res = await apiFetch("/api/pos/sales", {
          method: "POST",
          body: JSON.stringify(entry.payload),
        });
        if (res?.success) {
          synced += 1;
        } else {
          remaining.push(entry);
        }
      } catch {
        remaining.push(entry);
      }
    }
    setOfflineQueue(remaining);
    setSyncingOffline(false);
    if (synced > 0) {
      toast.success(`${synced} venda(s) offline sincronizada(s) com o servidor!`);
      void loadData();
    } else if (remaining.length > 0) {
      toast.error("Não foi possível sincronizar agora. As vendas continuam guardadas offline.");
    }
  };

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offlineQueue, syncingOffline]);

  async function loadData() {
    setLoading(true);
    try {
      const [prodJson, salesJson, sumJson] = await Promise.all([
        apiFetch("/api/commerce/products"),
        apiFetch("/api/pos/sales?limit=15").catch(() => ({ success: false, data: [] })),
        apiFetch(`/api/pos/today-summary?date=${encodeURIComponent(summaryDate)}`).catch(() => ({ success: false, data: null })),
      ]);
      if (prodJson?.success) {
        const list = prodJson.data ?? [];
        setProducts(list);
        try {
          localStorage.setItem("agentx_pos_products_cache", JSON.stringify(list));
        } catch {}
      }
      if (salesJson?.success) setRecentSales(salesJson.data ?? []);
      if (sumJson?.success && sumJson?.data) setTodaySummary(sumJson.data);
    } catch (err: any) {
      try {
        const cached = localStorage.getItem("agentx_pos_products_cache");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setProducts(parsed);
            toast.info("Sem ligação ao servidor — a usar catálogo em cache offline.");
            setLoading(false);
            return;
          }
        }
      } catch {}
      toast.error(err?.message || "Não foi possível carregar os produtos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!hasPosAccess) return;
    void loadData();
  }, [hasPosAccess]);

  const navigate = useNavigate();
  const [scannerOpen, setScannerOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [activeCategory, setActiveCategory] = useState("Todas");

  // Discount (MT or %)
  const [discountType, setDiscountType] = useState<"mt" | "pct">("mt");
  const [discountValue, setDiscountValue] = useState("");

  // Cash change calculator
  const [cashReceived, setCashReceived] = useState("");

  // Split payment
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitSecondMethod, setSplitSecondMethod] = useState<string>("mpesa");
  const [splitFirstAmount, setSplitFirstAmount] = useState("");

  // Auto-open thermal receipt after sale
  const [autoPrintThermal, setAutoPrintThermal] = useState<boolean>(() => {
    try {
      return localStorage.getItem("agentx_pos_auto_print") === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("agentx_pos_auto_print", autoPrintThermal ? "1" : "0");
    } catch {}
  }, [autoPrintThermal]);

  // Held sales queue (persisted in localStorage)
  const [heldSales, setHeldSales] = useState<
    Array<{ id: string; label: string; createdAt: string; items: CartItem[] }>
  >(() => {
    try {
      const raw = localStorage.getItem("agentx_pos_held_sales");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("agentx_pos_held_sales", JSON.stringify(heldSales));
    } catch {}
  }, [heldSales]);

  const holdCurrentSale = () => {
    if (!cart.length) return;
    const count = heldSales.length + 1;
    const label = customerPhone.trim() || `Espera #${count}`;
    setHeldSales((prev) => [
      { id: `${Date.now()}`, label, createdAt: new Date().toISOString(), items: cart },
      ...prev.slice(0, 9),
    ]);
    setCart([]);
    setDiscountValue("");
    setCashReceived("");
    setSplitEnabled(false);
    setSplitFirstAmount("");
    toast.info(`Venda colocada em espera (${label}).`);
  };

  const resumeHeldSale = (id: string) => {
    const target = heldSales.find((h) => h.id === id);
    if (!target) return;
    if (cart.length > 0) {
      holdCurrentSale();
    }
    setCart(target.items);
    setHeldSales((prev) => prev.filter((h) => h.id !== id));
    toast.success(`Venda retomada (${target.label}).`);
  };

  const discardHeldSale = (id: string) => {
    setHeldSales((prev) => prev.filter((h) => h.id !== id));
  };

  // Keyboard shortcuts for PC cashiers: F2 search, F4 scanner, F8 register sale, Esc close scanner
  useEffect(() => {
    if (!hasPosAccess) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        setScannerOpen(true);
      } else if (e.key === "F8" && cart.length > 0 && !submitting) {
        e.preventDefault();
        void handleRegisterSale();
      } else if (e.key === "Escape" && scannerOpen) {
        setScannerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPosAccess, cart, submitting, scannerOpen, paymentMethod, discountType, discountValue, cashReceived, splitEnabled, splitFirstAmount, splitSecondMethod]);

  const handleBarcodeScan = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    const lowered = code.toLowerCase();
    const match = products.find((p) => (p.sku || "").trim().toLowerCase() === lowered);
    if (match) {
      addToCart(match);
      playScanBeep(true);
      toast.success(`Adicionado: ${match.name}`, { description: `Código ${code}` });
      setQuery("");
      return;
    }
    playScanBeep(false);
    toast.error(`Código não encontrado: ${code}`, {
      action: {
        label: "Cadastrar",
        onClick: () => navigate(`/orders?tab=products&barcode=${encodeURIComponent(code)}`),
      },
    });
  };

  useBarcodeScanner({
    enabled: hasPosAccess && !scannerOpen,
    onScan: handleBarcodeScan,
    allowInInputs: false,
  });

  const categories = useMemo(() => {
    const set = new Set<string>(["Todas"]);
    for (const p of products) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return [...set];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products.filter((p) => {
      const catOk = activeCategory === "Todas" || (p.category || "").trim() === activeCategory;
      const qOk =
        !term ||
        p.name.toLowerCase().includes(term) ||
        (p.sku || "").toLowerCase().includes(term) ||
        (p.category || "").toLowerCase().includes(term);
      return catOk && qOk;
    });
  }, [products, query, activeCategory]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) map.set(item.product.id, item.quantity);
    return map;
  }, [cart]);

  const cartTotal = useMemo(
    () => cart.reduce((acc, it) => acc + Number(it.product.price || 0) * it.quantity, 0),
    [cart]
  );

  const discountAmount = useMemo(() => {
    const raw = Number(discountValue.replace(",", ".")) || 0;
    if (raw <= 0) return 0;
    const calc = discountType === "pct" ? cartTotal * (Math.min(raw, 100) / 100) : raw;
    return Math.min(cartTotal, Math.max(0, Number(calc.toFixed(2))));
  }, [cartTotal, discountType, discountValue]);

  const finalTotal = Math.max(0, Number((cartTotal - discountAmount).toFixed(2)));
  const cashReceivedNum = Number(cashReceived.replace(",", ".")) || 0;
  const changeAmount = cashReceivedNum > 0 ? Number((cashReceivedNum - finalTotal).toFixed(2)) : 0;
  const splitFirstNum = Number(splitFirstAmount.replace(",", ".")) || 0;
  const splitSecondNum = Math.max(0, Number((finalTotal - splitFirstNum).toFixed(2)));

  const cartCurrency = cart[0]?.product.currency || "MT";

  const addToCart = (p: PosProduct) => {
    const tracks = p.track_stock !== false;
    const stock = Number(p.stock ?? 0);
    if (tracks && stock <= 0) {
      toast.error(`"${p.name}" está sem stock disponível.`);
      return;
    }
    setConfirmation(null);
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === p.id);
      if (idx === -1) {
        return [...prev, { product: p, quantity: 1 }];
      }
      const nextQty = prev[idx].quantity + 1;
      if (tracks && nextQty > stock) {
        toast.error(`Stock máximo atingido para "${p.name}" (${stock} un).`);
        return prev;
      }
      return prev.map((i, k) => (k === idx ? { ...i, quantity: nextQty } : i));
    });
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.product.id !== productId) return it;
          const tracks = it.product.track_stock !== false;
          const max = tracks ? Math.max(0, Number(it.product.stock)) : 9999;
          const clamped = Math.min(nextQty, max);
          return clamped <= 0 ? null : { ...it, quantity: clamped };
        })
        .filter((x): x is CartItem => Boolean(x))
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((it) => it.product.id !== productId));
  };

  const openReceiptPdf = async (orderId: string, format: "a4" | "thermal" | "thermal58" = "a4") => {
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

  const openSendModal = (orderId: string, defaultPhone = "") => {
    setSendModalOrderId(orderId);
    setSendModalPhone(defaultPhone || customerPhone || "");
  };

  const submitSendReceipt = async () => {
    if (!sendModalOrderId || !sendModalPhone.trim()) {
      toast.error("Indica o número de WhatsApp do cliente.");
      return;
    }
    setSendingReceiptId(sendModalOrderId);
    try {
      const res = await apiFetch(`/api/receipts/${encodeURIComponent(sendModalOrderId)}/send`, {
        method: "POST",
        body: JSON.stringify({ phone: sendModalPhone.trim(), format: "a4" }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao enviar recibo.");
      toast.success(`Recibo enviado no WhatsApp para ${res.sentTo}!`);
      setSendModalOrderId(null);
      setSendModalPhone("");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar o recibo pelo WhatsApp.");
    } finally {
      setSendingReceiptId(null);
    }
  };

  const handleRegisterSale = async () => {
    if (!cart.length || submitting) return;

    setSubmitting(true);
    try {
      const cleanPhone = customerPhone.trim();
      const noteExtras: string[] = [];
      if (posNote.trim()) noteExtras.push(posNote.trim());
      if (discountAmount > 0) {
        noteExtras.push(
          discountType === "pct"
            ? `Desconto: ${discountValue}% (-${discountAmount} ${cartCurrency})`
            : `Desconto: -${discountAmount} ${cartCurrency}`
        );
      }
      if (splitEnabled && splitFirstNum > 0 && splitFirstNum < finalTotal) {
        noteExtras.push(
          `Pagamento dividido: ${METHOD_LABEL[paymentMethod] || paymentMethod} ${splitFirstNum} ${cartCurrency} + ${METHOD_LABEL[splitSecondMethod] || splitSecondMethod} ${splitSecondNum} ${cartCurrency}`
        );
      }
      if (paymentMethod === "cash" && cashReceivedNum > finalTotal) {
        noteExtras.push(`Recebido: ${cashReceivedNum} ${cartCurrency} · Troco: ${changeAmount} ${cartCurrency}`);
      }
      const salePayload = {
        items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
        payment_method: paymentMethod,
        pos_note: noteExtras.join(" | ") || undefined,
        customer_phone: cleanPhone || undefined,
        send_whatsapp_receipt: Boolean(cleanPhone),
        allow_negative: false,
      };
      const itemsSummary = cart.map((c) => `${c.quantity}× ${c.product.name}`).join(", ");
      const queueOfflineSale = () => {
        const localId = `OFF-${Date.now().toString(36).slice(-5).toUpperCase()}`;
        setOfflineQueue((prev) => [
          {
            localId,
            createdAt: new Date().toISOString(),
            total: finalTotal,
            itemsSummary,
            payload: salePayload,
          },
          ...prev,
        ]);
        const qtyByProd = new Map(cart.map((c) => [c.product.id, c.quantity]));
        setProducts((prev) =>
          prev.map((p) => {
            const sold = qtyByProd.get(p.id);
            if (!sold || p.track_stock === false) return p;
            return { ...p, stock: Math.max(0, Number(p.stock ?? 0) - sold) };
          })
        );
        setCart([]);
        setPosNote("");
        setCustomerPhone("");
        setDiscountValue("");
        setCashReceived("");
        setSplitEnabled(false);
        setSplitFirstAmount("");
        toast.warning(`Guardada offline (${localId}). Será sincronizada quando a internet voltar.`);
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        queueOfflineSale();
        return;
      }

      let res: any;
      try {
        res = await apiFetch("/api/pos/sales", {
          method: "POST",
          body: JSON.stringify(salePayload),
        });
      } catch (netErr: any) {
        const msg = String(netErr?.message || "");
        if (/Não foi possível ligar|demorou a responder|Failed to fetch|NetworkError/i.test(msg)) {
          queueOfflineSale();
          return;
        }
        throw netErr;
      }
      if (!res?.success || !res?.data) {
        throw new Error(res?.error || "Não foi possível registar a venda.");
      }

      const d = res.data;
      const soldItems: Array<{ product_id: string; new_stock: number }> = Array.isArray(d.items)
        ? d.items
        : [];
      if (soldItems.length > 0) {
        const stockUpdates = new Map(soldItems.map((si) => [si.product_id, Number(si.new_stock)]));
        setProducts((prev) =>
          prev.map((p) => (stockUpdates.has(p.id) ? { ...p, stock: stockUpdates.get(p.id)! } : p))
        );
      }

      const receiptSent = Boolean(res.summary?.receipt_sent);

      setConfirmation({
        order_id: String(d.order_id || ""),
        order_number: String(d.order_number || ""),
        items_summary: itemsSummary,
        total_amount: Number(d.total_amount ?? cartTotal),
        payment_method: d.payment_method ?? paymentMethod,
        currency: d.currency || cartCurrency,
        receipt_sent: receiptSent,
      });

      setCart([]);
      setPosNote("");
      setCustomerPhone("");
      setDiscountValue("");
      setCashReceived("");
      setSplitEnabled(false);
      setSplitFirstAmount("");
      toast.success(
        receiptSent
          ? `Venda ${d.order_number} registada e recibo enviado no WhatsApp!`
          : `Venda ${d.order_number} registada!`
      );
      if (autoPrintThermal && d.order_id) {
        void openReceiptPdf(String(d.order_id), "thermal");
      }

      void apiFetch("/api/pos/sales?limit=15")
        .then((s) => s?.success && setRecentSales(s.data ?? []))
        .catch(() => {});
      void loadTodaySummary();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registar venda de balcão.");
    } finally {
      setSubmitting(false);
    }
  };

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
                Regista vendas presenciais com carrinho multi-item (Dinheiro, M-Pesa, e-Mola, Cartão e Transferência), baixa automática de stock e recibos PDF em A4, 80mm e 58mm.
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
            Toca nos produtos para montar o carrinho e emite o recibo em A4, 80mm ou 58mm.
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

      {/* Offline mode / pending sync queue banner */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 text-amber-900">
            <WifiOff size={18} className="shrink-0 mt-0.5 text-amber-600" />
            <div className="text-xs">
              <p className="font-bold">
                {!isOnline ? "Modo offline ativo" : `${offlineQueue.length} venda(s) offline por sincronizar`}
              </p>
              <p className="text-amber-800">
                {!isOnline
                  ? "Podes continuar a vender normalmente. As vendas ficam guardadas aqui e sobem quando a internet voltar."
                  : "A ligação voltou! Clica em sincronizar para enviar as vendas pendentes ao servidor."}
              </p>
            </div>
          </div>
          {offlineQueue.length > 0 && (
            <Button
              type="button"
              size="sm"
              disabled={!isOnline || syncingOffline}
              onClick={() => void syncOfflineQueue()}
              className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0"
            >
              <CloudUpload size={14} className="mr-1.5" />
              {syncingOffline ? "A sincronizar…" : `Sincronizar (${offlineQueue.length})`}
            </Button>
          )}
        </div>
      )}

      {/* Fecho de caixa por data */}
      {todaySummary && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Fecho de Caixa ({todaySummary.sales_count} venda{todaySummary.sales_count === 1 ? "" : "s"})
              </p>
              <input
                type="date"
                value={summaryDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setSummaryDate(next);
                  void loadTodaySummary(next);
                }}
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 max-w-full"
              />
              <button
                type="button"
                onClick={handleExportSummaryCsv}
                disabled={(todaySummary.sales?.length ?? 0) === 0}
                className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <FileDown size={13} />
                Exportar CSV
              </button>
            </div>
            <p className="text-lg font-black text-emerald-700 sm:text-right">
              Total: {formatMT(todaySummary.total_amount)}
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
            {[
              { key: "cash", label: "Dinheiro" },
              { key: "mpesa", label: "M-Pesa" },
              { key: "emola", label: "e-Mola" },
              { key: "card", label: "Cartão" },
              { key: "transfer", label: "Transferência" },
            ].map((m, idx) => (
              <div
                key={m.key}
                className={`rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 min-w-0 ${idx === 4 ? "col-span-2 md:col-span-1" : ""}`}
              >
                <p className="text-[10px] font-semibold text-slate-400 uppercase truncate">{m.label}</p>
                <p className="font-bold text-slate-800 mt-0.5 truncate">
                  {formatMT(todaySummary.by_method?.[m.key] ?? 0)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confirmation Banner */}
      {confirmation && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="text-emerald-600 shrink-0 mt-0.5" size={22} />
              <div>
                <p className="text-sm font-bold text-emerald-900">
                  Venda {confirmation.order_number} confirmada (Pago · {METHOD_LABEL[confirmation.payment_method] || confirmation.payment_method})
                </p>
                <p className="text-xs text-emerald-800 mt-0.5">
                  {confirmation.items_summary} ·{" "}
                  <strong>{formatMT(confirmation.total_amount, confirmation.currency)}</strong>
                  {confirmation.receipt_sent ? " · Recibo enviado no WhatsApp!" : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConfirmation(null)}
              className="text-emerald-700 hover:text-emerald-900"
              aria-label="Fechar"
            >
              <X size={18} />
            </button>
          </div>
          {confirmation.order_id && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => void openReceiptPdf(confirmation.order_id, "a4")}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <FileDown size={14} className="mr-1.5" />
                Recibo PDF (A4)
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
                onClick={() => void openReceiptPdf(confirmation.order_id, "thermal58")}
                className="rounded-xl border-emerald-300 text-emerald-800 hover:bg-emerald-100"
              >
                <Printer size={14} className="mr-1.5" />
                Talão 58mm
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => openSendModal(confirmation.order_id)}
                className="rounded-xl border-emerald-300 text-emerald-800 hover:bg-emerald-100"
              >
                <Send size={14} className="mr-1.5" />
                Enviar WhatsApp
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Main Layout: Product Grid + Multi-item Cart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Search & Grid */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <Input
                ref={searchInputRef}
                placeholder="Pesquisar produto, SKU ou categoria... (F2)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && query.trim()) {
                    const exact = products.find(
                      (p) => (p.sku || "").trim().toLowerCase() === query.trim().toLowerCase()
                    );
                    if (exact) {
                      e.preventDefault();
                      handleBarcodeScan(query.trim());
                    }
                  }
                }}
                className="pl-10 h-12 rounded-2xl bg-white border-slate-200"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setScannerOpen(true)}
              className="h-12 px-3.5 rounded-2xl bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50 shrink-0 font-semibold"
              title="Ler código de barras com câmara ou leitor USB/Bluetooth (F4)"
              aria-label="Ler código de barras"
            >
              <ScanBarcode size={19} className="sm:mr-1.5" />
              <span className="hidden sm:inline text-sm">Ler código</span>
            </Button>
          </div>

          {/* Category filter chips */}
          {categories.length > 2 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                    activeCategory === cat
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {/* Held sales queue bar */}
          {heldSales.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-3 py-2">
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
                Em espera ({heldSales.length}):
              </span>
              {heldSales.map((hs) => (
                <div key={hs.id} className="inline-flex items-center gap-1 rounded-xl bg-white border border-amber-200 px-2.5 py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => resumeHeldSale(hs.id)}
                    className="inline-flex items-center gap-1 font-bold text-amber-900 hover:text-emerald-700"
                  >
                    <PlayCircle size={13} />
                    {hs.label} ({hs.items.reduce((a, b) => a + b.quantity, 0)})
                  </button>
                  <button
                    type="button"
                    onClick={() => discardHeldSale(hs.id)}
                    className="text-slate-400 hover:text-rose-600 ml-0.5"
                    aria-label="Descartar venda em espera"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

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
                const inCartQty = cartQtyMap.get(p.id) ?? 0;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    disabled={outOfStock}
                    className={`relative text-left rounded-2xl border p-3.5 transition-all flex flex-col justify-between min-h-[126px] ${
                      outOfStock
                        ? "bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed"
                        : inCartQty > 0
                          ? "bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20 shadow-sm"
                          : "bg-white border-slate-200 hover:border-emerald-300 hover:shadow-xs"
                    }`}
                  >
                    {inCartQty > 0 && (
                      <span className="absolute -top-2 -right-2 h-6 min-w-6 px-1.5 rounded-full bg-emerald-600 text-white text-xs font-black flex items-center justify-center shadow-sm">
                        ×{inCartQty}
                      </span>
                    )}
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug pr-2">
                        {p.name}
                      </p>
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

        {/* Right: Multi-item Cart & Checkout */}
        <div className="lg:col-span-5 xl:col-span-4">
          <Card className="border-slate-200 bg-white lg:sticky lg:top-20 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base text-slate-900 flex items-center gap-2">
                  <ShoppingCart size={17} className="text-emerald-600" />
                  Carrinho ({cart.reduce((a, b) => a + b.quantity, 0)})
                </CardTitle>
                <CardDescription>
                  {cart.length === 0 ? "Toca num produto para adicionar." : `${cart.length} item(ns) diferente(s)`}
                </CardDescription>
              </div>
              {cart.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={holdCurrentSale}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
                    title="Pausar venda atual e atender o próximo cliente"
                  >
                    <PauseCircle size={13} /> Pausar
                  </button>
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Limpar
                  </button>
                </div>
              )}
            </CardHeader>
            <CardContent className="p-5 space-y-5">
              {cart.length > 0 ? (
                <>
                  {/* Cart items list */}
                  <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                    {cart.map(({ product, quantity }) => (
                      <div
                        key={product.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 truncate">{product.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {formatMT(product.price * quantity, product.currency || "MT")}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartQty(product.id, quantity - 1)}
                            className="h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="w-7 text-center text-xs font-black text-slate-900">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(product.id, quantity + 1)}
                            className="h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-100"
                          >
                            <Plus size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromCart(product.id)}
                            className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 flex items-center justify-center ml-0.5"
                            aria-label="Remover"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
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
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                            paymentMethod === id
                              ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <Icon size={15} />
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Optional WhatsApp for instant auto-send PDF receipt */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 block">
                      WhatsApp do cliente (opcional — envia recibo PDF)
                    </label>
                    <Input
                      placeholder="Ex.: 258841234567"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="rounded-xl"
                    />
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

                  {/* Discount (MT or %) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-600">Desconto (opcional)</label>
                      <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setDiscountType("mt")}
                          className={`px-2 py-0.5 ${discountType === "mt" ? "bg-emerald-600 text-white" : "bg-slate-50 text-slate-600"}`}
                        >
                          MT
                        </button>
                        <button
                          type="button"
                          onClick={() => setDiscountType("pct")}
                          className={`px-2 py-0.5 ${discountType === "pct" ? "bg-emerald-600 text-white" : "bg-slate-50 text-slate-600"}`}
                        >
                          %
                        </button>
                      </div>
                    </div>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder={discountType === "pct" ? "Ex.: 10 (%)" : "Ex.: 50 (MT)"}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      className="rounded-xl"
                    />
                  </div>

                  {/* Cash change calculator */}
                  {paymentMethod === "cash" && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-emerald-900">Troco (Dinheiro)</label>
                        {cashReceivedNum > 0 && (
                          <span className={`text-xs font-black ${changeAmount < 0 ? "text-rose-600" : "text-emerald-700"}`}>
                            {changeAmount < 0
                              ? `Falta ${formatMT(Math.abs(changeAmount), cartCurrency)}`
                              : `Troco: ${formatMT(changeAmount, cartCurrency)}`}
                          </span>
                        )}
                      </div>
                      <Input
                        type="number"
                        min="0"
                        placeholder="Valor recebido do cliente"
                        value={cashReceived}
                        onChange={(e) => setCashReceived(e.target.value)}
                        className="rounded-xl bg-white h-9"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCashReceived(String(finalTotal))}
                          className="px-2 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          Exato
                        </button>
                        {[500, 1000, 2000, 5000].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setCashReceived(String(v))}
                            className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                          >
                            {v.toLocaleString("pt-MZ")}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Optional split payment */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={splitEnabled}
                        onChange={(e) => setSplitEnabled(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                      />
                      Dividir pagamento em 2 métodos
                    </label>
                    {splitEnabled && (
                      <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                        <div>
                          <span className="text-[10px] font-bold text-slate-500 block mb-1">
                            {METHOD_LABEL[paymentMethod] || paymentMethod} (MT)
                          </span>
                          <Input
                            type="number"
                            min="0"
                            placeholder="Parte 1"
                            value={splitFirstAmount}
                            onChange={(e) => setSplitFirstAmount(e.target.value)}
                            className="h-9 rounded-lg bg-white text-xs"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-500 block mb-1">
                            Restante ({formatMT(splitSecondNum, cartCurrency)})
                          </span>
                          <select
                            value={splitSecondMethod}
                            onChange={(e) => setSplitSecondMethod(e.target.value)}
                            className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
                          >
                            {PAYMENT_METHODS.filter((m) => m.id !== paymentMethod).map((m) => (
                              <option key={m.id} value={m.id}>{m.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Auto-print thermal receipt toggle */}
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoPrintThermal}
                      onChange={(e) => setAutoPrintThermal(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    Abrir recibo térmico (80mm) automaticamente
                  </label>

                  {/* Total & CTA */}
                  <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span>{cart.reduce((a, b) => a + b.quantity, 0)} unidade(s)</span>
                      <span>{discountAmount > 0 ? `Desconto: -${formatMT(discountAmount, cartCurrency)}` : "Pago na hora"}</span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Total
                      </span>
                      <span className="text-2xl font-black text-emerald-400">
                        {formatMT(finalTotal, cartCurrency)}
                      </span>
                    </div>
                    <Button
                      type="button"
                      onClick={handleRegisterSale}
                      disabled={submitting}
                      className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm"
                    >
                      {submitting ? "A registar..." : "Registar Venda (F8)"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting || cart.length === 0}
                      onClick={async () => {
                        try {
                          const blob = await apiFetch("/api/receipts/proforma", {
                            method: "POST",
                            responseType: "blob",
                            body: JSON.stringify({
                              items: cart.map((it) => ({
                                name: it.product.name,
                                quantity: it.quantity,
                                unitPrice: it.product.price,
                              })),
                              discount: discountAmount,
                              currency: cartCurrency,
                              customerPhone: customerPhone.trim() || undefined,
                              note: posNote.trim() || undefined,
                            }),
                          });
                          const url = URL.createObjectURL(blob);
                          window.open(url, "_blank", "noopener,noreferrer");
                          setTimeout(() => URL.revokeObjectURL(url), 60_000);
                          toast.success("Fatura pró-forma gerada!");
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Erro ao gerar fatura pró-forma.");
                        }
                      }}
                      className="w-full h-9 rounded-xl border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs"
                    >
                      <Receipt size={14} className="mr-1.5" />
                      Fatura Pró-Forma (só orçamento)
                    </Button>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center space-y-2 text-slate-400">
                  <ShoppingCart className="mx-auto text-slate-300" size={32} />
                  <p className="text-sm font-medium text-slate-500">
                    Adiciona 1 ou mais produtos na grelha para montar a venda.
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
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {METHOD_LABEL[s.payment_method] || s.payment_method}
                    </span>
                    <span className="text-sm font-black text-emerald-700 mr-1">
                      {formatMT(s.total_amount, s.currency || "MT")}
                    </span>
                    <button
                      type="button"
                      onClick={() => void openReceiptPdf(s.id, "a4")}
                      title="Recibo PDF (A4)"
                      className="px-2 py-1 text-[10px] font-bold rounded-lg border border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300"
                    >
                      A4
                    </button>
                    <button
                      type="button"
                      onClick={() => void openReceiptPdf(s.id, "thermal")}
                      title="Talão térmico 80mm"
                      className="px-2 py-1 text-[10px] font-bold rounded-lg border border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300"
                    >
                      80mm
                    </button>
                    <button
                      type="button"
                      onClick={() => void openReceiptPdf(s.id, "thermal58")}
                      title="Talão térmico 58mm"
                      className="px-2 py-1 text-[10px] font-bold rounded-lg border border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300"
                    >
                      58mm
                    </button>
                    <button
                      type="button"
                      onClick={() => openSendModal(s.id, s.customer_phone || "")}
                      title="Enviar recibo por WhatsApp"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-emerald-700 hover:border-emerald-300"
                    >
                      <Send size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSale(s)}
                      disabled={deletingSaleId === s.id}
                      title="Apagar venda e repor stock"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-300 disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tesouraria: Turnos de Caixa & Contas a Receber */}
      <PosAccountingPanel />

      {/* Clean inline modal for sending receipt on WhatsApp */}
      {sendModalOrderId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => !sendingReceiptId && setSendModalOrderId(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Enviar recibo PDF</h3>
              <button
                type="button"
                onClick={() => setSendModalOrderId(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600 block">
                Número de WhatsApp (com indicativo)
              </label>
              <Input
                autoFocus
                placeholder="Ex.: 258841234567"
                value={sendModalPhone}
                onChange={(e) => setSendModalPhone(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void submitSendReceipt()}
                className="rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSendModalOrderId(null)} className="rounded-xl">
                Cancelar
              </Button>
              <Button
                onClick={() => void submitSendReceipt()}
                disabled={Boolean(sendingReceiptId)}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                <Send size={14} className="mr-1.5" />
                {sendingReceiptId ? "A enviar..." : "Enviar"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        continuous
        title="Ler código de barras — PDV"
        subtitle="Cada leitura adiciona automaticamente o produto ao carrinho."
        onDetected={handleBarcodeScan}
      />
    </div>
  );
}
