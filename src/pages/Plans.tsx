import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Check,
  X,
  Sparkles,
  Users,
  MessageCircle,
  Bot,
  Package,
  Loader2,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { cn } from "../lib/utils";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import PlanUpgradeModal from "../components/PlanUpgradeModal";

type BillingTier = "free" | "essential" | "growth" | "team" | "enterprise";

type PlanFeature =
  | "google_calendar"
  | "schedule_posts"
  | "groups"
  | "billing_subscriptions"
  | "team_inbox"
  | "multi_whatsapp";

interface PlanDefinition {
  id: BillingTier;
  name: string;
  tagline: string;
  monthlyPriceMt: number | null;
  priceNote?: string;
  highlighted?: boolean;
  maxWhatsappSessions: number;
  maxAgents: number;
  maxCatalogItems: number | null;
  monthlyAiLimit: number | null;
  menuAccess: string;
  aiSummary: string;
  features: Record<PlanFeature, boolean>;
  highlights: string[];
}

interface PlanAddOn {
  id: string;
  name: string;
  priceMt: number;
  billingLabel: string;
  description: string;
}

interface PlansPayload {
  organization: {
    id: string;
    name: string;
    billing_tier: BillingTier;
  };
  memberRole: "owner" | "supervisor" | "agent";
  billing_tier: BillingTier;
  expiresAt?: string | null;
  isExpired?: boolean;
  limits: {
    tier: BillingTier;
    planName: string;
    maxWhatsappSessions: number;
    maxAgents: number;
    maxCatalogItems: number | null;
    monthlyAiLimit: number | null;
    features: Record<PlanFeature, boolean>;
  };
  usage: {
    seatsUsed: number;
    seatsMax: number;
    whatsappSessionsUsed: number;
    whatsappSessionsMax: number;
    catalogItemsUsed: number | null;
    catalogItemsMax: number | null;
    aiRepliesUsed: number;
    aiRepliesMax: number | null;
  };
  annualDiscountRate: number;
  plans: PlanDefinition[];
  addOns: PlanAddOn[];
  canSelfSwitch: boolean;
}

interface MyUpgradeRequest {
  id: string;
  request_kind?: "plan" | "addon";
  addon_id?: string | null;
  requested_tier: string;
  billing_cycle: "monthly" | "annual";
  expected_amount_mt?: number | null;
  paid_amount_mt?: number | null;
  provider: string;
  payment_reference: string;
  status: "pending" | "approved" | "rejected";
  admin_note?: string | null;
  created_at: string;
}

const FEATURE_ROWS: { key: PlanFeature; label: string }[] = [
  { key: "google_calendar", label: "Google Calendar" },
  { key: "schedule_posts", label: "Publicações agendadas" },
  { key: "groups", label: "Gestão de grupos" },
  { key: "billing_subscriptions", label: "Cobranças e subscrições" },
  { key: "team_inbox", label: "Equipa (round-robin e notas)" },
  { key: "multi_whatsapp", label: "Multi-WhatsApp (2+)" },
];

function formatMt(value: number): string {
  return value.toLocaleString("pt-MZ");
}

function displayLimit(value: number | null, suffix = ""): string {
  if (value === null) return "Ilimitado";
  return `${formatMt(value)}${suffix}`;
}

export default function Plans({ accountId }: { accountId: string }) {
  const [data, setData] = useState<PlansPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [submittingTier, setSubmittingTier] = useState<BillingTier | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const autoRenewOpenedRef = useRef(false);
  const [upgradeModalPlan, setUpgradeModalPlan] = useState<PlanDefinition | null>(null);
  const [upgradeAddon, setUpgradeAddon] = useState<PlanAddOn | null>(null);

  useEffect(() => {
    if (autoRenewOpenedRef.current || !data) return;
    if (searchParams.get("renew") !== "1") return;
    const active = data.plans.find((p) => p.id === data.billing_tier);
    if (active && active.id !== "free" && active.id !== "enterprise" && active.monthlyPriceMt !== null) {
      autoRenewOpenedRef.current = true;
      setUpgradeModalPlan(active);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("renew");
        return next;
      }, { replace: true });
    }
  }, [data, searchParams, setSearchParams]);
  const [myRequests, setMyRequests] = useState<MyUpgradeRequest[]>([]);

  const loadMyRequests = useCallback(async () => {
    try {
      const res = await apiFetch("/api/plans/my-requests");
      if (res?.success) setMyRequests(Array.isArray(res.data) ? res.data : []);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void loadMyRequests();
  }, [loadMyRequests]);

  // Auto-reload plans and requests whenever the admin updates the user's plan live
  useEffect(() => {
    const onPlanUpdated = () => {
      void loadPlans();
      void loadMyRequests();
    };
    window.addEventListener("agentx_plan_updated", onPlanUpdated);
    return () => window.removeEventListener("agentx_plan_updated", onPlanUpdated);
  });
  const [catalogAddons, setCatalogAddons] = useState<PlanAddOn[]>([]);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/api/plans/current", { accountId });
      if (response?.success && response.data) {
        setData(response.data as PlansPayload);
      } else {
        throw new Error(response?.error || "Resposta inválida do servidor.");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Não foi possível carregar os planos.",
      );
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void loadPlans();
    apiFetch("/api/plans/addons", { accountId })
      .then((res) => {
        if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
          setCatalogAddons(
            res.data.map((a: any) => ({
              id: String(a.id),
              name: String(a.name || a.id),
              priceMt: Number(a.monthly_price_mt ?? a.priceMt ?? 0),
              billingLabel: "/mês",
              description: String(a.description || ""),
            })),
          );
        }
      })
      .catch(() => {});
  }, [loadPlans, accountId]);

  const handlePlanAction = async (tier: BillingTier) => {
    if (!data || submittingTier) return;
    if (data.memberRole !== "owner") {
      toast.error("Só o proprietário da conta pode pedir alteração de plano.");
      return;
    }
    setSubmittingTier(tier);
    try {
      const response = await apiFetch("/api/plans/organization", {
        accountId,
        method: "PATCH",
        body: JSON.stringify({
          billing_tier: tier,
          note: `Pedido via página de Planos (${billingCycle === "annual" ? "anual" : "mensal"})`,
        }),
      });
      if (response?.success) {
        toast.success(response.message || "Pedido enviado com sucesso.");
        if (response.mode === "updated") {
          await loadPlans();
        }
      } else {
        toast.error(response?.error || "Não foi possível processar o pedido.");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao comunicar com o servidor.",
      );
    } finally {
      setSubmittingTier(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        <span>A carregar os teus planos e limites…</span>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">
          Não foi possível carregar a informação do teu plano agora.
        </p>
        <Button className="mt-4" onClick={() => void loadPlans()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  const discount = data.annualDiscountRate || 0.18;
  const discountPct = Math.round(discount * 100);

  const currentTier = data.billing_tier;
  const isOwner = data.memberRole === "owner";

  return (
    <div className="space-y-8">
      {/* Resumo do plano atual */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="success" className="uppercase tracking-wider">
                Plano atual
              </Badge>
              <span className="text-xs font-medium text-slate-500">
                {data.organization.name}
              </span>
            </div>
            <h2 className="mt-2 text-2xl font-bold text-slate-900">
              {data.limits.planName}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Aqui vês o que tens ativo neste momento e quanto já estás a usar.
            </p>
          </div>
          {!isOwner && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              <ShieldCheck size={16} />
              Apenas o proprietário pode alterar o plano.
            </div>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <UsageCard
            icon={MessageCircle}
            label="Sessões WhatsApp"
            value={`${data.usage.whatsappSessionsUsed} / ${data.usage.whatsappSessionsMax}`}
          />
          <UsageCard
            icon={Users}
            label="Lugares da equipa"
            value={`${data.usage.seatsUsed} / ${data.usage.seatsMax}`}
          />
          <UsageCard
            icon={Bot}
            label="Respostas IA / mês"
            value={`${formatMt(data.usage.aiRepliesUsed)} / ${displayLimit(data.usage.aiRepliesMax)}`}
          />
          <UsageCard
            icon={Package}
            label="Itens no catálogo"
            value={
              data.usage.catalogItemsUsed === null
                ? displayLimit(data.usage.catalogItemsMax)
                : `${formatMt(data.usage.catalogItemsUsed)} / ${displayLimit(data.usage.catalogItemsMax)}`
            }
          />
        </div>
      </section>

      {/* Alternador mensal / anual */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Escolhe o plano certo para o teu negócio
          </h3>
          <p className="text-xs text-slate-500">
            Preços em Meticais (MT) como referência. Sem surpresas nem fidelização forçada.
          </p>
        </div>

        <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-sm self-start">
          <button
            type="button"
            onClick={() => setBillingCycle("monthly")}
            className={cn(
              "rounded-lg px-4 py-2 text-xs font-semibold transition-colors",
              billingCycle === "monthly"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            Mensal
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle("annual")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors",
              billingCycle === "annual"
                ? "bg-emerald-600 text-white"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            Anual
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                billingCycle === "annual"
                  ? "bg-white/20 text-white"
                  : "bg-emerald-100 text-emerald-700",
              )}
            >
              −{discountPct}%
            </span>
          </button>
        </div>
      </div>

      {/* Cartões dos 5 planos */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
        {data.plans.map((plan) => {
          const isCurrent = plan.id === currentTier;
          const displayPrice =
            plan.monthlyPriceMt === null
              ? null
              : billingCycle === "annual"
                ? Math.round(plan.monthlyPriceMt * (1 - discount))
                : plan.monthlyPriceMt;

          return (
            <div
              key={plan.id}
              className={cn(
                "flex flex-col rounded-2xl border bg-white p-5 transition-all",
                plan.highlighted
                  ? "border-emerald-500 ring-2 ring-emerald-500/15 shadow-md"
                  : "border-slate-200 shadow-sm",
                isCurrent && "border-slate-900 ring-2 ring-slate-900/10",
              )}
            >
              <div className="space-y-1.5 min-w-0">
                <div className="min-h-[20px]">
                  {isCurrent ? (
                    <Badge variant="info" className="text-[10px] uppercase whitespace-nowrap">
                      Ativo
                    </Badge>
                  ) : plan.highlighted ? (
                    <Badge variant="success" className="text-[10px] uppercase inline-flex items-center gap-1 whitespace-nowrap">
                      <Sparkles size={10} /> Popular
                    </Badge>
                  ) : null}
                </div>
                <h4 className="text-base font-bold text-slate-900 leading-tight">{plan.name}</h4>
              </div>

              <p className="mt-1.5 min-h-[36px] text-xs text-slate-500">
                {plan.tagline}
              </p>

              <div className="mt-4 pb-4 border-b border-slate-100">
                {displayPrice === null ? (
                  <p className="text-2xl font-bold text-slate-900">Sob consulta</p>
                ) : (
                  <div className="inline-flex items-baseline gap-1 whitespace-nowrap">
                    <span className="text-2xl font-bold text-slate-900 whitespace-nowrap">
                      {formatMt(displayPrice)} MT
                    </span>
                    <span className="text-xs text-slate-500 whitespace-nowrap">/mês</span>
                  </div>
                )}
                <p className="mt-1 text-[11px] text-slate-400">
                  {displayPrice === null
                    ? "Feito à medida da tua operação"
                    : displayPrice === 0
                      ? "Grátis para começar"
                      : billingCycle === "annual"
                        ? `Ref. anual (−${discountPct}% sobre ${formatMt(plan.monthlyPriceMt!)} MT)`
                        : `${plan.priceNote ?? "referência mensal"}`}
                </p>
              </div>

              <div className="mt-4 space-y-2 text-xs text-slate-700">
                <p className="font-semibold text-slate-900">Limites</p>
                <ul className="space-y-1.5">
                  <li className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-emerald-600" />
                    <span>
                      {plan.id === "enterprise"
                        ? `${Math.max(plan.maxWhatsappSessions, data.limits.maxWhatsappSessions || plan.maxWhatsappSessions)} WhatsApps`
                        : `${plan.maxWhatsappSessions} ${plan.maxWhatsappSessions === 1 ? "WhatsApp" : "WhatsApps"}`}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-emerald-600" />
                    <span>{plan.maxAgents}{plan.id === "enterprise" ? "+" : ""} {plan.maxAgents === 1 ? "lugar" : "lugares"}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-emerald-600" />
                    <span>Catálogo: {displayLimit(plan.maxCatalogItems, " itens")}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check size={14} className="shrink-0 text-emerald-600" />
                    <span>{plan.aiSummary}</span>
                  </li>
                </ul>

                <p className="pt-3 font-semibold text-slate-900">Funcionalidades</p>
                <ul className="space-y-1.5">
                  {FEATURE_ROWS.map((row) => {
                    const enabled = plan.features[row.key];
                    return (
                      <li
                        key={row.key}
                        className={cn(
                          "flex items-center gap-2",
                          enabled ? "text-slate-700" : "text-slate-400",
                        )}
                      >
                        {enabled ? (
                          <Check size={14} className="shrink-0 text-emerald-600" />
                        ) : (
                          <X size={14} className="shrink-0 text-slate-300" />
                        )}
                        <span>{row.label}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="mt-6 pt-2">
                {(() => {
                  const expMs = data.expiresAt ? Date.parse(data.expiresAt) : NaN;
                  const daysLeft = Number.isFinite(expMs)
                    ? Math.ceil((expMs - Date.now()) / (24 * 60 * 60 * 1000))
                    : null;
                  const isNearExpiry = Boolean(data.isExpired || (daysLeft !== null && daysLeft <= 7));
                  const canRenewCurrent =
                    isCurrent &&
                    isNearExpiry &&
                    plan.id !== "free" &&
                    plan.id !== "enterprise" &&
                    plan.monthlyPriceMt !== null;
                  return (
                    <Button
                      className="w-full"
                      variant={
                        canRenewCurrent
                          ? "primary"
                          : isCurrent
                            ? "outline"
                            : plan.highlighted
                              ? "primary"
                              : "secondary"
                      }
                      disabled={(isCurrent && !canRenewCurrent) || !isOwner || submittingTier !== null}
                      onClick={() => {
                        if (plan.id !== "free" && plan.id !== "enterprise" && plan.monthlyPriceMt !== null) {
                          setUpgradeModalPlan(plan);
                          return;
                        }
                        void handlePlanAction(plan.id);
                      }}
                    >
                      {submittingTier === plan.id ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          A enviar…
                        </>
                      ) : canRenewCurrent ? (
                        `Renovar ${plan.name}`
                      ) : isCurrent ? (
                        "Plano atual"
                      ) : plan.id === "enterprise" ? (
                        <>
                          Falar connosco
                          <ArrowUpRight className="ml-1.5 h-4 w-4" />
                        </>
                      ) : data.canSelfSwitch ? (
                        `Mudar para ${plan.name}`
                      ) : (
                        "Pedir upgrade"
                      )}
                    </Button>
                  );
                })()}
              </div>
            </div>
          );
        })}
      </section>

      {/* Add-ons */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Extras (add-ons)</h3>
            <p className="text-xs text-slate-500">
              Precisas de mais números, lugares ou respostas IA sem saltar já de plano? Adiciona só o que te faz falta.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          {(catalogAddons.length > 0 ? catalogAddons : data.addOns).map((addon) => {
            const isComingSoon = addon.id === "extra_whatsapp";
            return (
            <div
              key={addon.id}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 truncate">{addon.name}</h4>
                  {isComingSoon && (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                      Em breve
                    </span>
                  )}
                </div>
                <span className="shrink-0 text-sm font-bold text-emerald-700">
                  +{formatMt(addon.priceMt)} MT
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-400">
                {addon.billingLabel}
              </p>
              <p className="mt-2 text-xs text-slate-600">{addon.description}</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3 w-full"
                disabled={!isOwner || isComingSoon}
                onClick={() => setUpgradeAddon(addon)}
              >
                {isComingSoon ? "Em breve" : "Comprar add-on"}
              </Button>
            </div>
            );
          })}
        </div>
      </section>

      {/* User's own upgrade/addon requests feedback */}
      {myRequests.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Os teus pedidos de upgrade e extras</h3>
            <p className="text-xs text-slate-500">Acompanha aqui o estado da verificação feita pela equipa.</p>
          </div>
          <div className="space-y-2.5">
            {myRequests.map((req) => {
              const amount = req.paid_amount_mt ?? req.expected_amount_mt ?? null;
              const isAddon = req.request_kind === "addon";
              const label = isAddon
                ? (data.addOns.find((a) => a.id === req.addon_id)?.name || req.addon_id || "Extra")
                : (data.plans.find((p) => p.id === req.requested_tier)?.name || req.requested_tier);
              const badgeVariant = req.status === "approved" ? "success" : req.status === "rejected" ? "error" : "warning";
              const statusText = req.status === "approved" ? "Aprovado" : req.status === "rejected" ? "Recusado" : "Pendente de verificação";
              return (
                <div key={req.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-slate-900">
                      {isAddon ? "Extra: " : "Plano: "}{label}
                      {amount != null ? ` · ${formatMt(Number(amount))} MT` : ""}
                    </p>
                    <p className="text-slate-500">
                      Ref.: <span className="font-mono text-slate-700">{req.payment_reference}</span> · {req.provider.toUpperCase()} · {new Date(req.created_at).toLocaleDateString("pt-MZ", { day: "2-digit", month: "2-digit", year: "numeric" })}
                    </p>
                    {req.admin_note && (
                      <p className={req.status === "rejected" ? "text-rose-700 font-medium" : "text-emerald-700 font-medium"}>
                        Nota da equipa: {req.admin_note}
                      </p>
                    )}
                  </div>
                  <Badge variant={badgeVariant} className="shrink-0 whitespace-nowrap self-start sm:self-center">
                    {statusText}
                  </Badge>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <PlanUpgradeModal
        open={Boolean(upgradeModalPlan)}
        onClose={() => setUpgradeModalPlan(null)}
        accountId={accountId}
        planId={upgradeModalPlan?.id || ""}
        planName={upgradeModalPlan?.name || ""}
        monthlyPriceMt={upgradeModalPlan?.monthlyPriceMt ?? null}
        discountRate={discount}
        initialCycle={billingCycle}
        onSubmitted={() => { void loadPlans(); void loadMyRequests(); }}
      />
      <PlanUpgradeModal
        open={Boolean(upgradeAddon)}
        onClose={() => setUpgradeAddon(null)}
        accountId={accountId}
        planId={data.billing_tier}
        planName={upgradeAddon?.name || ""}
        monthlyPriceMt={upgradeAddon?.priceMt ?? null}
        discountRate={discount}
        initialCycle={billingCycle}
        requestKind="addon"
        addonId={upgradeAddon?.id}
        addonQuantity={1}
        onSubmitted={() => { void loadPlans(); void loadMyRequests(); }}
      />
    </div>
  );
}

function UsageCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Users;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <Icon size={15} className="text-emerald-600" />
        <span>{label}</span>
      </div>
      <p className="mt-2 text-lg font-bold text-slate-900">{value}</p>
    </div>
  );
}
