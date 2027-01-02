import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  ExternalLink,
  Globe,
  ImagePlus,
  Instagram,
  LayoutGrid,
  Lock,
  MapPin,
  MessageCircle,
  Monitor,
  Navigation,
  Printer,
  QrCode,
  Save,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { usePlanAccess } from "../lib/usePlanAccess";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/Card";

type StoreTemplate = "store" | "offer" | "menu";

interface StoreSettingsForm {
  slug: string;
  display_name: string;
  tagline: string;
  template: StoreTemplate;
  theme_color: string;
  logo_url: string;
  whatsapp_phone: string;
  location_text: string;
  is_published: boolean;
  show_stock_badge: boolean;
  accepts_mpesa: boolean;
  accepts_emola: boolean;
  accepts_cash: boolean;
  cover_image_url: string;
  opening_hours_text: string;
  open_hour: string;
  close_hour: string;
  instagram_url: string;
  tiktok_url: string;
  maps_url: string;
}

interface MergedProductRow {
  product: {
    id: string;
    name: string;
    description: string;
    price: number;
    currency: string;
    category: string | null;
    stock: number;
    track_stock: boolean;
    image_url: string | null;
  };
  page: {
    slug: string;
    headline: string | null;
    subheadline: string | null;
    benefits_json: string[] | null;
    cta_label: string | null;
    is_published: boolean;
  } | null;
}

const COLOR_SWATCHES = ["#10b981", "#0f172a", "#2563eb", "#e11d48"];

const TEMPLATES: Array<{ id: StoreTemplate; label: string; desc: string; icon: any }> = [
  { id: "store", label: "Loja", desc: "Grelha moderna 2 colunas com pesquisa e filtro.", icon: Store },
  { id: "offer", label: "Oferta", desc: "Landing page de conversão com destaque principal.", icon: Sparkles },
  { id: "menu", label: "Menu", desc: "Lista limpa por categoria para restaurantes/takeaway.", icon: UtensilsCrossed },
];

function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export default function PagesManager() {
  const { hasFeature, loading: planLoading } = usePlanAccess();
  const [hasAccess, setHasAccess] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<StoreSettingsForm>({
    slug: "",
    display_name: "",
    tagline: "",
    template: "store",
    theme_color: "#10b981",
    logo_url: "",
    whatsapp_phone: "",
    location_text: "",
    is_published: false,
    show_stock_badge: true,
    accepts_mpesa: true,
    accepts_emola: true,
    accepts_cash: true,
    cover_image_url: "",
    opening_hours_text: "",
    open_hour: "",
    close_hour: "",
    instagram_url: "",
    tiktok_url: "",
    maps_url: "",
  });
  const [metrics, setMetrics] = useState<{ views: number; whatsappClicks: number; ordersCreated: number }>({
    views: 0,
    whatsappClicks: 0,
    ordersCreated: 0,
  });
  const [qrOpen, setQrOpen] = useState(false);

  const [products, setProducts] = useState<MergedProductRow[]>([]);
  const [editing, setEditing] = useState<MergedProductRow | null>(null);
  const [prodSlug, setProdSlug] = useState("");
  const [prodHeadline, setProdHeadline] = useState("");
  const [prodSubheadline, setProdSubheadline] = useState("");
  const [prodBenefits, setProdBenefits] = useState("");
  const [prodCta, setProdCta] = useState("Comprar agora no WhatsApp");
  const [prodPublished, setProdPublished] = useState(true);
  const [savingProd, setSavingProd] = useState(false);
  const [previewMode, setPreviewMode] = useState<"mobile" | "desktop">("mobile");

  const loadAll = async () => {
    setLoading(true);
    try {
      const [sRes, pRes, mRes] = await Promise.all([
        apiFetch("/api/pages/settings"),
        apiFetch("/api/pages/products").catch(() => ({ success: false, data: [] })),
        apiFetch("/api/pages/metrics").catch(() => ({ success: false, data: null })),
      ]);
      if (mRes?.success && mRes.data) {
        setMetrics({
          views: Number(mRes.data.views || 0),
          whatsappClicks: Number(mRes.data.whatsappClicks || 0),
          ordersCreated: Number(mRes.data.ordersCreated || 0),
        });
      }
      if (sRes?.success) {
        setHasAccess(Boolean(sRes.hasAccess || hasFeature("pages")));
        setMigrationPending(Boolean(sRes.migrationPending));
        const d = sRes.data;
        const defs = sRes.defaults ?? {};
        const fallbackName = defs.display_name || "Minha Loja";
        setSlugTouched(Boolean(d?.slug));
        setForm({
          slug: d?.slug || slugify(fallbackName),
          display_name: d?.display_name || fallbackName,
          tagline: d?.tagline || "",
          template: (d?.template as StoreTemplate) || "store",
          theme_color: d?.theme_color || "#10b981",
          logo_url: d?.logo_url || defs.logo_url || "",
          whatsapp_phone: d?.whatsapp_phone || defs.whatsapp_phone || "",
          location_text: d?.location_text || defs.location_text || "",
          is_published: Boolean(d?.is_published),
          show_stock_badge: d?.show_stock_badge !== false,
          accepts_mpesa: d?.accepts_mpesa !== false,
          accepts_emola: d?.accepts_emola !== false,
          accepts_cash: d?.accepts_cash !== false,
          cover_image_url: d?.cover_image_url || "",
          opening_hours_text: d?.opening_hours_text || defs.opening_hours_text || "",
          open_hour: d?.open_hour !== null && d?.open_hour !== undefined ? String(d.open_hour) : "",
          close_hour: d?.close_hour !== null && d?.close_hour !== undefined ? String(d.close_hour) : "",
          instagram_url: d?.instagram_url || "",
          tiktok_url: d?.tiktok_url || "",
          maps_url: d?.maps_url || "",
        });
      }
      if (pRes?.success) {
        setProducts(pRes.data ?? []);
        if (pRes.migrationPending) setMigrationPending(true);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar AgentX Pages.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canPublish = hasAccess || hasFeature("pages");
  const publicUrl = `${window.location.origin}/loja/${form.slug || "minha-loja"}`;

  const handleLogoUpload = async (file: File) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Usa uma imagem PNG, JPEG ou WebP.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error("A imagem da logo deve ter no máximo 3 MB.");
      return;
    }
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("logo", file);
      const res = await apiFetch("/api/company/logo", {
        method: "POST",
        body: fd,
      });
      const url = res?.url || res?.data?.logo_url || res?.logo_url;
      if (!res?.success || !url) {
        throw new Error(res?.error || "Não foi possível enviar a logo.");
      }
      setForm((prev) => ({ ...prev, logo_url: url }));
      toast.success("Logo carregada! Clica em Guardar Configurações.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar logo.");
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      toast.success("Link da loja copiado!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const handleSaveSettings = async (publishOverride?: boolean) => {
    if (!form.display_name.trim() || !form.slug.trim()) {
      toast.error("Preenche o nome da loja e o slug.");
      return;
    }
    const targetPublished = typeof publishOverride === "boolean" ? publishOverride : form.is_published;
    if (targetPublished && !canPublish) {
      toast.error("Ativa o Add-on AgentX Pages (390 MT/mês) ou o plano Enterprise em Planos para publicar a loja.");
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form, is_published: targetPublished };
      const res = await apiFetch("/api/pages/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao guardar loja.");
      setMigrationPending(false);
      const savedPublished = Boolean(res.data?.is_published ?? targetPublished);
      setForm((prev) => ({
        ...prev,
        slug: res.data?.slug || prev.slug,
        is_published: savedPublished,
      }));
      toast.success(
        savedPublished
          ? "Loja publicada! Já está disponível no link público."
          : "Rascunho da loja guardado!"
      );
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível guardar as configurações.");
    } finally {
      setSaving(false);
    }
  };

  const openProductEditor = (row: MergedProductRow) => {
    setEditing(row);
    setProdSlug(row.page?.slug || slugify(row.product.name));
    setProdHeadline(row.page?.headline || row.product.name);
    setProdSubheadline(row.page?.subheadline || row.product.description || "");
    setProdBenefits((row.page?.benefits_json ?? []).join("\n"));
    setProdCta(row.page?.cta_label || "Comprar agora no WhatsApp");
    setProdPublished(row.page?.is_published !== false);
  };

  const handleSaveProductPage = async () => {
    if (!editing) return;
    setSavingProd(true);
    try {
      const benefits = prodBenefits
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6);
      const res = await apiFetch(`/api/pages/products/${encodeURIComponent(editing.product.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          slug: prodSlug,
          headline: prodHeadline,
          subheadline: prodSubheadline,
          benefits_json: benefits,
          cta_label: prodCta,
          is_published: prodPublished,
        }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao guardar página do produto.");
      toast.success(`Página de "${editing.product.name}" guardada!`);
      setProducts((prev) =>
        prev.map((r) => (r.product.id === editing.product.id ? { ...r, page: res.data } : r))
      );
      setEditing(null);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível guardar a página do produto.");
    } finally {
      setSavingProd(false);
    }
  };

  return (
    <div className="space-y-5 pb-24 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              AgentX Pages
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                form.is_published
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                  : "bg-amber-50 text-amber-700 border-amber-200/80"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  form.is_published ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {form.is_published ? "Página publicada" : "Rascunho"}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Cria a tua loja online e páginas de venda por produto com pedido direto no WhatsApp.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {form.slug && (
            <>
              <Button variant="outline" size="sm" onClick={() => void handleCopyLink()} className="rounded-xl h-9 bg-white border-slate-200 font-semibold text-xs">
                {copied ? <Check size={14} className="mr-1.5 text-emerald-600" /> : <Copy size={14} className="mr-1.5" />}
                Copiar link
              </Button>
              <Button variant="outline" size="sm" onClick={() => setQrOpen(true)} className="rounded-xl h-9 bg-white border-slate-200 font-semibold text-xs">
                <QrCode size={14} className="mr-1.5 text-slate-700" />
                QR Code
              </Button>
              {form.is_published && (
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  Abrir <ExternalLink size={13} />
                </a>
              )}
            </>
          )}
          <Button
            onClick={() => void handleSaveSettings(form.is_published ? undefined : true)}
            disabled={saving || loading || (!form.is_published && !canPublish && !planLoading)}
            className="rounded-xl h-9 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold px-4"
          >
            <Save size={14} className="mr-1.5" />
            {saving ? "A guardar..." : form.is_published ? "Guardar alterações" : "Publicar alterações"}
          </Button>
        </div>
      </div>

      {!planLoading && !canPublish && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Lock size={19} className="text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-emerald-950">Add-on AgentX Pages · 390 MT/mês</p>
              <p className="text-xs text-emerald-800 mt-0.5">
                Podes preparar o rascunho da tua loja abaixo. Para publicar em <strong>agentx.kazix.site/loja/{form.slug || "sua-loja"}</strong>, ativa o add-on ou o plano Enterprise.
              </p>
            </div>
          </div>
          <Link
            to="/plans"
            className="inline-flex items-center justify-center h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
          >
            Ativar em Planos
          </Link>
        </div>
      )}

      {migrationPending && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Aplica a migração <code className="font-mono font-bold">65_agentx_pages.sql</code> no Supabase para guardar e publicar a tua loja.
        </div>
      )}

      {/* Simple 30-day Metrics Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Eye size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-black text-slate-900 leading-none">{metrics.views.toLocaleString("pt-MZ")}</p>
            <p className="text-[11px] text-slate-500 mt-1 truncate">Visualizações (30d)</p>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <MessageCircle size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-black text-slate-900 leading-none">{metrics.whatsappClicks.toLocaleString("pt-MZ")}</p>
            <p className="text-[11px] text-slate-500 mt-1 truncate">Cliques WhatsApp</p>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <ShoppingBag size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-black text-slate-900 leading-none">{metrics.ordersCreated.toLocaleString("pt-MZ")}</p>
            <p className="text-[11px] text-slate-500 mt-1 truncate">Pedidos pelo link</p>
          </div>
        </div>
      </div>

      {/* 2-Column Split: Form (7 cols on xl) + Sticky iPhone Preview (5 cols on xl) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Store Settings */}
      <Card className="xl:col-span-7 border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] min-w-0 overflow-hidden">
        <CardHeader className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base font-bold text-slate-900">Personalizar vitrine pública</CardTitle>
            <CardDescription>
              Configura a aparência, link e opções da tua loja digital.
            </CardDescription>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={form.is_published}
              disabled={!canPublish && !form.is_published}
              onChange={(e) => setForm((p) => ({ ...p, is_published: e.target.checked }))}
              className="h-4 w-4 rounded accent-emerald-600"
            />
            {form.is_published ? "Publicada" : "Rascunho"}
          </label>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Source-of-truth banner */}
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-900">
            <span>Nome, morada, logo e WhatsApp vêm de <strong>Dados da Empresa</strong>.</span>
            <Link to="/settings?tab=company" className="font-bold text-emerald-700 hover:underline shrink-0">
              Editar
            </Link>
          </div>
          {/* Templates */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-600 block">Template da loja</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {TEMPLATES.map(({ id, label, desc, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, template: id }))}
                  className={`text-left p-3.5 rounded-2xl border transition-all ${
                    form.template === id
                      ? "border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                    <Icon size={16} className={form.template === id ? "text-emerald-600" : "text-slate-400"} />
                    {label}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">{desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 block">Nome da loja</label>
              <Input
                value={form.display_name}
                onChange={(e) => {
                  const name = e.target.value;
                  setForm((p) => ({
                    ...p,
                    display_name: name,
                    ...(slugTouched ? {} : { slug: slugify(name) }),
                  }));
                }}
                placeholder="Ex.: Boutique Kazix"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600 block">Slug do endereço</label>
                <button
                  type="button"
                  onClick={() => {
                    setSlugTouched(false);
                    setForm((p) => ({ ...p, slug: slugify(p.display_name) }));
                  }}
                  className="text-[11px] font-bold text-emerald-600 hover:underline"
                >
                  Gerar do nome
                </button>
              </div>
              <Input
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  const clean = e.target.value
                    .toLowerCase()
                    .normalize("NFD")
                    .replace(/[\u0300-\u036f]/g, "")
                    .replace(/[^a-z0-9-]+/g, "-")
                    .replace(/-{2,}/g, "-")
                    .slice(0, 40);
                  setForm((p) => ({ ...p, slug: clean }));
                }}
                placeholder="boutique-kazix"
                className="rounded-xl font-mono"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-semibold text-slate-600 block">Frase curta (tagline)</label>
              <Input
                value={form.tagline}
                onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                placeholder="Entregas no mesmo dia em Maputo com recibo PDF."
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 block">WhatsApp de pedidos</label>
              <Input
                value={form.whatsapp_phone}
                onChange={(e) => setForm((p) => ({ ...p, whatsapp_phone: e.target.value }))}
                placeholder="258841234567"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 block">Localização</label>
              <Input
                value={form.location_text}
                onChange={(e) => setForm((p) => ({ ...p, location_text: e.target.value }))}
                placeholder="Av. Eduardo Mondlane, Maputo"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600 block">Logótipo da loja</label>
              <div className="flex items-center gap-3">
                {form.logo_url ? (
                  <img
                    src={form.logo_url}
                    alt="Logo"
                    className="h-11 w-11 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                  />
                ) : (
                  <div className="h-11 w-11 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                    <ImagePlus size={18} />
                  </div>
                )}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleLogoUpload(f);
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingLogo}
                  onClick={() => logoInputRef.current?.click()}
                  className="rounded-xl text-xs font-bold"
                >
                  <ImagePlus size={14} className="mr-1.5" />
                  {uploadingLogo ? "A enviar..." : form.logo_url ? "Trocar logo" : "Enviar logo"}
                </Button>
                {form.logo_url && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, logo_url: "" }))}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Remover
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-400">PNG, JPEG ou WebP até 3 MB.</p>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 block">Cor principal</label>
              <div className="flex items-center gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, theme_color: hex }))}
                    className={`h-8 w-8 rounded-full border-2 transition-transform ${
                      form.theme_color === hex ? "border-slate-900 scale-110" : "border-white shadow-sm"
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={hex}
                  />
                ))}
                <Input
                  value={form.theme_color}
                  onChange={(e) => setForm((p) => ({ ...p, theme_color: e.target.value }))}
                  className="rounded-xl font-mono w-28"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-semibold text-slate-600 block">Imagem de capa / Banner (opcional)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={form.cover_image_url}
                  onChange={(e) => setForm((p) => ({ ...p, cover_image_url: e.target.value }))}
                  placeholder="https://... ou envia do telemóvel/PC"
                  className="rounded-xl flex-1"
                />
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.size > 5 * 1024 * 1024) {
                      toast.error("A imagem de capa deve ter no máximo 5 MB.");
                      return;
                    }
                    setUploadingCover(true);
                    try {
                      const fd = new FormData();
                      fd.append("cover", file);
                      const res = await apiFetch("/api/pages/upload-cover", { method: "POST", body: fd });
                      if (!res?.success || !res?.data?.url) throw new Error(res?.error || "Erro no upload.");
                      setForm((p) => ({ ...p, cover_image_url: String(res.data.url) }));
                      toast.success("Capa carregada! Clica em Guardar para publicar.");
                    } catch (err: any) {
                      toast.error(err?.message || "Não foi possível carregar a capa.");
                    } finally {
                      setUploadingCover(false);
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className="rounded-xl border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-semibold shrink-0"
                >
                  <ImagePlus size={15} className="mr-1.5" />
                  {uploadingCover ? "A enviar…" : "Enviar capa"}
                </Button>
              </div>
              {form.cover_image_url && (
                <div className="relative mt-2 h-24 rounded-xl overflow-hidden border border-slate-200">
                  <img src={form.cover_image_url} alt="Pré-visualização da capa" className="w-full h-full object-cover" />
                </div>
              )}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <Clock size={12} /> Horário de funcionamento (texto)
              </label>
              <Input
                value={form.opening_hours_text}
                onChange={(e) => setForm((p) => ({ ...p, opening_hours_text: e.target.value }))}
                placeholder="Ex.: Seg–Sáb · 08:00–18:00"
                className="rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600 block">Abre (hora 0–23)</label>
                <Input
                  type="number"
                  min={0}
                  max={23}
                  value={form.open_hour}
                  onChange={(e) => setForm((p) => ({ ...p, open_hour: e.target.value }))}
                  placeholder="8"
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600 block">Fecha (hora 0–23)</label>
                <Input
                  type="number"
                  min={0}
                  max={23}
                  value={form.close_hour}
                  onChange={(e) => setForm((p) => ({ ...p, close_hour: e.target.value }))}
                  placeholder="18"
                  className="rounded-xl"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <Instagram size={12} /> Instagram (opcional)
              </label>
              <Input
                value={form.instagram_url}
                onChange={(e) => setForm((p) => ({ ...p, instagram_url: e.target.value }))}
                placeholder="https://instagram.com/tualoja"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 block">TikTok (opcional)</label>
              <Input
                value={form.tiktok_url}
                onChange={(e) => setForm((p) => ({ ...p, tiktok_url: e.target.value }))}
                placeholder="https://tiktok.com/@tualoja"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <Navigation size={12} /> Google Maps (opcional)
              </label>
              <Input
                value={form.maps_url}
                onChange={(e) => setForm((p) => ({ ...p, maps_url: e.target.value }))}
                placeholder="https://maps.google.com/..."
                className="rounded-xl"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.show_stock_badge}
                onChange={(e) => setForm((p) => ({ ...p, show_stock_badge: e.target.checked }))}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Mostrar badge "Em stock / Esgotado"
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.accepts_mpesa}
                onChange={(e) => setForm((p) => ({ ...p, accepts_mpesa: e.target.checked }))}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              M-Pesa
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.accepts_emola}
                onChange={(e) => setForm((p) => ({ ...p, accepts_emola: e.target.checked }))}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              e-Mola
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.accepts_cash}
                onChange={(e) => setForm((p) => ({ ...p, accepts_cash: e.target.checked }))}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Dinheiro
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            {form.is_published && (
              <Button
                variant="outline"
                onClick={() => void handleSaveSettings(false)}
                disabled={saving || loading}
                className="rounded-xl text-slate-700 font-bold"
              >
                Voltar a Rascunho
              </Button>
            )}
            <Button
              variant={form.is_published ? "default" : "outline"}
              onClick={() => void handleSaveSettings()}
              disabled={saving || loading}
              className={`rounded-xl font-bold px-5 ${
                form.is_published
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "border-slate-300 text-slate-800"
              }`}
            >
              <Save size={15} className="mr-1.5" />
              {saving ? "A guardar..." : form.is_published ? "Guardar Alterações" : "Guardar Rascunho"}
            </Button>
            {!form.is_published && (
              <Button
                onClick={() => void handleSaveSettings(true)}
                disabled={saving || loading || (!canPublish && !planLoading)}
                title={!canPublish ? "Ativa o Add-on AgentX Pages ou o plano Enterprise em Planos" : undefined}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 disabled:opacity-50"
              >
                <Globe size={15} className="mr-1.5" />
                {saving ? "A publicar..." : "Publicar Loja Agora"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Live Preview Panel — Sticky iPhone Frame on Desktop */}
      <Card className="xl:col-span-5 xl:sticky xl:top-20 border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden min-w-0">
        <CardHeader className="pb-3 flex flex-col gap-3 border-b border-slate-100">
          <div className="min-w-0">
            <CardTitle className="text-base text-slate-900 flex items-center gap-2">
              <Eye size={18} className="text-emerald-600 shrink-0" />
              Pré-visualização ao vivo
            </CardTitle>
            <CardDescription className="text-xs">
              Vê como a tua loja aparece aos clientes enquanto editas.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setPreviewMode("mobile")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                  previewMode === "mobile"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Smartphone size={13} />
                Telemóvel
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("desktop")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                  previewMode === "desktop"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Monitor size={13} />
                Desktop
              </button>
            </div>
            <a
              href="/pages/preview"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Ecrã inteiro <ExternalLink size={12} />
            </a>
          </div>
        </CardHeader>
        <CardContent className="bg-slate-100/80 p-3 sm:p-5 flex justify-center overflow-x-auto">
          {(() => {
            const accent = /^#[0-9a-fA-F]{6}$/.test(form.theme_color) ? form.theme_color : "#10b981";
            const visibleItems = products
              .filter((r) => r.page?.is_published !== false)
              .slice(0, previewMode === "mobile" ? 4 : 6);
            const sampleItems = visibleItems.length
              ? visibleItems.map((r) => ({
                  id: r.product.id,
                  name: r.product.name,
                  desc: r.page?.subheadline || r.product.description || "",
                  price: r.product.price,
                  currency: r.product.currency || "MT",
                  image_url: r.product.image_url,
                  inStock: r.product.track_stock === false || r.product.stock > 0,
                  lowStock: r.product.track_stock !== false && r.product.stock > 0 && r.product.stock <= 5,
                  cta: r.page?.cta_label || "Pedir no WhatsApp",
                }))
              : [
                  {
                    id: "demo-1",
                    name: "Produto Exemplo 1",
                    desc: "Adiciona produtos no Catálogo para os ver aqui.",
                    price: 1500,
                    currency: "MT",
                    image_url: null as string | null,
                    inStock: true,
                    lowStock: false,
                    cta: "Pedir no WhatsApp",
                  },
                  {
                    id: "demo-2",
                    name: "Produto Exemplo 2",
                    desc: "Pronto para encomenda direta no WhatsApp.",
                    price: 850,
                    currency: "MT",
                    image_url: null as string | null,
                    inStock: true,
                    lowStock: true,
                    cta: "Pedir no WhatsApp",
                  },
                ];
            const payments = [
              form.accepts_mpesa ? "M-Pesa" : null,
              form.accepts_emola ? "e-Mola" : null,
              form.accepts_cash ? "Dinheiro" : null,
            ].filter(Boolean) as string[];
            const hero = sampleItems[0];

            return (
              <div
                className={`w-full overflow-hidden transition-all duration-300 ${
                  previewMode === "mobile"
                    ? "max-w-[330px] rounded-[2.4rem] border-[8px] border-slate-900 bg-slate-50 shadow-2xl"
                    : "max-w-full rounded-2xl border border-slate-300/80 bg-slate-50 shadow-xl"
                }`}
              >
                {/* Realistic iPhone notch / browser address bar */}
                {previewMode === "mobile" ? (
                  <div className="bg-white pt-2 pb-1.5 px-3 border-b border-slate-100">
                    <div className="mx-auto mb-1.5 h-4 w-20 rounded-full bg-slate-900" />
                    <div className="truncate rounded-full bg-slate-100 px-3 py-1 text-[10px] font-mono text-slate-600 text-center">
                      agentx.kazix.site/loja/{form.slug || "sua-loja"}
                    </div>
                  </div>
                ) : (
                  <div className="bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-2">
                    <div className="flex gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    </div>
                    <div className="flex-1 truncate rounded-md bg-slate-100 px-2.5 py-0.5 text-[10px] font-mono text-slate-600 text-center">
                      agentx.kazix.site/loja/{form.slug || "sua-loja"}
                    </div>
                  </div>
                )}

                {/* Store header */}
                <div
                  className="px-4 py-5 text-white"
                  style={{
                    background: `linear-gradient(135deg, ${accent} 0%, #0f172a 135%)`,
                  }}
                >
                  <div className="flex items-center gap-3">
                    {form.logo_url ? (
                      <img
                        src={form.logo_url}
                        alt={form.display_name || "Logo"}
                        className="h-12 w-12 rounded-xl object-cover bg-white border border-white/30 shrink-0"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-xl bg-white/15 border border-white/30 flex items-center justify-center font-black text-lg shrink-0">
                        {(form.display_name || "A").slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h4 className="text-base font-black truncate leading-tight">
                        {form.display_name || "Nome da tua Loja"}
                      </h4>
                      {form.tagline && (
                        <p className="text-[11px] text-white/85 line-clamp-2 mt-0.5">{form.tagline}</p>
                      )}
                      {form.location_text && (
                        <p className="text-[10px] text-white/75 flex items-center gap-1 mt-1 truncate">
                          <MapPin size={10} className="shrink-0" />
                          {form.location_text}
                        </p>
                      )}
                    </div>
                  </div>
                  {payments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {payments.map((pay) => (
                        <span
                          key={pay}
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20 text-white"
                        >
                          {pay}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Template body */}
                <div className="p-4 space-y-3">
                  {form.template === "offer" && hero && (
                    <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3 shadow-sm">
                      {hero.image_url ? (
                        <img
                          src={hero.image_url}
                          alt={hero.name}
                          className="w-full h-36 object-cover rounded-xl bg-slate-100"
                        />
                      ) : (
                        <div className="w-full h-28 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 text-xs font-medium">
                          Destaque da Oferta
                        </div>
                      )}
                      <div>
                        <span
                          className="inline-block text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full text-white"
                          style={{ backgroundColor: accent }}
                        >
                          Em destaque
                        </span>
                        <h5 className="text-sm font-black text-slate-900 mt-1.5">{hero.name}</h5>
                        {hero.desc && <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{hero.desc}</p>}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-base font-black text-slate-900">
                          {hero.price.toLocaleString("pt-MZ")} {hero.currency}
                        </span>
                        <span
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold text-white"
                          style={{ backgroundColor: accent }}
                        >
                          <MessageCircle size={13} />
                          {hero.cta}
                        </span>
                      </div>
                    </div>
                  )}

                  {form.template === "menu" && (
                    <div className="space-y-2">
                      {sampleItems.map((it) => (
                        <div
                          key={it.id}
                          className="flex items-center gap-3 rounded-xl bg-white border border-slate-200 p-2.5 shadow-sm"
                        >
                          {it.image_url ? (
                            <img
                              src={it.image_url}
                              alt={it.name}
                              className="h-14 w-14 rounded-lg object-cover bg-slate-100 shrink-0"
                            />
                          ) : (
                            <div className="h-14 w-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-300 shrink-0">
                              <UtensilsCrossed size={18} />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 truncate">{it.name}</p>
                            {it.desc && <p className="text-[10px] text-slate-500 truncate">{it.desc}</p>}
                            <p className="text-xs font-black mt-0.5" style={{ color: accent }}>
                              {it.price.toLocaleString("pt-MZ")} {it.currency}
                            </p>
                          </div>
                          {form.show_stock_badge && (
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                                !it.inStock
                                  ? "bg-rose-100 text-rose-700"
                                  : it.lowStock
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {!it.inStock ? "Esgotado" : it.lowStock ? "Pouco" : "Em stock"}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {form.template === "store" && (
                    <div
                      className={`grid gap-2.5 ${
                        previewMode === "mobile" ? "grid-cols-2" : "grid-cols-3"
                      }`}
                    >
                      {sampleItems.map((it) => (
                        <div
                          key={it.id}
                          className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-sm flex flex-col"
                        >
                          <div className="relative h-24 bg-slate-100 flex items-center justify-center text-slate-300">
                            {it.image_url ? (
                              <img src={it.image_url} alt={it.name} className="h-full w-full object-cover" />
                            ) : (
                              <Store size={20} />
                            )}
                            {form.show_stock_badge && (
                              <span
                                className={`absolute top-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                                  !it.inStock
                                    ? "bg-rose-600 text-white"
                                    : it.lowStock
                                    ? "bg-amber-500 text-white"
                                    : "bg-emerald-600 text-white"
                                }`}
                              >
                                {!it.inStock ? "Esgotado" : it.lowStock ? "Últimos" : "Em stock"}
                              </span>
                            )}
                          </div>
                          <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                            <p className="text-[11px] font-bold text-slate-900 line-clamp-2 leading-snug">
                              {it.name}
                            </p>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-black text-slate-900">
                                {it.price.toLocaleString("pt-MZ")} {it.currency}
                              </span>
                              <span
                                className="h-6 w-6 rounded-lg text-white flex items-center justify-center shrink-0"
                                style={{ backgroundColor: accent }}
                              >
                                <MessageCircle size={12} />
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-1 flex items-center justify-center">
                    <span
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[11px] font-bold text-white shadow-sm"
                      style={{ backgroundColor: accent }}
                    >
                      <MessageCircle size={13} />
                      {form.whatsapp_phone ? `WhatsApp · ${form.whatsapp_phone}` : "Pedir no WhatsApp"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}
        </CardContent>
      </Card>
      </div>

      {/* Product Landing Pages */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-slate-900 flex items-center gap-2">
            <LayoutGrid size={18} className="text-emerald-600" />
            Páginas Individuais de Produto ({products.length})
          </CardTitle>
          <CardDescription>
            Personaliza o título, benefícios e botão CTA de cada produto em <span className="font-mono">/loja/{form.slug || "loja"}/&lt;produto&gt;</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {products.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              Ainda não tens produtos ativos. Adiciona-os em{" "}
              <Link to="/orders?tab=products" className="text-emerald-600 font-bold hover:underline">
                Catálogo
              </Link>.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {products.map((row) => (
                <div key={row.product.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{row.product.name}</p>
                    <p className="text-xs text-slate-500 font-mono truncate">
                      /loja/{form.slug || "loja"}/{row.page?.slug || slugify(row.product.name)} ·{" "}
                      {row.product.price.toLocaleString("pt-MZ")} {row.product.currency}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        row.page?.is_published === false
                          ? "bg-slate-100 text-slate-500"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {row.page?.is_published === false ? "Oculto" : "Visível"}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openProductEditor(row)}
                      className="rounded-xl text-xs font-bold"
                    >
                      Editar página
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* QR Code Modal */}
      {qrOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setQrOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white border border-slate-200 shadow-2xl p-6 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">QR Code da Loja</h3>
              <button type="button" onClick={() => setQrOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>
            <div className="flex justify-center p-5 bg-slate-50 rounded-2xl border border-slate-200">
              <QRCodeCanvas
                id="agentx-store-qr"
                value={publicUrl}
                size={200}
                level="H"
                includeMargin
              />
            </div>
            <p className="text-xs font-mono text-slate-600 break-all">{publicUrl}</p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => void handleCopyLink()}
                className="flex-1 rounded-xl font-bold text-xs"
              >
                <Copy size={13} className="mr-1.5" /> Copiar link
              </Button>
              <Button
                onClick={() => {
                  const canvas = document.getElementById("agentx-store-qr") as HTMLCanvasElement | null;
                  if (!canvas) return;
                  const a = document.createElement("a");
                  a.download = `qrcode-${form.slug || "loja"}.png`;
                  a.href = canvas.toDataURL("image/png");
                  a.click();
                  toast.success("QR Code descarregado!");
                }}
                className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
              >
                <Download size={13} className="mr-1.5" /> Descarregar PNG
              </Button>
            </div>
            <Button
              variant="outline"
              onClick={() => {
                const canvas = document.getElementById("agentx-store-qr") as HTMLCanvasElement | null;
                if (!canvas) return;
                const qrDataUrl = canvas.toDataURL("image/png");
                const win = window.open("", "_blank", "width=640,height=820");
                if (!win) {
                  toast.error("Permite pop-ups para imprimir o cartão QR.");
                  return;
                }
                const storeTitle = (form.display_name || "A Nossa Loja").replace(/</g, "&lt;");
                const logoHtml = form.logo_url
                  ? `<img src="${form.logo_url}" style="width:72px;height:72px;border-radius:18px;object-fit:cover;margin-bottom:12px;" />`
                  : "";
                const safeColor = /^#[0-9a-f]{3,8}$/i.test(form.theme_color) ? form.theme_color : "#10b981";
                win.document.write(`<!doctype html><html><head><title>Cartão QR — ${storeTitle}</title>
                  <style>
                    body{font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;}
                    .card{width:380px;padding:36px 28px;background:#fff;border-radius:28px;border:3px solid ${safeColor};text-align:center;box-shadow:0 20px 50px rgba(15,23,42,.08);}
                    .tag{display:inline-block;padding:6px 14px;border-radius:999px;background:${safeColor}18;color:${safeColor};font-size:12px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;margin-bottom:18px;}
                    h1{margin:0 0 6px;font-size:26px;font-weight:900;}
                    p{margin:0 0 22px;color:#475569;font-size:14px;line-height:1.45;}
                    .qr{display:inline-block;padding:16px;border-radius:20px;border:2px dashed #cbd5e1;margin-bottom:16px;}
                    .url{font-family:ui-monospace,monospace;font-size:12px;color:#64748b;word-break:break-all;}
                    @media print{body{background:#fff;}.card{box-shadow:none;}}
                  </style></head><body>
                  <div class="card">
                    ${logoHtml}
                    <h1>${storeTitle}</h1>
                    <div class="tag">Catálogo & Pedidos WhatsApp</div>
                    <p>Aponta a câmara do telemóvel para ver os produtos, preços e pedir direto pelo WhatsApp.</p>
                    <div class="qr"><img src="${qrDataUrl}" width="220" height="220" /></div>
                    <div class="url">${publicUrl}</div>
                  </div>
                  <script>setTimeout(()=>window.print(),300)</script>
                </body></html>`);
                win.document.close();
              }}
              className="w-full rounded-xl border-slate-200 text-slate-800 hover:bg-slate-50 font-bold text-xs"
            >
              <Printer size={13} className="mr-1.5" /> Imprimir cartão QR (Balcão / Mesa)
            </Button>
          </div>
        </div>
      )}

      {/* Product Page Editor Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => !savingProd && setEditing(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Página: {editing.product.name}</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Slug do produto</label>
                <Input value={prodSlug} onChange={(e) => setProdSlug(slugify(e.target.value))} className="rounded-xl font-mono" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Título de impacto (headline)</label>
                <Input value={prodHeadline} onChange={(e) => setProdHeadline(e.target.value)} className="rounded-xl" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Subtítulo</label>
                <Input value={prodSubheadline} onChange={(e) => setProdSubheadline(e.target.value)} className="rounded-xl" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Benefícios (1 por linha)</label>
                <textarea
                  rows={4}
                  value={prodBenefits}
                  onChange={(e) => setProdBenefits(e.target.value)}
                  placeholder={"Entrega no mesmo dia em Maputo\nGarantia de 30 dias\nRecibo PDF automático"}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Texto do botão CTA</label>
                <Input value={prodCta} onChange={(e) => setProdCta(e.target.value)} className="rounded-xl" />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prodPublished}
                  onChange={(e) => setProdPublished(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                Publicar esta página de produto
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditing(null)} className="rounded-xl">
                Cancelar
              </Button>
              <Button
                onClick={() => void handleSaveProductPage()}
                disabled={savingProd}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {savingProd ? "A guardar..." : "Guardar página"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
