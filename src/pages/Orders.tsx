import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { 
  ShoppingCart, 
  Package, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Plus, 
  Search, 
  Check, 
  X, 
  Eye, 
  RefreshCw, 
  FileText, 
  TrendingUp,
  Smartphone,
  ShieldCheck,
  Tag,
  ArrowRight,
  MessageSquare,
  Trash2,
  Truck,
  ScanBarcode,
  Download,
  Copy,
  LayoutGrid,
  List
} from "lucide-react";
import BarcodeScannerModal from "../components/BarcodeScannerModal";
import { toast } from "sonner";
import { supabase, getUserId } from "../supabase";
import { ApiError, apiFetch } from "../lib/api";
import { SalesClientsNav } from "../components/SalesClientsNav";
import { SmartStockPanel } from "../components/SmartStockPanel";
import RecoveryVipCard from "../components/RecoveryVipCard";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Input } from "../components/ui/Input";
import { cn } from "../lib/utils";
import { isSellerMethod, sellerMethods, sellerReservationLabel, type OrderPayment, type RecipientEvidence } from "../../shared/seller";
import { sellerTeamRoles, type SellerTeamRole } from "../../shared/sellerTeam";
import { getStoredNiche, fetchBusinessProfile, type CanonicalBusinessType } from "../lib/niches";
import { NICHE_PRODUCT_FIELDS, formatProductMetadataLine } from "../../shared/nicheMetadata";

const ORDERS_NICHE_COPY: Record<CanonicalBusinessType, {
  title: string;
  subtitle: string;
  catalogTab: string;
  newItemBtn: string;
  modalTitle: string;
  namePlaceholder: string;
  categoryPlaceholder: string;
  descPlaceholder: string;
}> = {
  retail: {
    title: "Pedidos e catálogo",
    subtitle: "Adiciona os produtos que o agente pode apresentar e acompanha as vendas até à entrega.",
    catalogTab: "Catálogo de Produtos",
    newItemBtn: "Novo Produto",
    modalTitle: "Novo Produto / Serviço",
    namePlaceholder: "Ex: iPhone 11 Pro 256GB",
    categoryPlaceholder: "Ex: Telemóveis, Roupa",
    descPlaceholder: "Ex: Estado, garantia, cores e condições de entrega...",
  },
  pharmacy: {
    title: "Medicamentos e pedidos",
    subtitle: "Gere stock, preços e pedidos. Receitas e dúvidas clínicas passam sempre para a equipa farmacêutica.",
    catalogTab: "Medicamentos e Stock",
    newItemBtn: "Novo Medicamento",
    modalTitle: "Novo Medicamento / Produto de Saúde",
    namePlaceholder: "Ex: Paracetamol 500mg (caixa 20 comp.)",
    categoryPlaceholder: "Ex: Analgésicos, Vitaminas",
    descPlaceholder: "Ex: Indicação geral, validade, se exige receita médica...",
  },
  restaurant: {
    title: "Cardápio e pedidos",
    subtitle: "Organiza pratos, bebidas, preços e acompanha encomendas para entrega ou levantamento.",
    catalogTab: "Cardápio",
    newItemBtn: "Novo Prato / Item",
    modalTitle: "Novo Prato / Bebida",
    namePlaceholder: "Ex: Frango à Zambeziana c/ Arroz",
    categoryPlaceholder: "Ex: Pratos, Bebidas, Sobremesas",
    descPlaceholder: "Ex: Serve 1–2 pessoas, tempo de preparo 25 min...",
  },
  real_estate: {
    title: "Imóveis e reservas",
    subtitle: "Publica casas, apartamentos e terrenos com fotos para o agente qualificar interessados e marcar visitas.",
    catalogTab: "Carteira de Imóveis",
    newItemBtn: "Novo Imóvel",
    modalTitle: "Novo Imóvel",
    namePlaceholder: "Ex: Apartamento T3 — Polana",
    categoryPlaceholder: "Ex: Arrendamento, Venda, Terreno",
    descPlaceholder: "Ex: 3 quartos, 2 WC, 120 m², estacionamento, condições...",
  },
  education: {
    title: "Cursos e taxas",
    subtitle: "Publica cursos, formações e taxas de inscrição para o agente informar alunos e orientar matrículas.",
    catalogTab: "Cursos e Formações",
    newItemBtn: "Novo Curso",
    modalTitle: "Novo Curso / Formação",
    namePlaceholder: "Ex: Curso de Excel Profissional",
    categoryPlaceholder: "Ex: Informática, Línguas, Gestão",
    descPlaceholder: "Ex: Duração 6 semanas, turno noite, certificado incluído...",
  },
  auto: {
    title: "Peças e pedidos",
    subtitle: "Gere peças, kits de revisão e pedidos de orçamento da oficina.",
    catalogTab: "Peças e Serviços Auto",
    newItemBtn: "Nova Peça / Kit",
    modalTitle: "Nova Peça / Serviço Auto",
    namePlaceholder: "Ex: Filtro de óleo Toyota Corolla",
    categoryPlaceholder: "Ex: Travões, Motor, Pneus",
    descPlaceholder: "Ex: Compatível com 2015–2022, inclui mão de obra?",
  },
  clinic: {
    title: "Pagamentos e taxas",
    subtitle: "Confere pagamentos de consultas e pacotes da clínica.",
    catalogTab: "Tabela de Taxas",
    newItemBtn: "Nova Taxa / Pacote",
    modalTitle: "Nova Taxa / Pacote Clínico",
    namePlaceholder: "Ex: Consulta de Clínica Geral",
    categoryPlaceholder: "Ex: Consultas, Exames",
    descPlaceholder: "Ex: Duração, preparo necessário e o que está incluído...",
  },
  services: {
    title: "Produtos e pagamentos",
    subtitle: "Acompanha vendas de produtos do salão/barbearia e pagamentos de marcações.",
    catalogTab: "Produtos e Pacotes",
    newItemBtn: "Novo Produto / Pacote",
    modalTitle: "Novo Produto / Pacote",
    namePlaceholder: "Ex: Pomada Matte para Cabelo",
    categoryPlaceholder: "Ex: Cabelo, Barba, Estética",
    descPlaceholder: "Ex: Descrição comercial, tamanho e modo de uso...",
  },
  general: {
    title: "Catálogo e pedidos",
    subtitle: "Adiciona os produtos que o agente pode apresentar e acompanha as vendas até à entrega.",
    catalogTab: "Catálogo de Produtos",
    newItemBtn: "Novo Produto",
    modalTitle: "Novo Produto / Serviço",
    namePlaceholder: "Ex: Produto ou serviço",
    categoryPlaceholder: "Ex: Geral, Pacotes",
    descPlaceholder: "Descrição que o agente usará para apresentar ao cliente...",
  },
};

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  category: string;
  stock: number;
  type: string;
  digital_content?: string;
  deliverable_name?: string;
  image_url?: string | null;
  metadata?: Record<string, string> | null;
}

interface Order {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  total_amount: number;
  currency: string;
  status: "created" | "awaiting_payment" | "verification_pending" | "paid" | "fulfilled" | "rejected" | "cancelled" | "expired";
  reservation_expires_at?: string | null;
  lead_id?: string | null;
  payment_method: string;
  seller_payment?: OrderPayment | null;
  delivery_started_at?: string | null;
  delivery_error?: string | null;
  created_at: string;
  order_items: {
    id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }[];
}

interface Verification {
  id: string;
  order_id?: string;
  customer_phone: string;
  provider: string;
  transaction_reference: string;
  amount: number;
  sender_name?: string;
  sender_phone?: string;
  proof_type: string;
  proof_raw_text?: string;
  proof_media_url?: string;
  extracted_data?: { source?: string };
  currency?: string;
  confidence_score: number;
  created_at: string;
  recipientEvidence?: RecipientEvidence;
  orders?: {
    order_number: string;
    total_amount: number;
    currency?: string;
    customer_name: string;
    customer_phone: string;
    payment_method?: string;
    seller_payment?: OrderPayment | null;
  };
}

interface TimelineEvent {
  id: string;
  step: string;
  description: string;
  created_at: string;
  orders?: {
    order_number: string;
    total_amount: number;
    customer_name: string;
  };
}

const orderStatusFilters = [
  ["all", "Todos"], ["awaiting_payment", "Aguardam pagamento"], ["verification_pending", "Em revisão"],
  ["paid", "Pagos"], ["to_deliver", "Por entregar"], ["fulfilled", "Entregues"], ["expired", "Expirados"], ["cancelled", "Cancelados"]
] as const;

function safeProofUrl(value: string) {
  try {
    const url = new URL(value, window.location.origin);
    return url.protocol === "https:" || (url.protocol === "http:" && url.origin === window.location.origin) ? url.href : null;
  } catch {
    return null;
  }
}

async function saveProof(id: string, commerceFetch: typeof apiFetch) {
  try {
    const { base64, name } = await commerceFetch(`/api/commerce/verifications/${id}/attachment`);
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  } catch {
    toast.error("Não foi possível descarregar o comprovativo.");
  }
}

function safeOrderError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (!msg || /supabase|postgrest|pgrst|jwt|relation\s+"/i.test(msg)) return fallback;
  return msg;
}

export default function Orders() {
  const [searchParams] = useSearchParams();
  const organizationId = searchParams.get("empresa");
  return <OrdersWorkspace key={organizationId === null ? "personal" : `empresa:${organizationId}`} organizationId={organizationId} />;
}

function OrdersWorkspace({ organizationId }: { organizationId: string | null }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const scoped = organizationId !== null;
  const commerceFetch = useCallback<typeof apiFetch>((path, options) => {
    if (organizationId === null) return apiFetch(path, options);
    const headers = new Headers(options?.headers);
    headers.set("X-AgentX-Company", organizationId);
    return apiFetch(path, { ...options, headers });
  }, [organizationId]);
  const [role, setRole] = useState<SellerTeamRole | null>(scoped ? null : "owner");
  const [companyName, setCompanyName] = useState("");
  const [accessError, setAccessError] = useState("");
  const teamHref = organizationId === null ? "/team" : `/team?${new URLSearchParams({ empresa: organizationId })}`;
  const canManageSales = role === "owner" || role === "operator";
  const canReviewPayments = role === "owner" || role === "finance_admin";
  const tab = searchParams.get("tab");
  const activeTab = (tab === "verifications" && canReviewPayments) || ((tab === "products" || tab === "timeline") && canManageSales)
    ? tab : "orders";
  const orderParams = (next: string, filters: Record<string, string> = {}) => new URLSearchParams({
    ...(organizationId === null ? {} : { empresa: organizationId }), tab: next, ...filters
  });
  const setActiveTab = (next: string) => setSearchParams(orderParams(next));
  const [approval, setApproval] = useState<{
    id: string; proofId: string; number: string; amount: number; currency: string;
    method?: string; destination?: OrderPayment | null;
  } | null>(null);
  const [approving, setApproving] = useState(false);
  const [approvalError, setApprovalError] = useState("");
  const approvalDialog = useRef<HTMLDialogElement>(null);
  const [rejection, setRejection] = useState<{ id: string; proofId: string; mismatch: boolean } | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectionError, setRejectionError] = useState("");
  const rejectionDialog = useRef<HTMLDialogElement>(null);
  const [deliveryReview, setDeliveryReview] = useState<Order | null>(null);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [deliveryReviewError, setDeliveryReviewError] = useState("");
  const deliveryDialog = useRef<HTMLDialogElement>(null);
  const [deliveryTracker, setDeliveryTracker] = useState<Order | null>(null);
  const [deliveryStage, setDeliveryStage] = useState<"preparing" | "ready_for_pickup" | "in_transit" | "delivered">("preparing");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [deliveryFeeText, setDeliveryFeeText] = useState("");
  const [courierPhone, setCourierPhone] = useState<string>(() => {
    try {
      return localStorage.getItem("agentx_courier_phone") || "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("agentx_courier_phone", courierPhone);
    } catch {}
  }, [courierPhone]);
  const [sendingDeliveryStage, setSendingDeliveryStage] = useState(false);
  const deliveryTrackerDialog = useRef<HTMLDialogElement>(null);
  const [cancellation, setCancellation] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancellationError, setCancellationError] = useState<{ message: string; blocked: boolean } | null>(null);
  const cancellationDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (approval && approvalDialog.current && !approvalDialog.current.open) approvalDialog.current.showModal();
  }, [approval]);
  useEffect(() => {
    if (rejection && rejectionDialog.current && !rejectionDialog.current.open) rejectionDialog.current.showModal();
  }, [rejection]);
  useEffect(() => {
    if (deliveryReview && deliveryDialog.current && !deliveryDialog.current.open) deliveryDialog.current.showModal();
  }, [deliveryReview]);

  useEffect(() => {
    if (deliveryTracker && deliveryTrackerDialog.current && !deliveryTrackerDialog.current.open) {
      deliveryTrackerDialog.current.showModal();
    }
  }, [deliveryTracker]);
  useEffect(() => {
    if (cancellation && cancellationDialog.current && !cancellationDialog.current.open) cancellationDialog.current.showModal();
  }, [cancellation]);

  const [proofsUnavailable, setProofsUnavailable] = useState(false);
  const [ordersUnavailable, setOrdersUnavailable] = useState(false);
  const [productsUnavailable, setProductsUnavailable] = useState(false);
  const latestDataRequest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [verifications, setVerifications] = useState<Verification[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const query = searchParams.get("q") ?? "";
  const status = searchParams.get("status") ?? "all";
  const [search, setSearch] = useState(query);
  const [statusFilter, setStatusFilter] = useState(status);
  const [channelFilter, setChannelFilter] = useState<"all" | "whatsapp" | "web" | "pos">("all");
  const [dateFilter, setDateFilter] = useState<"all" | "today" | "7d" | "30d">("all");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogFilter, setCatalogFilter] = useState<"all" | "in_stock" | "physical" | "service" | "digital">("all");
  const [catalogView, setCatalogView] = useState<"grid" | "list">("grid");
  useEffect(() => { setSearch(query); setStatusFilter(status); }, [query, status]);
  const pendingProofs = query ? verifications.filter((proof) => proof.orders?.order_number === query) : verifications;

  // Product modal
  const [activeNiche, setActiveNiche] = useState<CanonicalBusinessType>(() => getStoredNiche());
  useEffect(() => {
    let active = true;
    void fetchBusinessProfile().then(({ type }) => { if (active) setActiveNiche(type); });
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<CanonicalBusinessType>).detail;
      if (next) setActiveNiche(next);
    };
    window.addEventListener("crm_niche_changed", onChange);
    return () => { active = false; window.removeEventListener("crm_niche_changed", onChange); };
  }, []);
  const nicheCopy = ORDERS_NICHE_COPY[activeNiche] || ORDERS_NICHE_COPY.general;
  const nicheFields = NICHE_PRODUCT_FIELDS[activeNiche] || [];
  const [productMetadata, setProductMetadata] = useState<Record<string, string>>({});

  const [showProductModal, setShowProductModal] = useState(false);
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [quickBarcodeMode, setQuickBarcodeMode] = useState(false);
  const [quickProduct, setQuickProduct] = useState<{ sku: string; name: string; price: string; stock: string; category: string } | null>(null);
  const [savingQuickProduct, setSavingQuickProduct] = useState(false);
  const [newProduct, setNewProduct] = useState({
    name: "",
    description: "",
    price: "",
    category: "Pacotes",
    stock: "999",
    min_stock: "0",
    unit_cost: "",
    sku: "",
    track_stock: true,
    type: "physical",
    digital_content: ""
  });

  // Pre-fill quick barcode registration when coming from POS barcode scan ("Cadastrar")
  useEffect(() => {
    const barcode = searchParams.get("barcode")?.trim();
    if (!barcode) return;
    setQuickProduct({ sku: barcode, name: "", price: "", stock: "1", category: "Geral" });
    const next = new URLSearchParams(searchParams);
    next.delete("barcode");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productImageFile, setProductImageFile] = useState<File | null>(null);
  const [productImagePreviewUrl, setProductImagePreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!productImageFile) {
      setProductImagePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(productImageFile);
    setProductImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [productImageFile]);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);

  const handleDeleteProduct = async () => {
    if (!productToDelete || deletingProduct) return;
    setDeletingProduct(true);
    try {
      const res = await commerceFetch(`/api/commerce/products/${encodeURIComponent(productToDelete.id)}`, {
        method: "DELETE"
      });
      if (!res?.success) {
        throw new Error(res?.error || "Não foi possível apagar o produto.");
      }
      setProducts((prev) => prev.filter((p) => p.id !== productToDelete.id));
      toast.success(`Produto "${productToDelete.name}" apagado com sucesso.`);
      setProductToDelete(null);
    } catch (err: any) {
      toast.error(safeOrderError(err, "Não foi possível apagar o produto."));
    } finally {
      setDeletingProduct(false);
    }
  };

  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);

  const handleDeleteOrder = async () => {
    if (!orderToDelete || deletingOrder) return;
    setDeletingOrder(true);
    try {
      const res = await commerceFetch(`/api/commerce/orders/${encodeURIComponent(orderToDelete.id)}`, {
        method: "DELETE"
      });
      if (!res?.success) {
        throw new Error(res?.error || "Não foi possível apagar o pedido.");
      }
      setOrders((prev) => prev.filter((o) => o.id !== orderToDelete.id));
      toast.success(`Pedido ${orderToDelete.order_number} apagado.`);
      setOrderToDelete(null);
      void fetchData(true);
    } catch (err: unknown) {
      toast.error(safeOrderError(err, "Não foi possível apagar o pedido. Tenta novamente."));
    } finally {
      setDeletingOrder(false);
    }
  };

  // Timeline modal for specific order
  const [selectedOrderTimeline, setSelectedOrderTimeline] = useState<{ orderNumber: string; events: any[] } | null>(null);

  // Quick Manual Order modal
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [contactsList, setContactsList] = useState<{ id: string; name?: string | null; phone?: string | null }[]>([]);
  const [newOrder, setNewOrder] = useState({
    contactId: "",
    customerName: "",
    customerPhone: "",
    productId: "",
    quantity: "1",
    paymentMethod: "",
    sendWhatsApp: true
  });

  useEffect(() => {
    if (searchParams.get("newOrder") === "1" && canManageSales) {
      const phone = searchParams.get("phone") || "";
      const name = searchParams.get("name") || "";
      setNewOrder((prev) => ({
        ...prev,
        customerPhone: phone || prev.customerPhone,
        customerName: name || prev.customerName
      }));
      setShowOrderModal(true);
    }
  }, [searchParams, canManageSales]);

  useEffect(() => {
    if (!showOrderModal || contactsList.length > 0) return;
    getUserId().then((uid) => {
      if (!uid) return;
      supabase
        .from("contacts")
        .select("id, name, phone")
        .eq("user_id", uid)
        .not("phone", "is", null)
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(100)
        .then(({ data }) => {
          if (data) setContactsList(data);
        });
    });
  }, [showOrderModal, contactsList.length]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrder.productId) {
      toast.error("Seleciona um produto do catálogo.");
      return;
    }
    if (!newOrder.customerPhone.trim()) {
      toast.error("Indica o número de WhatsApp do cliente.");
      return;
    }
    setSavingOrder(true);
    try {
      const res = await commerceFetch("/api/commerce/orders", {
        method: "POST",
        body: JSON.stringify({
          productId: newOrder.productId,
          quantity: Number(newOrder.quantity || 1),
          customerPhone: newOrder.customerPhone.trim(),
          customerName: newOrder.customerName.trim() || "Cliente",
          contactId: newOrder.contactId || undefined,
          paymentMethod: newOrder.paymentMethod || undefined,
          sendWhatsApp: newOrder.sendWhatsApp
        })
      });
      if (!res?.success) {
        throw new Error(res?.error || "Não foi possível criar o pedido.");
      }
      if (newOrder.sendWhatsApp) {
        if (res.whatsappSent) {
          toast.success(`Pedido ${res.data.order_number} criado e enviado no WhatsApp!`);
        } else {
          toast.info(`Pedido ${res.data.order_number} criado. Aviso WhatsApp: ${res.whatsappError || "não enviado"}.`);
        }
      } else {
        toast.success(`Pedido ${res.data.order_number} criado com sucesso!`);
      }
      setShowOrderModal(false);
      setNewOrder({
        contactId: "",
        customerName: "",
        customerPhone: "",
        productId: "",
        quantity: "1",
        paymentMethod: "",
        sendWhatsApp: true
      });
      void fetchData();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar pedido.");
    } finally {
      setSavingOrder(false);
    }
  };

  const fetchData = useCallback(async (silent = false) => {
    const request = ++latestDataRequest.current;
    if (!silent) setLoading(true);
    let currentRole: SellerTeamRole = "owner";
    if (organizationId !== null) {
      try {
        const { data } = await commerceFetch("/api/commerce/access");
        if (data?.organizationId !== organizationId.toLowerCase() || !["owner", "operator", "finance_admin"].includes(data.role)) {
          throw new Error("Não foi possível verificar o teu papel nesta empresa.");
        }
        if (request !== latestDataRequest.current) return;
        currentRole = data.role;
        setCompanyName(typeof data.name === "string" ? data.name : "");
      } catch (error) {
        if (request !== latestDataRequest.current) return;
        setRole(null);
        setOrders([]);
        setProducts([]);
        setVerifications([]);
        setTimeline([]);
        setAccessError(error instanceof Error ? error.message : "Não foi possível verificar as permissões da empresa.");
        setLoading(false);
        return;
      }
      setAccessError("");
      setRole(currentRole);
    }
    const empty = Promise.resolve({ success: true, data: [] });
    const [ordersResult, productsResult, proofsResult, timelineResult] = await Promise.allSettled([
      commerceFetch("/api/commerce/orders"), currentRole === "finance_admin" ? empty : commerceFetch("/api/commerce/products"),
      currentRole === "operator" ? empty : commerceFetch("/api/commerce/verifications"),
      currentRole === "finance_admin" ? empty : commerceFetch("/api/commerce/operations-feed")
    ]);
    if (request !== latestDataRequest.current) return;
    const ordersLoaded = ordersResult.status === "fulfilled" && ordersResult.value?.success === true;
    setOrdersUnavailable(!ordersLoaded);
    setOrders(ordersLoaded ? ordersResult.value.data || [] : []);
    const productsLoaded = currentRole === "finance_admin" || (productsResult.status === "fulfilled" && productsResult.value?.success === true);
    setProductsUnavailable(!productsLoaded);
    setProducts(productsLoaded && productsResult.status === "fulfilled" && productsResult.value?.success ? productsResult.value.data || [] : []);
    const proofsLoaded = proofsResult.status === "fulfilled" && proofsResult.value?.success;
    setProofsUnavailable(!proofsLoaded);
    setVerifications(proofsResult.status === "fulfilled" && proofsLoaded ? proofsResult.value.data || [] : []);
    setTimeline(timelineResult.status === "fulfilled" && timelineResult.value?.success ? timelineResult.value.data || [] : []);
    if (!silent && [ordersResult, productsResult, timelineResult].some((entry) => entry.status === "rejected")) {
      toast.error("Alguns dados comerciais estão indisponíveis.");
    }
    if (!silent) setLoading(false);
  }, [commerceFetch, organizationId]);

  useEffect(() => {
    let active = true;
    let refreshing = false;
    void fetchData(false);

    const poll = () => {
      if (!active || refreshing || document.hidden) return;
      refreshing = true;
      void fetchData(true).finally(() => {
        refreshing = false;
      });
    };

    const timer = window.setInterval(poll, 10_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      active = false;
      latestDataRequest.current++;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [fetchData]);

  const [productFile, setProductFile] = useState<File | null>(null);

  const attachProductFile = async (id: string, file: File) => {
    if (file.size > 20 * 1024 * 1024) {
      toast.error("O ficheiro excede 20 MiB.");
      return;
    }
    const body = new FormData();
    body.append("file", file);
    try {
      await commerceFetch(`/api/commerce/products/${id}/deliverable`, { method: "PUT", body });
      toast.success("Ficheiro privado guardado");
      void fetchData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao guardar o ficheiro");
    }
  };

  const attachProductImage = async (id: string, file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error("A imagem excede 5 MB.");
      return;
    }
    try {
      const body = new FormData();
      body.append("image", file);
      await commerceFetch(`/api/commerce/products/${id}/image`, { method: "PUT", body });
      toast.success("Imagem do produto guardada.");
      await fetchData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao guardar a imagem.");
    }
  };

  const handleCreateProduct = async () => {
    if (!newProduct.name || !newProduct.price) {
      toast.error("Nome e preço são obrigatórios.");
      return;
    }

    if (productFile && productFile.size > 20 * 1024 * 1024) {
      toast.error("O ficheiro excede 20 MiB.");
      return;
    }
    setSavingProduct(true);
    try {
      const body = new FormData();
      for (const [key, value] of Object.entries(newProduct)) body.append(key, String(value));
      const hasMeta = Object.values(productMetadata).some((v) => String(v || "").trim());
      if (hasMeta) body.append("metadata", JSON.stringify(productMetadata));
      if (newProduct.type === "digital" && productFile) body.append("file", productFile);
      const res = await commerceFetch("/api/commerce/products", {
        method: "POST",
        body: productFile && newProduct.type === "digital" ? body : JSON.stringify({ ...newProduct, ...(hasMeta ? { metadata: productMetadata } : {}) })
      });

      if (res.success) {
        if (productImageFile && res.data?.id) {
          await attachProductImage(res.data.id, productImageFile);
        }
        setProductFile(null);
        setProductImageFile(null);
        setProductMetadata({});
        toast.success("Produto registado com sucesso!");
        setShowProductModal(false);
        setNewProduct({
          name: "",
          description: "",
          price: "",
          category: "Pacotes",
          stock: "999",
          min_stock: "0",
          unit_cost: "",
          sku: "",
          track_stock: true,
          type: "physical",
          digital_content: ""
        });
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar produto.");
    } finally {
      setSavingProduct(false);
    }
  };

  const openOrderReceiptPdf = async (orderId: string, format: "a4" | "thermal" | "thermal58" = "a4") => {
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

  function reviewProof(proof: Verification) {
    const orderId = proof.order_id;
    const current = proof.orders ?? orders.find((item) => item.id === orderId);
    if (!orderId || !current) {
      toast.error("Não foi possível consultar o pedido. Atualiza a lista antes de aprovar.");
      return;
    }
    if (proof.recipientEvidence?.recipientMatch === "mismatch") {
      toast.error("O destinatário do comprovativo é diferente do destino do pedido.");
      return;
    }
    setApprovalError("");
    setApproval({ id: orderId, proofId: proof.id, number: current.order_number, amount: current.total_amount,
      currency: current.currency || "MT", method: current.payment_method, destination: current.seller_payment });
  }

  async function approveOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (!approval || approving || values.get("verified") !== "on") return;
    setApproving(true);
    setApprovalError("");
    try {
      const res = await commerceFetch(`/api/commerce/orders/${approval.id}/approve`, {
        method: "POST",
        body: JSON.stringify({ settlementVerified: true, proofId: approval.proofId })
      });
      if (!res.success) throw new Error(res.error || "Não foi possível confirmar o pagamento.");
      if (res.fulfillment?.delivered) toast.success("Pagamento confirmado e envio aceite pelo WhatsApp.");
      else toast.info(res.fulfillment?.message || "Pagamento confirmado. Entrega pendente.");
      setApproval(null);
      void fetchData();
    } catch (error) {
      setApprovalError(error instanceof Error ? error.message : "Não foi possível confirmar o pagamento.");
    } finally {
      setApproving(false);
    }
  }

  const retryDelivery = async (id: string) => {
    try {
      const result = await commerceFetch(`/api/commerce/orders/${id}/delivery`, { method: "POST" });
      if (result.delivered) toast.success("Envio aceite pelo WhatsApp.");
      else toast.info(result.message || "Entrega pendente.");
      void fetchData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao tentar a entrega");
    }
  };

  async function submitDeliveryStage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deliveryTracker || sendingDeliveryStage) return;
    setSendingDeliveryStage(true);
    try {
      const result = await commerceFetch(`/api/commerce/orders/${deliveryTracker.id}/delivery/status`, {
        method: "POST",
        body: JSON.stringify({ stage: deliveryStage, note: deliveryNote.trim() || undefined }),
      });
      toast.success(result?.message || "Estado de entrega atualizado.");
      setDeliveryTracker(null);
      setDeliveryNote("");
      await fetchData(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar o estado de entrega.");
    } finally {
      setSendingDeliveryStage(false);
    }
  }

  async function confirmDelivery(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deliveryReview || confirmingDelivery || new FormData(event.currentTarget).get("received") !== "on") return;
    setConfirmingDelivery(true);
    setDeliveryReviewError("");
    try {
      const result = await commerceFetch(`/api/commerce/orders/${deliveryReview.id}/delivery/confirm`, {
        method: "POST", body: JSON.stringify({ deliveryVerified: true })
      });
      if (result.delivered !== true) throw new Error("A revisão da entrega ficou por confirmar.");
      setDeliveryReview(null);
      toast.success("Entrega confirmada e registada.");
      void fetchData();
    } catch (error) {
      setDeliveryReviewError(error instanceof Error ? error.message : "Não foi possível registar a revisão.");
    } finally {
      setConfirmingDelivery(false);
    }
  }

  async function rejectProof(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!rejection || rejecting || reason.length < 3) return;
    setRejecting(true);
    setRejectionError("");
    try {
      const res = await commerceFetch(`/api/commerce/orders/${rejection.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason, proofId: rejection.proofId })
      });
      if (!res.success) throw new Error("Não foi possível rejeitar o comprovativo.");
      toast.info(res.awaitingOtherProofs ? "Comprovativo rejeitado. Os restantes continuam em revisão."
        : res.notified ? "Comprovativo rejeitado e cliente notificado."
          : res.noticeQueued ? "Comprovativo rejeitado. O aviso está na fila de envio."
          : "Comprovativo rejeitado. O aviso ficou por confirmar.");
      setRejection(null);
      void fetchData();
    } catch (error) {
      setRejectionError(error instanceof Error ? error.message : "Não foi possível rejeitar o comprovativo.");
    } finally {
      setRejecting(false);
    }
  }

  async function cancelOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cancellation || cancelling || cancellationError?.blocked) return;
    setCancelling(true);
    setCancellationError(null);
    try {
      const result = await commerceFetch(`/api/commerce/orders/${encodeURIComponent(cancellation.id)}/cancel`, { method: "POST" });
      const nextStatus = result?.data?.status;
      if (result?.success !== true || (nextStatus !== "cancelled" && nextStatus !== "expired")) {
        throw new Error("Não foi possível confirmar o cancelamento.");
      }
      setOrders((current) => current.map((order) => order.id === cancellation.id ? { ...order, status: nextStatus } : order));
      setCancellation(null);
      if (nextStatus === "expired") toast.info("O pedido expirou.");
      else toast.success("Pedido cancelado.");
      void fetchData();
    } catch (failure) {
      const blocked = failure instanceof ApiError && (failure.status === 409 || failure.status === 404);
      setCancellationError({ blocked, message: blocked
        ? "Este pedido já não pode ser cancelado. Fecha esta janela para conferir o estado atualizado."
        : failure instanceof Error ? failure.message : "Não foi possível confirmar o cancelamento." });
      if (blocked) void fetchData();
    } finally {
      setCancelling(false);
    }
  }

  const handleViewTimeline = async (order: Order) => {
    try {
      const res = await commerceFetch(`/api/commerce/orders/${order.id}/timeline`);
      if (res.success) {
        setSelectedOrderTimeline({
          orderNumber: order.order_number,
          events: res.data || []
        });
      }
    } catch (err: any) {
      toast.error("Erro ao carregar histórico do pedido.");
    }
  };

  // KPI calculations
  const totalRevenue = orders
    .filter(o => o.status === "paid" || o.status === "fulfilled")
    .reduce((acc, curr) => acc + (Number(curr.total_amount) || 0), 0);
  const paidCount = orders.filter(o => o.status === "paid" || o.status === "fulfilled").length;
  const pendingCount = canReviewPayments ? verifications.length : orders.filter((order) => order.status === "verification_pending").length;

  const getOrderChannel = (o: Order): "whatsapp" | "web" | "pos" => {
    const num = (o.order_number || "").toUpperCase();
    if (num.startsWith("WEB-")) return "web";
    if (num.startsWith("POS-")) return "pos";
    return "whatsapp";
  };

  const filteredOrders = orders.filter(o => {
    const matchesSearch =
      o.order_number.toLowerCase().includes(search.toLowerCase()) ||
      o.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      o.customer_phone?.includes(search);
    const matchesStatus = statusFilter === "all" || o.status === statusFilter ||
      (statusFilter === "awaiting_payment" && o.status === "created") ||
      (statusFilter === "to_deliver" && o.status === "paid");
    const matchesChannel = channelFilter === "all" || getOrderChannel(o) === channelFilter;
    let matchesDate = true;
    if (dateFilter !== "all" && o.created_at) {
      const createdMs = new Date(o.created_at).getTime();
      const now = new Date();
      if (dateFilter === "today") {
        const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        matchesDate = createdMs >= startToday;
      } else if (dateFilter === "7d") {
        matchesDate = createdMs >= Date.now() - 7 * 86_400_000;
      } else if (dateFilter === "30d") {
        matchesDate = createdMs >= Date.now() - 30 * 86_400_000;
      }
    }
    return matchesSearch && matchesStatus && matchesChannel && matchesDate;
  });

  const filteredTotalAmount = filteredOrders.reduce((acc, o) => acc + (Number(o.total_amount) || 0), 0);

  const exportFilteredOrdersCsv = () => {
    if (!filteredOrders.length) {
      toast.info("Sem pedidos filtrados para exportar.");
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["Pedido", "Canal", "Cliente", "Telefone", "Itens", "Total", "Moeda", "Estado", "Data"].join(",");
    const rows = filteredOrders.map((o) => {
      const itemsText = (o.order_items ?? []).map((it) => `${it.quantity}x ${it.product_name}`).join(" | ");
      return [
        esc(o.order_number),
        esc(getOrderChannel(o)),
        esc(o.customer_name || ""),
        esc(o.customer_phone || ""),
        esc(itemsText),
        String(Number(o.total_amount) || 0),
        esc(o.currency || "MT"),
        esc(o.status),
        esc(o.created_at ? new Date(o.created_at).toLocaleString("pt-MZ") : ""),
      ].join(",");
    });
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pedidos-agentx-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${filteredOrders.length} pedido(s) exportados em CSV.`);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "fulfilled":
        return <Badge variant="success" className="bg-emerald-50 text-emerald-700 border-emerald-200">Entregue</Badge>;
      case "paid":
        return <Badge variant="success" className="bg-blue-50 text-blue-700 border-blue-200">Pago</Badge>;
      case "verification_pending":
        return <Badge variant="warning" pulse className="bg-amber-50 text-amber-700 border-amber-200">Verificação Pendente</Badge>;
      case "awaiting_payment":
        return <Badge variant="warning" className="bg-slate-100 text-slate-700 border-slate-200">Aguardando Pagamento</Badge>;
      case "created":
        return <Badge variant="outline">Novo</Badge>;
      case "expired":
        return <Badge variant="outline">Expirado</Badge>;
      case "cancelled":
        return <Badge variant="outline">Cancelado</Badge>;
      case "rejected":
        return <Badge variant="error" className="bg-red-50 text-red-700 border-red-200">Rejeitado</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (!role) return <section className="mx-auto max-w-4xl space-y-4 py-6">
    <h1 className="text-2xl font-bold">Pedidos da empresa</h1>
    {accessError ? <>
      <p role="alert" className="text-sm text-rose-800">{accessError}</p>
      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={() => fetchData()} variant="outline" disabled={loading}>Verificar acesso</Button>
        <Link to={teamHref} className="text-sm font-semibold text-emerald-800 underline">Voltar à equipa</Link>
      </div>
    </> : <p role="status" className="text-sm text-slate-600">A verificar o teu acesso…</p>}
  </section>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {!scoped && <SalesClientsNav group="sales" />}
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
            <ShoppingCart className="text-emerald-600 shrink-0" size={30} />
            {role === "finance_admin" ? "Pedidos e comprovativos" : nicheCopy.title}
          </h1>
          {scoped && companyName && <p className="mt-2 text-sm font-medium text-emerald-800">{companyName} · {sellerTeamRoles[role]}</p>}
          <p className="text-sm text-slate-500 mt-1">
            {role === "finance_admin" ? "Confere os pagamentos da empresa e acompanha o estado dos pedidos."
              : nicheCopy.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          {scoped && <Link to={teamHref} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 whitespace-nowrap">
            Voltar à equipa
          </Link>}
          <Button variant="outline" size="sm" onClick={() => fetchData()} className="gap-1.5 whitespace-nowrap">
            <RefreshCw size={15} className={cn(loading && "animate-spin")} /> Atualizar
          </Button>
          {canManageSales && activeNiche !== "real_estate" && activeNiche !== "education" && <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setQuickBarcodeMode(true);
              setBarcodeScannerOpen(true);
            }}
            className="gap-1.5 border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold whitespace-nowrap"
          >
            <ScanBarcode size={15} /> Código de barras
          </Button>}
          {canManageSales && <Button variant="outline" size="sm" onClick={() => setShowProductModal(true)} className="gap-1.5 border-slate-200 whitespace-nowrap">
            <Plus size={15} /> {nicheCopy.newItemBtn}
          </Button>}
          {canManageSales && <Button size="sm" onClick={() => setShowOrderModal(true)} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 font-bold whitespace-nowrap">
            <Plus size={15} /> {activeNiche === "real_estate" ? "Nova Reserva" : activeNiche === "education" ? "Nova Matrícula" : activeNiche === "clinic" || activeNiche === "services" ? "Novo Atendimento" : activeNiche === "auto" ? "Novo Orçamento" : "Novo Pedido"}
          </Button>}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Faturação Aprovada</p>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5 tabular-nums truncate">{totalRevenue.toLocaleString("pt-MZ")} MT</h3>
          </div>
          <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <TrendingUp size={18} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Vendas Concluídas</p>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5 tabular-nums truncate">{paidCount} pedidos</h3>
          </div>
          <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <CheckCircle2 size={18} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">{canReviewPayments ? "Comprovativos" : "Em revisão"}</p>
            <h3 className="text-lg sm:text-xl font-bold text-amber-600 mt-0.5 tabular-nums truncate">{pendingCount}</h3>
          </div>
          <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock size={18} />
          </div>
        </div>

        {canManageSales && <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">Itens no Catálogo</p>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5 tabular-nums truncate">{products.length} {products.length === 1 ? "ativo" : "ativos"}</h3>
          </div>
          <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
            <Package size={18} />
          </div>
        </div>}
      </div>

      {/* Navigation Tabs */}
      <div className="flex overflow-x-auto no-scrollbar border-b border-slate-200 gap-1 sm:gap-2">
        <button
          onClick={() => setActiveTab("orders")}
          className={cn(
            "pb-3 px-3 sm:px-4 font-semibold text-xs sm:text-sm transition-all border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer",
            activeTab === "orders" ? "border-emerald-500 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          <ShoppingCart size={15} /> Pedidos ({orders.length})
        </button>

        {canReviewPayments && <button
          onClick={() => setActiveTab("verifications")}
          className={cn(
            "pb-3 px-3 sm:px-4 font-semibold text-xs sm:text-sm transition-all border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer",
            activeTab === "verifications" ? "border-emerald-500 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          <ShieldCheck size={15} /> Validações
          {pendingCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
              {pendingCount}
            </span>
          )}
        </button>}

        {canManageSales && <button
          onClick={() => setActiveTab("products")}
          className={cn(
            "pb-3 px-3 sm:px-4 font-semibold text-xs sm:text-sm transition-all border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer",
            activeTab === "products" ? "border-emerald-500 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          <Package size={15} /> {nicheCopy.catalogTab} ({products.length})
        </button>}

        {canManageSales && <button
          onClick={() => setActiveTab("timeline")}
          className={cn(
            "pb-3 px-3 sm:px-4 font-semibold text-xs sm:text-sm transition-all border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer",
            activeTab === "timeline" ? "border-emerald-500 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          <Clock size={15} /> Linha Temporal
        </button>}
      </div>

      {/* Tab 1: Orders */}
      {activeTab === "orders" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Procurar pedido, nome ou telefone..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto pb-1">
              {orderStatusFilters.map(([st, label]) => {
                const isNonRetailMode = activeNiche === "real_estate" || activeNiche === "education" || activeNiche === "clinic" || activeNiche === "auto";
                const pendingDeliveryCount = st === "to_deliver" ? orders.filter((o) => o.status === "paid").length : 0;
                const displayLabel =
                  st === "fulfilled" && isNonRetailMode
                    ? "Concluídos"
                    : st === "to_deliver" && isNonRetailMode
                      ? "Por concluir"
                      : label;
                return (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  aria-pressed={statusFilter === st}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all",
                    statusFilter === st ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  {displayLabel}{pendingDeliveryCount > 0 ? ` (${pendingDeliveryCount})` : ""}
                </button>
              );})}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value as any)}
                aria-label="Filtrar por canal"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
              >
                <option value="all">Canal: Todos</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="web">Loja Web (Pages)</option>
                <option value="pos">Balcão (PDV)</option>
              </select>
              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as any)}
                aria-label="Filtrar por período"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
              >
                <option value="all">Data: Todas</option>
                <option value="today">Hoje</option>
                <option value="7d">Últimos 7 dias</option>
                <option value="30d">Últimos 30 dias</option>
              </select>
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-xl">
                {filteredOrders.length} pedido(s) · <strong className="text-slate-900">{filteredTotalAmount.toLocaleString("pt-MZ")} MT</strong>
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={exportFilteredOrdersCsv}
              disabled={filteredOrders.length === 0}
              className="rounded-xl gap-1.5 text-xs font-bold"
            >
              <Download size={14} /> Exportar CSV
            </Button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-400 text-[10px] font-bold uppercase tracking-wider border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-4">Pedido</th>
                    <th className="py-3 px-4">Cliente</th>
                    <th className="py-3 px-4">Itens</th>
                    <th className="py-3 px-4">Total</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-12 text-slate-400 font-medium">
                        {loading ? <span role="status">A carregar pedidos…</span> : ordersUnavailable
                          ? <span role="alert">Não foi possível consultar os pedidos.</span>
                          : orders.length ? "Nenhum pedido com estes filtros." : "Ainda não há pedidos."}
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map(order => (
                      <tr key={order.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-4 px-4">
                          <span className="font-mono font-bold text-slate-900">{order.order_number}</span>
                          {(!scoped || role === "owner") && order.lead_id && <Link to={`/leads?id=${order.lead_id}`} className="block text-xs font-medium text-emerald-700 underline">Ver lead</Link>}
                        </td>
                        <td className="py-4 px-4">
                          <p className="font-bold text-slate-900">{order.customer_name || "Cliente"}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-xs text-slate-400 font-mono">+{order.customer_phone}</span>
                            {(!scoped || role === "owner") && order.customer_phone && (
                              <Link
                                to={`/messages?phone=${encodeURIComponent(order.customer_phone)}`}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                                title="Abrir conversa no WhatsApp"
                              >
                                <MessageSquare size={11} /> Chat
                              </Link>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="space-y-1">
                            {(order.order_items || []).map((item, idx) => (
                              <p key={idx} className="text-xs text-slate-600">
                                {item.quantity}x {item.product_name}
                              </p>
                            ))}
                          </div>
                        </td>
                        <td className="py-4 px-4 font-black text-slate-900">
                          {order.total_amount} {order.currency}
                        </td>
                        <td className="py-4 px-4">
                          {getStatusBadge(order.status)}
                          <p className="mt-1 text-xs text-slate-600 empty:hidden">{sellerReservationLabel(order.status, order.reservation_expires_at)}</p>
                        </td>
                        <td className="py-4 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {role === "owner" && order.customer_phone && (
                              <Link
                                to={`/messages?phone=${encodeURIComponent(order.customer_phone)}`}
                                title="Abrir conversa do cliente"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50"
                              >
                                <MessageSquare size={15} />
                              </Link>
                            )}
                            {canManageSales && <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleViewTimeline(order)}
                              title="Ver Linha Temporal da Operação"
                              className="text-slate-400 hover:text-slate-800"
                            >
                              <Eye size={16} />
                            </Button>}

                            {canManageSales && order.status === "paid" && (order.delivery_started_at
                              ? <Button size="sm" variant="outline" className="text-amber-800" onClick={() => {
                                setDeliveryReviewError("");
                                setDeliveryReview(order);
                              }}>Rever entrega</Button>
                              : <Button size="sm" variant="outline" onClick={() => retryDelivery(order.id)}>Tentar entrega</Button>)}

                            {canReviewPayments && order.status === "verification_pending" && <Link
                              to={`/orders?${orderParams("verifications", { q: order.order_number })}`}
                              className="whitespace-nowrap rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100">
                              Rever comprovativo
                            </Link>}
                            {canManageSales && (order.status === "created" || order.status === "awaiting_payment") && <Button
                              size="sm" variant="outline" className="whitespace-nowrap" aria-label={"Cancelar pedido " + order.order_number} onClick={() => {
                                setCancellationError(null);
                                setCancellation(order);
                              }}>Cancelar pedido</Button>}
                            {canManageSales && (order.status === "paid" || order.status === "fulfilled") && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="whitespace-nowrap text-xs border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                                onClick={() => {
                                  setDeliveryTracker(order);
                                  setDeliveryStage(order.status === "fulfilled" ? "delivered" : "preparing");
                                  setDeliveryNote("");
                                }}
                                title="Atualizar estado de entrega e avisar o cliente no WhatsApp"
                              >
                                <Truck size={13} className="mr-1" />
                                Entrega
                              </Button>
                            )}
                            {(order.status === "paid" || order.status === "fulfilled") && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="whitespace-nowrap text-xs"
                                onClick={() => void openOrderReceiptPdf(order.id, "a4")}
                                title="Abrir Recibo PDF (A4)"
                              >
                                <FileText size={13} className="mr-1" />
                                Recibo PDF
                              </Button>
                            )}
                            {role === "owner" && (() => {
                              const locked = ["paid", "fulfilled", "completed", "delivered"].includes(order.status);
                              return (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={locked}
                                  onClick={() => setOrderToDelete(order)}
                                  title={locked ? "Pedidos pagos ou entregues não podem ser apagados." : `Apagar pedido ${order.order_number}`}
                                  aria-label={`Apagar pedido ${order.order_number}`}
                                  className={locked ? "text-slate-300 cursor-not-allowed" : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"}
                                >
                                  <Trash2 size={15} />
                                </Button>
                              );
                            })()}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Verifications (Comprovativos) */}
      {activeTab === "verifications" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
            <h2 className="font-bold text-slate-900">Confirmar comprovativos de vendas</h2>
            <p className="mt-1 text-slate-700">Confere no prestador se o valor do pedido entrou na conta da loja.</p>
            {query && <Link to={`/orders?${orderParams("verifications")}`} className="mt-2 mr-4 inline-block font-semibold text-emerald-800 underline">Ver todos os comprovativos</Link>}
            {!scoped && <Link to="/digital-orders?view=review" className="mt-2 inline-block font-semibold text-emerald-800 underline">
              Rever comprovativos na Entrega de ficheiros
            </Link>}
          </div>
          {loading ? <p role="status">A carregar comprovativos…</p> : proofsUnavailable ? (
            <div role="status" className="rounded-xl border p-4">
              <p className="mb-2 text-sm">Não foi possível consultar os comprovativos.</p>
              <Button size="sm" onClick={() => fetchData()}>Tentar novamente</Button>
            </div>
          ) : pendingProofs.length === 0 ? (
            <Card className="border-dashed border-2 py-12 text-center text-slate-400">
              <CheckCircle2 size={40} className="mx-auto mb-3 text-emerald-500" />
              <p className="font-bold text-slate-700 text-lg">Tudo em dia!</p>
              <p className="text-sm">Nenhum comprovativo pendente de conferência humana no momento.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {pendingProofs.map(ver => (
                <Card key={ver.id} className="border border-amber-200 bg-amber-50/20 shadow-sm">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <Badge variant="warning" className="uppercase font-mono text-[10px]">
                        {ver.provider.toUpperCase()}
                      </Badge>
                      <span className="text-xs text-slate-400 font-medium">
                        {new Date(ver.created_at).toLocaleTimeString("pt-MZ")}
                      </span>
                    </div>
                    <CardTitle className="text-lg font-black text-slate-900 mt-2">
                      {ver.transaction_reference ? `Transação: ${ver.transaction_reference}` : "Referência por conferir"}
                    </CardTitle>
                    <CardDescription className="font-mono text-xs">
                      Cliente: +{ver.customer_phone} {ver.sender_name && `(${ver.sender_name})`}
                    </CardDescription>
                    {ver.extracted_data?.source === "whatsapp_group" && <span className="text-xs text-slate-600">Grupo do WhatsApp</span>}
                    {ver.extracted_data?.source === "whatsapp_private" && <span className="text-xs text-slate-600">Conversa privada no WhatsApp</span>}
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="bg-white p-3 rounded-xl border border-slate-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Valor do Comprovativo</p>
                      <p className="text-xl font-bold text-slate-900">
                        {Number(ver.amount) > 0 ? `${ver.amount} ${ver.currency || "MT"}` : "Valor por conferir"}
                      </p>
                      {ver.orders && (
                        <p className="text-xs text-slate-500 mt-1">
                          Correspondente ao Pedido: <span className="font-bold text-slate-900">{ver.orders.order_number}</span> (Total: {ver.orders.total_amount} {ver.orders.currency || "MT"})
                        </p>
                      )}
                    </div>

                    {ver.orders?.seller_payment && <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
                      <p className="font-semibold">{ver.recipientEvidence?.recipientMatch === "mismatch"
                        ? "Destinatário divergente" : ver.recipientEvidence?.recipientMatch === "match"
                          ? "Dados de destino coincidem" : "Destinatário por conferir"}</p>
                      <p className="mt-1 text-slate-600">Titular da loja · {ver.orders.seller_payment.name}</p>
                      {ver.recipientEvidence?.recipientName &&
                        <p className="text-slate-600">Titular no comprovativo · {ver.recipientEvidence.recipientName}</p>}
                      {ver.recipientEvidence?.recipientAccount && <p className="text-slate-600">
                        Conta ou número indicado · {ver.recipientEvidence.recipientAccount}
                      </p>}
                    </div>}

                    {ver.proof_raw_text && (
                      <div className="bg-slate-900 text-emerald-400 p-3 rounded-xl font-mono text-xs leading-relaxed max-h-32 overflow-y-auto">
                        {ver.proof_raw_text}
                      </div>
                    )}

                    {ver.proof_media_url && safeProofUrl(ver.proof_media_url) && (
                      <a href={safeProofUrl(ver.proof_media_url)!} target="_blank" rel="noopener noreferrer"
                        className="inline-block text-sm font-semibold text-emerald-800 underline">
                        Abrir comprovativo anexado
                      </a>
                    )}
                    {/^(?:agentx-group-proof:|agentx-proof-sha256:)/.test(ver.proof_media_url ?? "") && <Button variant="outline" size="sm" onClick={() => void saveProof(ver.id, commerceFetch)}>
                      <FileText size={16} className="mr-2" /> Descarregar comprovativo
                    </Button>}
                    {!ver.order_id && <p className="text-sm text-amber-800">Este comprovativo ainda não tem um pedido associado.</p>}
                    <div className="flex gap-3 pt-2">
                      {ver.order_id && ver.recipientEvidence?.recipientMatch !== "mismatch" && (
                        <Button
                          onClick={() => reviewProof(ver)}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white gap-2 font-bold"
                        >
                          <Check size={18} /> Rever e aprovar
                        </Button>
                      )}
                      {ver.order_id && (
                        <Button
                          variant="outline"
                          onClick={() => {
                            setRejectionError("");
                            setRejection({ id: ver.order_id!, proofId: ver.id, mismatch: ver.recipientEvidence?.recipientMatch === "mismatch" });
                          }}
                          className="text-red-600 border-red-200 hover:bg-red-50"
                        >
                          Rejeitar
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Products Catalog */}
      {activeTab === "products" && (
        <div className="space-y-4">
          {!loading && !productsUnavailable && (
            <SmartStockPanel products={products} onStockChanged={() => void fetchData()} />
          )}
          {!loading && productsUnavailable && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 flex items-center justify-between gap-4">
              <p className="text-sm text-red-700">Não foi possível carregar o catálogo de produtos.</p>
              <Button variant="outline" size="sm" onClick={() => void fetchData()}>Tentar novamente</Button>
            </div>
          )}
          {!loading && !productsUnavailable && products.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5">
            <h2 className="font-bold text-slate-900">Adiciona o primeiro produto</h2>
            <p className="my-2 text-sm text-slate-600">O agente consulta os produtos ativos deste catálogo para apresentar preços no WhatsApp.</p>
            <Button onClick={() => setShowProductModal(true)}>Adicionar produto</Button>
          </div>}
          {!loading && !productsUnavailable && products.length > 0 && (() => {
            const q = catalogSearch.trim().toLowerCase();
            const filteredCatalog = products.filter((prod) => {
              if (catalogFilter === "in_stock" && Number(prod.stock || 0) <= 0) return false;
              if (catalogFilter === "physical" && prod.type !== "physical" && prod.type !== "package") return false;
              if (catalogFilter === "service" && prod.type !== "service") return false;
              if (catalogFilter === "digital" && prod.type !== "digital") return false;
              if (!q) return true;
              return (
                prod.name.toLowerCase().includes(q) ||
                (prod.category || "").toLowerCase().includes(q) ||
                (prod.description || "").toLowerCase().includes(q)
              );
            });
            return (
              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
                    <div className="relative flex-1 sm:max-w-xs">
                      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <Input
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder="Procurar item ou categoria…"
                        className="pl-9 h-9 text-xs rounded-xl"
                      />
                    </div>
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                      {([
                        ["all", "Todos"],
                        ["in_stock", "Em stock"],
                        ["physical", "Físicos"],
                        ["service", "Serviços"],
                        ["digital", "Digitais"],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setCatalogFilter(key)}
                          className={cn(
                            "px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors",
                            catalogFilter === key
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "text-slate-600 hover:bg-slate-100 border border-transparent"
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span className="text-xs font-medium text-slate-500">
                      {filteredCatalog.length} item(ns)
                    </span>
                    <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                      <button
                        type="button"
                        onClick={() => setCatalogView("grid")}
                        aria-label="Vista em grelha"
                        className={cn(
                          "p-1.5 rounded-lg transition-colors",
                          catalogView === "grid" ? "bg-white text-emerald-600 shadow-xs" : "text-slate-400 hover:text-slate-700"
                        )}
                      >
                        <LayoutGrid size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCatalogView("list")}
                        aria-label="Vista em lista"
                        className={cn(
                          "p-1.5 rounded-lg transition-colors",
                          catalogView === "list" ? "bg-white text-emerald-600 shadow-xs" : "text-slate-400 hover:text-slate-700"
                        )}
                      >
                        <List size={15} />
                      </button>
                    </div>
                  </div>
                </div>

                {catalogView === "list" && filteredCatalog.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                    {filteredCatalog.map((prod) => (
                      <div key={prod.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-12 w-12 rounded-xl bg-slate-50 border border-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                            {prod.image_url ? (
                              <img src={prod.image_url} alt={prod.name} className="h-full w-full object-contain" loading="lazy" />
                            ) : (
                              <Package size={18} className="text-slate-300" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">{prod.name}</p>
                            <p className="text-xs text-slate-500 truncate">
                              {prod.category || "Geral"} · Stock: {prod.stock}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-sm font-black text-slate-900 whitespace-nowrap">
                            {Number(prod.price).toLocaleString("pt-MZ")} {prod.currency || "MT"}
                          </span>
                          {role === "owner" && (
                            <button
                              type="button"
                              onClick={() => setProductToDelete(prod)}
                              title={`Apagar ${prod.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {filteredCatalog.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 py-10 text-center text-xs text-slate-500">
                    Nenhum item encontrado com esses filtros.
                  </div>
                )}
              </div>
            );
          })()}
          <div className={cn("grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4", catalogView === "list" && "hidden")}>
            {products
              .filter((prod) => {
                const q = catalogSearch.trim().toLowerCase();
                if (catalogFilter === "in_stock" && Number(prod.stock || 0) <= 0) return false;
                if (catalogFilter === "physical" && prod.type !== "physical" && prod.type !== "package") return false;
                if (catalogFilter === "service" && prod.type !== "service") return false;
                if (catalogFilter === "digital" && prod.type !== "digital") return false;
                if (!q) return true;
                return (
                  prod.name.toLowerCase().includes(q) ||
                  (prod.category || "").toLowerCase().includes(q) ||
                  (prod.description || "").toLowerCase().includes(q)
                );
              })
              .map(prod => (
              <div key={prod.id} className="rounded-2xl border border-slate-200 bg-white shadow-xs flex flex-col justify-between overflow-hidden min-w-0">
                <div className="min-w-0">
                  <div className="relative aspect-[16/10] w-full bg-slate-50 overflow-hidden border-b border-slate-100">
                    {prod.image_url ? (
                      <img src={prod.image_url} alt={prod.name} className="h-full w-full object-contain" loading="lazy" />
                    ) : (
                      <div className="h-full w-full flex flex-col items-center justify-center text-slate-400 gap-1">
                        <Package size={24} className="opacity-60" />
                        <span className="text-[11px] font-medium">Sem foto no WhatsApp</span>
                      </div>
                    )}
                    {prod.type !== "service" && (
                      <span
                        className={cn(
                          "absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-semibold border shadow-xs backdrop-blur-xs",
                          Number(prod.stock || 0) <= 0
                            ? "bg-rose-50/95 text-rose-700 border-rose-200"
                            : Number(prod.stock || 0) <= 5
                              ? "bg-amber-50/95 text-amber-700 border-amber-200"
                              : "bg-emerald-50/95 text-emerald-700 border-emerald-200"
                        )}
                      >
                        {Number(prod.stock || 0) <= 0 ? "Esgotado" : `${prod.stock} un`}
                      </span>
                    )}
                    <label className="absolute bottom-2 right-2 cursor-pointer inline-flex items-center gap-1 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white px-2.5 py-1.5 text-[11px] font-bold backdrop-blur-xs transition-colors min-h-[34px]">
                      {prod.image_url ? "Trocar foto" : "Adicionar foto"}
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        aria-label={`Imagem de ${prod.name}`}
                        className="sr-only"
                        onChange={(event) => {
                          const selected = event.currentTarget.files?.[0];
                          event.currentTarget.value = "";
                          if (selected) void attachProductImage(prod.id, selected);
                        }}
                      />
                    </label>
                  </div>
                  <div className="p-4 pb-2 space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-600 truncate">
                        {prod.category || "Geral"}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant="outline" className="text-[10px] whitespace-nowrap">
                          Stock: {prod.stock}
                        </Badge>
                        {role === "owner" && (
                          <button
                            type="button"
                            onClick={() => setProductToDelete(prod)}
                            title={`Apagar ${prod.name}`}
                            aria-label={`Apagar ${prod.name}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1.5 line-clamp-1">{prod.name}</h3>
                    {formatProductMetadataLine(prod.metadata) && (
                      <p className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-2 py-1">
                        {formatProductMetadataLine(prod.metadata)}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 line-clamp-2">{prod.description || "Sem descrição."}</p>
                  </div>
                </div>
                <div className="p-4 pt-2 space-y-2.5">
                  <div className="flex items-baseline justify-between pt-2 border-t border-slate-100 gap-2">
                    <span className="text-lg sm:text-xl font-black text-slate-900 whitespace-nowrap">{Number(prod.price).toLocaleString("pt-MZ")} {prod.currency || "MT"}</span>
                    <span className="text-[10px] text-emerald-700 font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-50 shrink-0">
                      {prod.type === "digital" ? "Digital" : prod.type === "service" ? "Serviço" : prod.type === "package" ? "Pacote" : "Físico"}
                    </span>
                  </div>
                  {prod.type === "digital" && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 truncate">
                        {prod.deliverable_name ? `Entrega: ${prod.deliverable_name}` : "Entrega pós-pagamento (opcional)"}
                      </span>
                      <label className="cursor-pointer font-bold text-emerald-700 hover:underline shrink-0">
                        {prod.deliverable_name ? "Trocar" : "Anexar"}
                        <input
                          type="file"
                          accept=".pdf,.epub,.jpg,.jpeg,.png,.webp"
                          aria-label={`Ficheiro de ${prod.name}`}
                          className="sr-only"
                          onChange={(event) => {
                            const selected = event.currentTarget.files?.[0];
                            event.currentTarget.value = "";
                            if (selected) void attachProductFile(prod.id, selected);
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Operations Feed */}
      {activeTab === "timeline" && (
        <Card className="border border-slate-100 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg font-black text-slate-900">Linha Temporal de Operações do Agente</CardTitle>
            <CardDescription>Eventos reais executados pelo agente autônomo e administradores em tempo real.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {timeline.map((event, idx) => (
                <div key={idx} className="relative">
                  <div className="absolute -left-6 top-1 h-4 w-4 rounded-full bg-emerald-500 border-2 border-white shadow-sm" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{event.step.toUpperCase()}</span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(event.created_at).toLocaleString("pt-MZ")}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 mt-0.5">{event.description}</p>
                    {event.orders && (
                      <p className="text-xs font-mono text-emerald-600 mt-1">
                        Pedido: {event.orders.order_number} ({event.orders.total_amount} MT)
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {canReviewPayments && approval && (
        <dialog ref={approvalDialog} aria-labelledby="approval-title"
          onCancel={(event) => { event.preventDefault(); if (!approving) setApproval(null); }}
          className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
          <form onSubmit={approveOrder} className="grid gap-4">
            <div>
              <h2 id="approval-title" className="text-lg font-bold">Confirmar pagamento</h2>
              <p className="mt-1 text-sm text-slate-600">Pedido {approval.number} · {approval.amount} {approval.currency}</p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
              {isSellerMethod(approval.method) && <p className="font-semibold">{sellerMethods[approval.method]}</p>}
              {approval.destination && <p>{approval.destination.name} · {approval.destination.recipient}</p>}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input className="mt-1" type="checkbox" name="verified" required disabled={approving} />
              Confirmei no prestador o recebimento deste valor na conta da loja.
            </label>
            {approvalError && <p role="alert" className="text-sm text-red-700">{approvalError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={approving} onClick={() => setApproval(null)}>Cancelar</Button>
              <Button type="submit" disabled={approving}>{approving ? "A confirmar…" : "Confirmar pagamento"}</Button>
            </div>
          </form>
        </dialog>
      )}

      {canReviewPayments && rejection && <dialog ref={rejectionDialog} aria-labelledby="rejection-title"
        onCancel={(event) => { event.preventDefault(); if (!rejecting) setRejection(null); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
        <form onSubmit={rejectProof} className="grid gap-4">
          <h2 id="rejection-title" className="text-lg font-bold">Rejeitar comprovativo</h2>
          <label className="grid gap-1 text-sm font-medium">Motivo a comunicar ao cliente
            <Input name="reason" required minLength={3} maxLength={250} disabled={rejecting}
              defaultValue={rejection.mismatch ? "O destinatário do comprovativo difere dos dados do pedido." : ""} />
          </label>
          {rejectionError && <p role="alert" className="text-sm text-red-700">{rejectionError}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={rejecting} onClick={() => setRejection(null)}>Cancelar</Button>
            <Button type="submit" disabled={rejecting} className="bg-red-700 hover:bg-red-800">{rejecting ? "A rejeitar…" : "Rejeitar comprovativo"}</Button>
          </div>
        </form>
      </dialog>}

      <BarcodeScannerModal
        open={barcodeScannerOpen}
        onClose={() => {
          setBarcodeScannerOpen(false);
          setQuickBarcodeMode(false);
        }}
        title={quickBarcodeMode ? "Cadastro por código de barras" : "Ler código de barras do produto"}
        subtitle={
          quickBarcodeMode
            ? "Lê o código para abrir o cadastro rápido do produto."
            : "O código vai preencher automaticamente o campo SKU / Código."
        }
        onDetected={(code) => {
          if (quickBarcodeMode) {
            setQuickBarcodeMode(false);
            setBarcodeScannerOpen(false);
            setQuickProduct({ sku: code, name: "", price: "", stock: "1", category: "Geral" });
          } else {
            setNewProduct((prev) => ({ ...prev, sku: code }));
            toast.success(`Código lido: ${code}`);
          }
        }}
      />

      {quickProduct && createPortal(
        <div
          className="fixed inset-0 z-[9990] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cadastro rápido por código de barras"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!quickProduct.name.trim() || !quickProduct.price.trim()) {
                toast.error("Indica o nome e o preço do produto.");
                return;
              }
              setSavingQuickProduct(true);
              try {
                const formData = new FormData();
                formData.append("name", quickProduct.name.trim());
                formData.append("price", String(Number(quickProduct.price)));
                formData.append("currency", "MT");
                formData.append("category", quickProduct.category.trim() || "Geral");
                formData.append("stock", String(Math.max(0, Math.floor(Number(quickProduct.stock) || 0))));
                formData.append("sku", quickProduct.sku.trim());
                formData.append("type", "physical");
                formData.append("track_stock", "true");
                const res = await commerceFetch("/api/commerce/products", {
                  method: "POST",
                  body: formData,
                });
                if (!res?.success) throw new Error(res?.error || "Não foi possível cadastrar o produto.");
                toast.success(`Produto "${quickProduct.name.trim()}" cadastrado!`);
                await fetchData(true);
                setQuickProduct(null);
              } catch (err: any) {
                toast.error(err?.message || "Erro ao cadastrar produto.");
              } finally {
                setSavingQuickProduct(false);
              }
            }}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Cadastro rápido</h2>
                <p className="text-xs text-slate-500">Produto pronto a usar no PDV e na loja.</p>
              </div>
              <button
                type="button"
                onClick={() => setQuickProduct(null)}
                className="h-8 w-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Fechar"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ScanBarcode size={18} className="text-emerald-700 shrink-0" />
                <span className="font-mono font-bold text-sm text-emerald-900 truncate">{quickProduct.sku}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuickProduct(null);
                  setQuickBarcodeMode(true);
                  setBarcodeScannerOpen(true);
                }}
                className="text-xs font-semibold text-emerald-700 hover:underline shrink-0"
              >
                Ler outro
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700">Nome do produto *</label>
                <Input
                  autoFocus
                  required
                  value={quickProduct.name}
                  onChange={(e) => setQuickProduct({ ...quickProduct, name: e.target.value })}
                  placeholder="Ex.: Coca-Cola 2L"
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700">Preço (MT) *</label>
                  <Input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={quickProduct.price}
                    onChange={(e) => setQuickProduct({ ...quickProduct, price: e.target.value })}
                    placeholder="120"
                    className="h-11 rounded-xl"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Stock</label>
                  <Input
                    type="number"
                    min="0"
                    value={quickProduct.stock}
                    onChange={(e) => setQuickProduct({ ...quickProduct, stock: e.target.value })}
                    placeholder="10"
                    className="h-11 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Categoria</label>
                <Input
                  value={quickProduct.category}
                  onChange={(e) => setQuickProduct({ ...quickProduct, category: e.target.value })}
                  placeholder="Ex.: Bebidas, Mercearia"
                  className="h-11 rounded-xl"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={savingQuickProduct}
                onClick={() => setQuickProduct(null)}
                className="flex-1 h-11 rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingQuickProduct}
                className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {savingQuickProduct ? "A guardar…" : "Guardar produto"}
              </Button>
            </div>
          </form>
        </div>,
        document.body,
      )}

      {canManageSales && deliveryTracker && <dialog ref={deliveryTrackerDialog} aria-labelledby="delivery-tracker-title"
        onCancel={(event) => { event.preventDefault(); if (!sendingDeliveryStage) setDeliveryTracker(null); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
        <form onSubmit={submitDeliveryStage} className="grid gap-4">
          <div>
            <h2 id="delivery-tracker-title" className="text-lg font-bold">Estado de entrega — {deliveryTracker.order_number}</h2>
            <p className="text-xs text-slate-500 mt-0.5">O bot envia automaticamente uma mensagem elegante para o cliente no WhatsApp.</p>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {([
              { id: "preparing", label: "📦 A preparar", desc: "A equipa está a preparar o pedido." },
              { id: "ready_for_pickup", label: "🛍️ Pronto para levantamento", desc: "Disponível para o cliente levantar." },
              { id: "in_transit", label: "🛵 Em transporte (delivery)", desc: "Já saiu com o entregador." },
              { id: "delivered", label: "✅ Entregue", desc: "Confirma entrega final e fecha o pedido." },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDeliveryStage(opt.id)}
                className={cn(
                  "text-left rounded-xl border px-3.5 py-2.5 transition-all",
                  deliveryStage === opt.id
                    ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500/30"
                    : "border-slate-200 hover:bg-slate-50",
                )}
              >
                <div className="text-sm font-semibold text-slate-900">{opt.label}</div>
                <div className="text-xs text-slate-500">{opt.desc}</div>
              </button>
            ))}
          </div>
          <label className="grid gap-1 text-sm font-medium text-slate-700">
            Nota opcional para o cliente
            <Input
              value={deliveryNote}
              onChange={(e) => setDeliveryNote(e.target.value)}
              maxLength={280}
              disabled={sendingDeliveryStage}
              placeholder="Ex.: Entregador Carlos · chega em ~20 min"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="grid gap-1 text-xs font-semibold text-slate-600">
              Taxa / Bairro (opcional)
              <Input
                value={deliveryFeeText}
                onChange={(e) => setDeliveryFeeText(e.target.value)}
                maxLength={80}
                placeholder="Ex.: 150 MT · Polana"
                className="h-9 text-xs"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600">
              WhatsApp do entregador (guardado)
              <Input
                value={courierPhone}
                onChange={(e) => setCourierPhone(e.target.value)}
                maxLength={20}
                placeholder="Ex.: 258841234567"
                className="h-9 text-xs"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const itemsText = (deliveryTracker.order_items ?? [])
                    .map((it) => `${it.quantity}x ${it.product_name}`)
                    .join(", ");
                  const courierText = [
                    `Entrega #${deliveryTracker.order_number}`,
                    `Cliente: ${deliveryTracker.customer_name || "Cliente"}`,
                    deliveryTracker.customer_phone ? `Tel: ${deliveryTracker.customer_phone}` : null,
                    itemsText ? `Itens: ${itemsText}` : null,
                    `Total: ${Number(deliveryTracker.total_amount).toLocaleString("pt-MZ")} ${deliveryTracker.currency || "MT"} (${deliveryTracker.status === "fulfilled" ? "Entregue" : "Pago"})`,
                    deliveryFeeText.trim() ? `Taxa/Bairro: ${deliveryFeeText.trim()}` : null,
                    deliveryNote.trim() ? `Obs: ${deliveryNote.trim()}` : null,
                  ].filter(Boolean).join("\n");
                  try {
                    await navigator.clipboard.writeText(courierText);
                    toast.success("Resumo copiado para enviar ao entregador!");
                  } catch {
                    toast.info(courierText);
                  }
                }}
                className="rounded-xl text-xs font-semibold gap-1.5"
              >
                <Copy size={13} /> Copiar
              </Button>
              {courierPhone.replace(/\D/g, "").length >= 9 && (
                <a
                  href={(() => {
                    const itemsText = (deliveryTracker.order_items ?? [])
                      .map((it) => `${it.quantity}x ${it.product_name}`)
                      .join(", ");
                    const courierText = [
                      `Entrega #${deliveryTracker.order_number}`,
                      `Cliente: ${deliveryTracker.customer_name || "Cliente"}`,
                      deliveryTracker.customer_phone ? `Tel: ${deliveryTracker.customer_phone}` : null,
                      itemsText ? `Itens: ${itemsText}` : null,
                      `Total: ${Number(deliveryTracker.total_amount).toLocaleString("pt-MZ")} ${deliveryTracker.currency || "MT"} (${deliveryTracker.status === "fulfilled" ? "Entregue" : "Pago"})`,
                      deliveryFeeText.trim() ? `Taxa/Bairro: ${deliveryFeeText.trim()}` : null,
                      deliveryNote.trim() ? `Obs: ${deliveryNote.trim()}` : null,
                    ].filter(Boolean).join("\n");
                    const digits = courierPhone.replace(/\D/g, "");
                    return `https://wa.me/${digits.length === 9 ? "258" + digits : digits}?text=${encodeURIComponent(courierText)}`;
                  })()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-bold"
                >
                  <MessageSquare size={13} /> Enviar p/ entregador
                </a>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={sendingDeliveryStage} onClick={() => setDeliveryTracker(null)}>Cancelar</Button>
              <Button type="submit" disabled={sendingDeliveryStage} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {sendingDeliveryStage ? "A enviar…" : "Atualizar e avisar no WhatsApp"}
              </Button>
            </div>
          </div>
        </form>
      </dialog>}

      {canManageSales && deliveryReview && <dialog ref={deliveryDialog} aria-labelledby="delivery-review-title"
        onCancel={(event) => { event.preventDefault(); if (!confirmingDelivery) setDeliveryReview(null); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
        <form onSubmit={confirmDelivery} className="grid gap-4">
          <h2 id="delivery-review-title" className="text-lg font-bold">Rever entrega do pedido {deliveryReview.order_number}</h2>
          <p className="text-sm text-amber-800">{deliveryReview.delivery_error || "Envio por confirmar"}</p>
          <p className="text-sm text-slate-700">{role === "operator"
            ? "Confirma a receção com o cliente ou com quem acompanha a conversa da empresa antes de registar a entrega."
            : "Confere a conversa do cliente e regista a entrega depois de confirmares a receção de todos os itens."}</p>
          {role === "owner" && deliveryReview.customer_phone && <Link to={`/messages?phone=${encodeURIComponent(deliveryReview.customer_phone)}`}
            target="_blank" rel="noopener noreferrer" className="text-sm text-emerald-800 underline">Abrir conversa</Link>}
          <label className="flex items-start gap-2 text-sm font-medium">
            <input className="mt-1" type="checkbox" name="received" required disabled={confirmingDelivery} />
            Confirmei que o cliente recebeu todos os ficheiros ou conteúdos do pedido.
          </label>
          {deliveryReviewError && <p role="alert" className="text-sm text-red-700">{deliveryReviewError}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={confirmingDelivery} onClick={() => setDeliveryReview(null)}>Cancelar</Button>
            <Button type="submit" disabled={confirmingDelivery}>{confirmingDelivery ? "A registar…" : "Confirmar entrega"}</Button>
          </div>
        </form>
      </dialog>}

      {canManageSales && cancellation && <dialog ref={cancellationDialog} aria-labelledby="cancellation-title" aria-describedby="cancellation-description"
        onCancel={(event) => { event.preventDefault(); if (!cancelling) setCancellation(null); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
        <form onSubmit={cancelOrder} className="grid gap-4">
          <h2 id="cancellation-title" className="text-lg font-bold">Cancelar pedido {cancellation.order_number}?</h2>
          <p id="cancellation-description" className="text-sm text-slate-700">O pedido fica marcado como cancelado. Se tiver uma reserva de stock ativa, as unidades voltam ao stock disponível.</p>
          {cancellationError && <p role="alert" className="text-sm text-red-700">{cancellationError.message}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" autoFocus disabled={cancelling} onClick={() => setCancellation(null)}>
              {cancellationError?.blocked ? "Fechar" : "Manter pedido"}
            </Button>
            <Button type="submit" variant="danger" disabled={cancelling || cancellationError?.blocked}>
              {cancelling ? "A cancelar…" : "Confirmar cancelamento"}
            </Button>
          </div>
        </form>
      </dialog>}

      {/* Quick Manual Order Modal */}
      {canManageSales && showOrderModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg shadow-2xl bg-white max-h-[90vh] overflow-y-auto">
            <form onSubmit={handleCreateOrder}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-xl font-black text-slate-900">Novo Pedido (Venda Rápida)</CardTitle>
                    <CardDescription>Registe uma venda manual e envie as instruções de pagamento ao cliente.</CardDescription>
                  </div>
                  <Button type="button" variant="ghost" size="icon" onClick={() => setShowOrderModal(false)}>
                    <X size={18} />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {contactsList.length > 0 && (
                  <div>
                    <label className="text-xs font-bold text-slate-700">Selecionar Cliente Existente (Opcional)</label>
                    <select
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      value={newOrder.contactId}
                      onChange={(e) => {
                        const chosen = contactsList.find((c) => c.id === e.target.value);
                        setNewOrder((prev) => ({
                          ...prev,
                          contactId: e.target.value,
                          customerName: chosen?.name || prev.customerName,
                          customerPhone: chosen?.phone || prev.customerPhone
                        }));
                      }}
                    >
                      <option value="">-- Escrever dados manualmente --</option>
                      {contactsList.map((c) => (
                        <option key={c.id} value={c.id}>
                          {(c.name && c.name.trim()) ? `${c.name} (+${c.phone})` : `+${c.phone}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700">Nome do Cliente</label>
                    <Input
                      placeholder="Ex: Maria Silva"
                      value={newOrder.customerName}
                      onChange={(e) => setNewOrder({ ...newOrder, customerName: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">WhatsApp do Cliente *</label>
                    <Input
                      required
                      placeholder="Ex: 841234567 ou 25884..."
                      value={newOrder.customerPhone}
                      onChange={(e) => setNewOrder({ ...newOrder, customerPhone: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-slate-700">Produto / Serviço *</label>
                    <select
                      required
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      value={newOrder.productId}
                      onChange={(e) => setNewOrder({ ...newOrder, productId: e.target.value })}
                    >
                      <option value="">Seleciona um produto...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.price} {p.currency || "MT"} ({p.stock} disp.)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700">Qtd *</label>
                    <Input
                      type="number"
                      min={1}
                      max={999}
                      required
                      value={newOrder.quantity}
                      onChange={(e) => setNewOrder({ ...newOrder, quantity: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700">Método de Pagamento</label>
                  <select
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    value={newOrder.paymentMethod}
                    onChange={(e) => setNewOrder({ ...newOrder, paymentMethod: e.target.value })}
                  >
                    <option value="">Método padrão da loja</option>
                    <option value="mpesa">M-Pesa</option>
                    <option value="emola">e-Mola</option>
                    <option value="bank_transfer">Transferência Bancária</option>
                  </select>
                </div>

                <label className="flex items-center gap-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3 py-2.5 text-xs font-semibold text-emerald-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newOrder.sendWhatsApp}
                    onChange={(e) => setNewOrder({ ...newOrder, sendWhatsApp: e.target.checked })}
                  />
                  Enviar resumo do pedido e instruções de pagamento no WhatsApp do cliente
                </label>
              </CardContent>
              <div className="p-6 border-t border-slate-100 flex justify-end gap-3 bg-slate-50">
                <Button type="button" variant="ghost" disabled={savingOrder} onClick={() => setShowOrderModal(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={savingOrder} className="bg-emerald-600 hover:bg-emerald-700 font-bold">
                  {savingOrder ? "A criar pedido..." : "Criar Pedido"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Delete Order Confirmation Modal */}
      {role === "owner" && orderToDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md shadow-2xl bg-white">
            <CardHeader>
              <CardTitle className="text-lg font-black text-slate-900">Apagar pedido {orderToDelete.order_number}?</CardTitle>
              <CardDescription>
                Tens a certeza que queres apagar este pedido de <strong>{orderToDelete.customer_name || orderToDelete.customer_phone}</strong>? Esta ação não pode ser desfeita e liberta qualquer reserva de stock associada.
              </CardDescription>
            </CardHeader>
            <div className="p-6 pt-2 flex justify-end gap-3">
              <Button variant="ghost" disabled={deletingOrder} onClick={() => setOrderToDelete(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                disabled={deletingOrder}
                onClick={() => void handleDeleteOrder()}
                className="font-bold"
              >
                {deletingOrder ? "A apagar..." : "Apagar pedido"}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Delete Product Confirmation Modal */}
      {role === "owner" && productToDelete && createPortal(
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <Card className="w-full max-w-md shadow-2xl bg-white">
            <CardHeader>
              <CardTitle className="text-lg font-black text-slate-900">Apagar produto?</CardTitle>
              <CardDescription>
                Tem a certeza que deseja apagar <strong>{productToDelete.name}</strong>? Se houver reservas ativas neste produto, a remoção será bloqueada.
              </CardDescription>
            </CardHeader>
            <div className="p-6 pt-2 flex justify-end gap-3">
              <Button variant="ghost" disabled={deletingProduct} onClick={() => setProductToDelete(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                disabled={deletingProduct}
                onClick={() => void handleDeleteProduct()}
                className="font-bold"
              >
                {deletingProduct ? "A apagar..." : "Confirmar remoção"}
              </Button>
            </div>
          </Card>
        </div>,
        document.body
      )}

      {/* New Product Modal */}
      {canManageSales && showProductModal && createPortal(
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Novo Produto ou Serviço"
        >
          <div className="w-full max-w-4xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl bg-white flex flex-col overflow-hidden">
            <div className="p-4 sm:px-6 sm:py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-slate-900">{nicheCopy.modalTitle}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Preenche os dados e vê como o cliente recebe no WhatsApp.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => { setProductFile(null); setProductImageFile(null); setShowProductModal(false); }}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 overscroll-contain">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
                {/* Form column */}
                <div className="lg:col-span-7 space-y-4 min-w-0">
                  <div>
                    <label className="text-xs font-bold text-slate-700">Nome do Produto</label>
                    <Input
                      placeholder={nicheCopy.namePlaceholder}
                      value={newProduct.name}
                      onChange={e => setNewProduct({ ...newProduct, name: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700">Preço (MT)</label>
                      <Input
                        type="number"
                        placeholder="Ex: 15000"
                        value={newProduct.price}
                        onChange={e => setNewProduct({ ...newProduct, price: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700">Stock</label>
                      <Input
                        type="number"
                        placeholder="Ex: 10"
                        value={newProduct.stock}
                        onChange={e => setNewProduct({ ...newProduct, stock: e.target.value })}
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="text-xs font-bold text-slate-700">Categoria</label>
                      <Input
                        placeholder={nicheCopy.categoryPlaceholder}
                        value={newProduct.category}
                        onChange={e => setNewProduct({ ...newProduct, category: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Smart Stock fields */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700">Stock mínimo</label>
                      <Input
                        type="number"
                        min="0"
                        placeholder="Ex: 5"
                        value={newProduct.min_stock}
                        onChange={e => setNewProduct({ ...newProduct, min_stock: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700">Custo unit. (MT)</label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Opcional"
                        value={newProduct.unit_cost}
                        onChange={e => setNewProduct({ ...newProduct, unit_cost: e.target.value })}
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="text-xs font-bold text-slate-700">SKU / Código de barras</label>
                      <div className="flex gap-1.5">
                        <Input
                          placeholder="Opcional"
                          value={newProduct.sku}
                          onChange={e => setNewProduct({ ...newProduct, sku: e.target.value })}
                          className="font-mono"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setBarcodeScannerOpen(true)}
                          className="shrink-0 px-2.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                          title="Ler código de barras com câmara ou leitor USB"
                          aria-label="Ler código de barras"
                        >
                          <ScanBarcode size={16} />
                        </Button>
                      </div>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newProduct.track_stock}
                      onChange={e => setNewProduct({ ...newProduct, track_stock: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    Controlar stock deste produto
                  </label>

                  <div>
                    <label className="text-xs font-bold text-slate-700">Tipo de Produto</label>
                    <select
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      value={newProduct.type}
                      onChange={e => {
                        const nextType = e.target.value;
                        if (nextType !== "digital") setProductFile(null);
                        setNewProduct({ ...newProduct, type: nextType });
                      }}
                    >
                      <option value="physical">Produto físico (entrega manual)</option>
                      <option value="digital">Produto digital (entrega automática após pagamento)</option>
                      <option value="service">Serviço</option>
                      <option value="package">Pacote</option>
                    </select>
                  </div>

                  {nicheFields.length > 0 && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
                      <p className="text-xs font-bold text-emerald-900">Detalhes específicos deste modo</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {nicheFields.map((field) => (
                          <div key={field.key}>
                            <label className="text-[11px] font-bold text-slate-700">{field.label}</label>
                            {field.type === "select" ? (
                              <select
                                className="w-full h-9 mt-1 px-2.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                                value={productMetadata[field.key] || ""}
                                onChange={(e) => setProductMetadata({ ...productMetadata, [field.key]: e.target.value })}
                              >
                                {(field.options || []).map((opt) => (
                                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                              </select>
                            ) : (
                              <Input
                                className="h-9 mt-1 text-xs bg-white"
                                placeholder={field.placeholder}
                                value={productMetadata[field.key] || ""}
                                onChange={(e) => setProductMetadata({ ...productMetadata, [field.key]: e.target.value })}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-bold text-slate-700">Descrição Comercial</label>
                    <textarea
                      className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      rows={2}
                      placeholder={nicheCopy.descPlaceholder}
                      value={newProduct.description}
                      onChange={e => setNewProduct({ ...newProduct, description: e.target.value })}
                    />
                  </div>

                  {/* Single showcase image input */}
                  <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-800">Foto do catálogo (enviada no WhatsApp)</p>
                        <p className="text-[11px] text-slate-500">JPEG, PNG ou WebP até 5 MB · opcional</p>
                      </div>
                      <label className="cursor-pointer inline-flex items-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold shrink-0">
                        {productImageFile ? "Trocar foto" : "Escolher foto"}
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp"
                          className="sr-only"
                          onChange={(event) => setProductImageFile(event.currentTarget.files?.[0] ?? null)}
                        />
                      </label>
                    </div>
                    {productImageFile && (
                      <div className="flex items-center justify-between text-[11px] text-emerald-800 bg-white rounded-lg px-2.5 py-1.5 border border-emerald-200">
                        <span className="truncate font-medium">{productImageFile.name}</span>
                        <button type="button" onClick={() => setProductImageFile(null)} className="text-red-600 font-bold ml-2 shrink-0">
                          Remover
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Digital delivery section (strictly separated) */}
                  {newProduct.type === "digital" && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                      <p className="text-xs font-bold text-slate-800">Entrega automática (só após pagamento aprovado)</p>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Ficheiro privado para o cliente (PDF, EPUB ou imagem, até 20 MB)
                        <Input
                          type="file"
                          accept=".pdf,.epub,.jpg,.jpeg,.png,.webp"
                          className="mt-1 bg-white"
                          onChange={(event) => setProductFile(event.currentTarget.files?.[0] ?? null)}
                        />
                      </label>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600">Link ou instrução de entrega</label>
                        <textarea
                          className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20 mt-1"
                          rows={2}
                          placeholder="Link de download, código de licença ou instrução..."
                          value={newProduct.digital_content}
                          onChange={e => setNewProduct({ ...newProduct, digital_content: e.target.value })}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Live WhatsApp preview column */}
                <div className="lg:col-span-5 min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Pré-visualização no WhatsApp
                  </p>
                  <div className="rounded-2xl border border-slate-200 bg-[#efeae2] p-3">
                    <div className="w-full max-w-[320px] mx-auto rounded-xl bg-white shadow-xs overflow-hidden text-xs text-slate-900">
                      {productImagePreviewUrl ? (
                        <img
                          src={productImagePreviewUrl}
                          alt="Pré-visualização"
                          className="w-full aspect-[16/10] object-cover"
                        />
                      ) : (
                        <div className="w-full aspect-[16/10] bg-slate-100 flex items-center justify-center text-[11px] text-slate-400">
                          Sem foto (enviado só como texto)
                        </div>
                      )}
                      <div className="p-3 space-y-1.5 leading-relaxed">
                        <p className="font-bold text-slate-900">🔎 Preço e stock no catálogo</p>
                        <p>
                          <strong>1. {newProduct.name.trim() || "Nome do produto"}</strong><br />
                          💰 {newProduct.price ? Number(newProduct.price).toLocaleString("pt-MZ") : "0"} MT · {newProduct.stock || "0"} em stock
                        </p>
                        {formatProductMetadataLine(productMetadata) && (
                          <p className="text-emerald-800 font-medium">{formatProductMetadataLine(productMetadata)}</p>
                        )}
                        {newProduct.description.trim() && (
                          <p className="italic text-slate-600">{newProduct.description.trim()}</p>
                        )}
                        <p className="text-slate-700 pt-1">
                          Responde com <strong>1</strong> para encomendar (ou <strong>0</strong> para cancelar).
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 sm:px-6 sm:py-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3 bg-slate-50 shrink-0">
              <Button variant="ghost" className="min-h-[42px]" onClick={() => { setProductFile(null); setProductImageFile(null); setShowProductModal(false); }}>
                Cancelar
              </Button>
              <Button onClick={handleCreateProduct} disabled={savingProduct} className="bg-emerald-600 hover:bg-emerald-700 font-bold min-h-[42px]">
                {savingProduct ? "A guardar..." : "Guardar produto"}
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Order Specific Timeline Modal */}
      {selectedOrderTimeline && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg shadow-2xl bg-white max-h-[80vh] flex flex-col">
            <CardHeader className="border-b border-slate-100">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg font-black text-slate-900">
                  Histórico do Pedido {selectedOrderTimeline.orderNumber}
                </CardTitle>
                <Button variant="ghost" size="icon" onClick={() => setSelectedOrderTimeline(null)}>
                  <X size={18} />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-6 overflow-y-auto space-y-4">
              <div className="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {selectedOrderTimeline.events.map((ev, i) => (
                  <div key={i} className="relative">
                    <div className="absolute -left-6 top-1 h-4 w-4 rounded-full bg-emerald-500 border-2 border-white shadow-sm" />
                    <p className="text-xs font-bold text-slate-800">{ev.step.toUpperCase()}</p>
                    <p className="text-sm text-slate-600 mt-0.5">{ev.description}</p>
                    <p className="text-[10px] text-slate-400 mt-1">{new Date(ev.created_at).toLocaleString("pt-MZ")}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="mt-6">
        <RecoveryVipCard />
      </div>
    </div>
  );
}

