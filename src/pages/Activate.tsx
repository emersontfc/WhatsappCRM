import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, KeyRound, Loader2, Sparkles, ArrowUpRight, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { cn } from "../lib/utils";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Badge } from "../components/ui/Badge";
import PlanUpgradeModal from "../components/PlanUpgradeModal";

type BillingTier = "free" | "essential" | "growth" | "team" | "enterprise";

interface CatalogPlan {
  id: BillingTier;
  name: string;
  tagline: string;
  monthlyPriceMt: number | null;
  highlighted?: boolean;
  maxWhatsappSessions: number;
  maxAgents: number;
  aiSummary: string;
}

interface UpgradeConfig {
  mpesaNumber: string;
  emolaNumber: string;
  paymentHolder: string;
}

const FALLBACK_PLANS: CatalogPlan[] = [
  { id: "free", name: "Gratuito", tagline: "Para experimentar o AgentX.", monthlyPriceMt: 0, maxWhatsappSessions: 1, maxAgents: 1, aiSummary: "100 respostas IA / mês" },
  { id: "essential", name: "Essencial", tagline: "Negócios individuais e consultórios.", monthlyPriceMt: 790, maxWhatsappSessions: 1, maxAgents: 1, aiSummary: "1.000 respostas IA / mês" },
  { id: "growth", name: "Crescimento", tagline: "Mais automações, grupos e cobranças.", monthlyPriceMt: 1490, highlighted: true, maxWhatsappSessions: 1, maxAgents: 2, aiSummary: "3.000 respostas IA / mês" },
  { id: "team", name: "Pacote Coletivo", tagline: "Equipa com round-robin e notas internas.", monthlyPriceMt: 2990, maxWhatsappSessions: 1, maxAgents: 5, aiSummary: "8.000 respostas IA / mês" },
  { id: "enterprise", name: "Enterprise", tagline: "Multi-WhatsApp e limites à medida.", monthlyPriceMt: null, maxWhatsappSessions: 10, maxAgents: 10, aiSummary: "IA sob medida" },
];

const fmt = (n: number) => n.toLocaleString("pt-MZ");

export default function Activate() {
  const navigate = useNavigate();
  const [accountId, setAccountId] = useState("");
  const [plans, setPlans] = useState<CatalogPlan[]>(FALLBACK_PLANS);
  const [discountRate, setDiscountRate] = useState(0.18);
  const [currentTier, setCurrentTier] = useState<string>("free");
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  const [upgradeCfg, setUpgradeCfg] = useState<UpgradeConfig>({ mpesaNumber: "", emolaNumber: "", paymentHolder: "" });
  const [modalPlan, setModalPlan] = useState<CatalogPlan | null>(null);
  const [code, setCode] = useState("");
  const [activating, setActivating] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const subRes = await apiFetch("/api/ai/subscription").catch(() => null);
      if (subRes?.success && subRes.data?.id) setAccountId(String(subRes.data.id));

      const catRes = await apiFetch("/api/plans/catalog").catch(() => null);
      const curRes = catRes?.success ? null : await apiFetch("/api/plans/current").catch(() => null);
      const src = catRes?.success ? catRes.data : curRes?.success ? curRes.data : null;

      if (src?.plans && Array.isArray(src.plans) && src.plans.length > 0) setPlans(src.plans as CatalogPlan[]);
      if (typeof src?.annualDiscountRate === "number") setDiscountRate(src.annualDiscountRate);
      if (typeof src?.billing_tier === "string") setCurrentTier(src.billing_tier);

      const cfgRes = await apiFetch("/api/plans/upgrade-config").catch(() => null);
      if (cfgRes?.success && cfgRes.data) {
        setUpgradeCfg({
          mpesaNumber: String(cfgRes.data.mpesaNumber || ""),
          emolaNumber: String(cfgRes.data.emolaNumber || ""),
          paymentHolder: String(cfgRes.data.paymentHolder || ""),
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const handleActivateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setActivating(true);
    setStatus(null);
    try {
      const res = await apiFetch("/api/auth/activate-license", {
        method: "POST",
        body: JSON.stringify({ code: code.trim() }),
      });
      if (res?.success) {
        setStatus({ type: "success", message: res.message || "Código ativado com sucesso!" });
        setCode("");
        toast.success("Licença ativada!");
        await loadData();
      } else {
        setStatus({ type: "error", message: res?.error || "Código inválido ou expirado." });
      }
    } catch (err) {
      setStatus({ type: "error", message: err instanceof Error ? err.message : "Erro ao ativar código." });
    } finally {
      setActivating(false);
    }
  };

  const discountPct = Math.round((discountRate || 0.18) * 100);
  const supportDigits = upgradeCfg.mpesaNumber.replace(/\D/g, "") || upgradeCfg.emolaNumber.replace(/\D/g, "");
  const enterpriseHref = supportDigits
    ? `https://wa.me/${supportDigits.startsWith("258") ? supportDigits : "258" + supportDigits}?text=${encodeURIComponent("Olá! Quero saber mais sobre o plano Enterprise no AgentX.")}`
    : null;

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Planos & Upgrade AgentX 2.0</h1>
          <p className="text-sm text-slate-500">Escolhe o plano certo para o teu negócio ou ativa um código de licença.</p>
        </div>
        <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-sm self-start">
          <button type="button" onClick={() => setCycle("monthly")} className={cn("rounded-lg px-4 py-2 text-xs font-semibold", cycle === "monthly" ? "bg-slate-900 text-white" : "text-slate-600")}>Mensal</button>
          <button type="button" onClick={() => setCycle("annual")} className={cn("rounded-lg px-4 py-2 text-xs font-semibold", cycle === "annual" ? "bg-emerald-600 text-white" : "text-slate-600")}>Anual −{discountPct}%</button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin text-emerald-600" /> A carregar planos…</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {plans.map((plan) => {
            const isCurrent = plan.id === currentTier;
            const price = plan.monthlyPriceMt === null ? null : cycle === "annual" ? Math.round(plan.monthlyPriceMt * (1 - discountRate)) : plan.monthlyPriceMt;
            return (
              <div key={plan.id} className={cn("flex flex-col rounded-2xl border bg-white p-5", plan.highlighted ? "border-emerald-500 ring-2 ring-emerald-500/15 shadow-md" : "border-slate-200 shadow-sm", isCurrent && "border-slate-900 ring-2 ring-slate-900/10")}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900">{plan.name}</h3>
                  {isCurrent ? <Badge variant="info" className="text-[10px] uppercase">Ativo</Badge> : plan.highlighted ? <Badge variant="success" className="text-[10px] uppercase inline-flex items-center gap-1"><Sparkles size={10} /> Popular</Badge> : null}
                </div>
                <p className="mt-1.5 min-h-[34px] text-xs text-slate-500">{plan.tagline}</p>
                <div className="mt-4 pb-4 border-b border-slate-100">
                  {price === null ? <p className="text-2xl font-bold text-slate-900">Sob consulta</p> : (
                    <div className="flex items-baseline gap-1"><span className="text-2xl font-bold text-slate-900">{fmt(price)} MT</span><span className="text-xs text-slate-500">/mês</span></div>
                  )}
                </div>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-700 flex-1">
                  <li className="flex items-center gap-2"><Check size={14} className="shrink-0 text-emerald-600" /> {plan.maxWhatsappSessions} WhatsApp(s)</li>
                  <li className="flex items-center gap-2"><Check size={14} className="shrink-0 text-emerald-600" /> {plan.maxAgents} lugar(es)</li>
                  <li className="flex items-center gap-2"><Check size={14} className="shrink-0 text-emerald-600" /> {plan.aiSummary}</li>
                </ul>
                <div className="mt-5">
                  <Button
                    className="w-full"
                    variant={isCurrent ? "outline" : plan.highlighted ? "primary" : "secondary"}
                    disabled={isCurrent || plan.id === "free"}
                    onClick={() => {
                      if (plan.id === "enterprise" || plan.monthlyPriceMt === null) {
                        if (enterpriseHref) window.open(enterpriseHref, "_blank", "noopener,noreferrer");
                        else navigate("/plans");
                        return;
                      }
                      setModalPlan(plan);
                    }}
                  >
                    {isCurrent ? "Plano atual" : plan.id === "free" ? "Plano gratuito" : plan.id === "enterprise" ? <>Falar connosco <ArrowUpRight className="ml-1 h-4 w-4" /></> : `Upgrade para ${plan.name}`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(upgradeCfg.mpesaNumber || upgradeCfg.emolaNumber) && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 text-sm text-slate-700">
          <p className="font-bold text-slate-900 flex items-center gap-2"><ShieldCheck size={16} className="text-emerald-600" /> Dados de pagamento oficiais</p>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs">
            {upgradeCfg.mpesaNumber && <span><strong>M-Pesa:</strong> {upgradeCfg.mpesaNumber}</span>}
            {upgradeCfg.emolaNumber && <span><strong>e-Mola:</strong> {upgradeCfg.emolaNumber}</span>}
            {upgradeCfg.paymentHolder && <span><strong>Titular:</strong> {upgradeCfg.paymentHolder}</span>}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><KeyRound size={18} className="text-emerald-600" /> Ativar Código / Licença</h2>
        <p className="mt-1 text-xs text-slate-500">Tens um código de 3, 7 ou 30 dias? Insere abaixo para ativar imediatamente.</p>
        <form onSubmit={handleActivateCode} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ex.: AGX-XXXX-XXXX" className="flex-1" />
          <Button type="submit" disabled={activating || !code.trim()}>{activating ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> A ativar…</> : "Ativar código"}</Button>
        </form>
        {status && <p className={cn("mt-3 text-xs font-semibold", status.type === "success" ? "text-emerald-700" : "text-rose-700")}>{status.message}</p>}
      </section>

      <PlanUpgradeModal
        open={Boolean(modalPlan)}
        onClose={() => setModalPlan(null)}
        accountId={accountId}
        planId={modalPlan?.id || ""}
        planName={modalPlan?.name || ""}
        monthlyPriceMt={modalPlan?.monthlyPriceMt ?? null}
        discountRate={discountRate}
        initialCycle={cycle}
        onSubmitted={() => void loadData()}
      />
    </div>
  );
}
