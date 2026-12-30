import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Package,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { getStoredNiche } from "../lib/niches";

const DISMISS_KEY = "agentx_dashboard_checklist_dismissed_v1";

const PLAN_LABELS: Record<string, string> = {
  free: "Gratuito",
  essential: "Essencial",
  starter: "Essencial",
  growth: "Crescimento",
  pro: "Crescimento",
  team: "Pacote Coletivo",
  premium: "Pacote Coletivo",
  enterprise: "Enterprise",
};

function formatDateMZ(iso: string) {
  try {
    return new Intl.DateTimeFormat("pt-MZ", {
      timeZone: "Africa/Maputo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function DashboardStatusWidgets({ whatsappConnected }: { whatsappConnected?: boolean }) {
  const [expiryBanner, setExpiryBanner] = useState<{
    planName: string;
    daysLeft: number;
    expiresLabel: string;
  } | null>(null);

  const [checklist, setChecklist] = useState<{
    whatsapp: boolean;
    product: boolean;
    receipt: boolean;
    loaded: boolean;
  }>({ whatsapp: false, product: false, receipt: false, loaded: false });

  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let active = true;

    // 1. Plan expiry banner
    void apiFetch("/api/ai/subscription")
      .then((res) => {
        if (!active || !res?.success || !res?.data) return;
        const d = res.data;
        const role = String(d.role || "").toLowerCase();
        if (role === "admin" || role === "superadmin") return;
        const rawPlan = String(d.plan || d.subscription?.plan || "free").toLowerCase();
        const expiresAt = d.expires_at || d.subscription?.end_date;
        if (!expiresAt || rawPlan === "free" || rawPlan === "gratuito") return;

        const diffMs = new Date(String(expiresAt)).getTime() - Date.now();
        const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
        if (daysLeft <= 7) {
          setExpiryBanner({
            planName: PLAN_LABELS[rawPlan] || d.plan || "Plano",
            daysLeft,
            expiresLabel: formatDateMZ(String(expiresAt)),
          });
        }
      })
      .catch(() => {});

    // 2. Onboarding 3-step checklist
    if (!dismissed) {
      Promise.all([
        apiFetch("/api/commerce/products").catch(() => ({ success: false, data: [] })),
        apiFetch("/api/company/profile").catch(() => ({ success: false, data: null })),
      ]).then(([prodRes, compRes]) => {
        if (!active) return;
        const hasProduct = Array.isArray(prodRes?.data) && prodRes.data.length > 0;
        const settings = (compRes?.data?.settings || {}) as Record<string, any>;
        const hasReceipt = Boolean(settings.logo_url || settings.nuit || settings.address);
        setChecklist({
          whatsapp: Boolean(whatsappConnected),
          product: hasProduct,
          receipt: hasReceipt,
          loaded: true,
        });
      });
    }

    return () => {
      active = false;
    };
  }, [whatsappConnected, dismissed]);

  const completedCount =
    (checklist.whatsapp ? 1 : 0) + (checklist.product ? 1 : 0) + (checklist.receipt ? 1 : 0);
  const showChecklist = !dismissed && checklist.loaded && completedCount < 3;

  if (!expiryBanner && !showChecklist) return null;

  const isExpired = expiryBanner ? expiryBanner.daysLeft < 0 : false;

  return (
    <div className="space-y-4">
      {/* Plan Expiry Warning Banner */}
      {expiryBanner && (
        <div
          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isExpired
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-amber-200 bg-amber-50 text-amber-950"
          }`}
        >
          <div className="flex items-start gap-3">
            {isExpired ? (
              <AlertTriangle className="text-rose-600 shrink-0 mt-0.5" size={20} />
            ) : (
              <Clock className="text-amber-600 shrink-0 mt-0.5" size={20} />
            )}
            <div>
              <p className="text-sm font-bold">
                {isExpired
                  ? `O teu plano ${expiryBanner.planName} expirou`
                  : expiryBanner.daysLeft === 0
                    ? `O teu plano ${expiryBanner.planName} expira hoje`
                    : expiryBanner.daysLeft === 1
                      ? `O teu plano ${expiryBanner.planName} expira amanhã`
                      : `O teu plano ${expiryBanner.planName} expira em ${expiryBanner.daysLeft} dias`}
              </p>
              <p className="text-xs opacity-80 mt-0.5">
                Validade: {expiryBanner.expiresLabel}. Renova via M-Pesa ou e-Mola para manter todas as automações ativas.
              </p>
            </div>
          </div>
          <Link
            to="/plans?renew=1"
            className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl text-xs font-bold text-white shrink-0 ${
              isExpired ? "bg-rose-600 hover:bg-rose-700" : "bg-amber-600 hover:bg-amber-700"
            }`}
          >
            Renovar agora
            <ArrowRight size={14} />
          </Link>
        </div>
      )}

      {/* 3-Step Quick Onboarding Checklist */}
      {showChecklist && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
                <Sparkles size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Primeiros passos — {completedCount}/3 concluídos
                </h3>
                <p className="text-xs text-slate-500">
                  Completa estes 3 passos para começares a vender e emitir recibos no AgentX.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDismissed(true);
                try {
                  localStorage.setItem(DISMISS_KEY, "1");
                } catch {}
              }}
              className="text-slate-400 hover:text-slate-600"
              aria-label="Dispensar checklist"
            >
              <X size={16} />
            </button>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.round((completedCount / 3) * 100)}%` }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {[
              {
                done: checklist.whatsapp,
                icon: Smartphone,
                title: "1. Ligar WhatsApp",
                sub: "Lê o QR ou usa o código",
                to: "/dashboard#ligar-whatsapp",
              },
              {
                done: checklist.product,
                icon: Package,
                ...(() => {
                  const n = getStoredNiche();
                  if (n === "clinic") return { title: "2. Criar 1 consulta/serviço", sub: "Define preço e duração", to: "/appointments?context=clinic&tab=services" };
                  if (n === "education") return { title: "2. Criar 1 curso/formação", sub: "Define preço e duração", to: "/orders?tab=products" };
                  if (n === "real_estate") return { title: "2. Publicar 1 imóvel", sub: "Define preço e condições", to: "/orders?tab=products" };
                  if (n === "restaurant") return { title: "2. Criar 1 prato no cardápio", sub: "Define preço e descrição", to: "/orders?tab=products" };
                  if (n === "services") return { title: "2. Criar 1 serviço", sub: "Define preço e duração", to: "/appointments?context=salon&tab=services" };
                  if (n === "auto") return { title: "2. Criar 1 peça ou serviço", sub: "Define preço e descrição", to: "/orders?tab=products" };
                  return { title: "2. Criar 1 produto/serviço", sub: "Define preço e stock", to: "/orders?tab=products" };
                })(),
              },
              {
                done: checklist.receipt,
                icon: FileText,
                title: "3. Configurar recibo e logo",
                sub: "Logo, NUIT e localização",
                to: "/settings?tab=company",
              },
            ].map(({ done, icon: Icon, title, sub, to }) => (
              <Link
                key={title}
                to={to}
                className={`rounded-xl border p-3 flex items-center gap-3 transition-all ${
                  done
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-slate-200 bg-slate-50/60 hover:border-emerald-300 hover:bg-white"
                }`}
              >
                {done ? (
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                ) : (
                  <Circle size={18} className="text-slate-300 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p className={`text-xs font-bold truncate ${done ? "text-emerald-800 line-through" : "text-slate-900"}`}>
                    {title}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">{sub}</p>
                </div>
                <Icon size={15} className="text-slate-400 shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
