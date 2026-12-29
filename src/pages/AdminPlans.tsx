import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Clock, Copy, Gift, Loader2, Save, Sparkles, Trash2, Users, XCircle } from "lucide-react";

interface UpgradeRequestRow {
  id: string;
  user_id: string;
  user_email: string | null;
  request_kind?: "plan" | "addon";
  addon_id?: string | null;
  addon_quantity?: number | null;
  requested_tier: string;
  billing_cycle: "monthly" | "annual";
  duration_days: number;
  amount_mt?: number;
  expected_amount_mt?: number | null;
  paid_amount_mt?: number | null;
  provider: "mpesa" | "emola";
  payment_reference: string;
  sms_text?: string;
  proof_text?: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  created_at: string;
}

interface EditableOrg {
  id: string;
  name: string;
  slug: string;
  owner_email: string | null;
  billing_tier: string;
  max_agents: number;
  max_whatsapp_sessions: number;
  monthly_ai_limit: number | null;
  ai_replies_used: number;
  feature_overrides: Record<string, boolean>;
}

interface EditableAddon {
  id: string;
  name: string;
  description: string;
  addon_type: string;
  feature_key: string | null;
  monthly_price_mt: number;
  is_active: boolean;
  sort_order: number;
}

const TIER_LABELS: Record<string, string> = {
  free: "Gratuito",
  essential: "Essencial",
  growth: "Crescimento",
  team: "Pacote Coletivo",
  enterprise: "Enterprise",
};
import { toast } from "sonner";
import { apiFetch } from "../lib/api";

interface EditablePlan {
  id: string;
  name: string;
  tagline: string;
  monthly_price_mt: number | null;
  annual_discount_rate: number;
  is_price_ref: boolean;
  badge: string | null;
  is_highlighted: boolean;
  sort_order: number;
  max_agents: number;
  max_whatsapp_sessions: number;
  monthly_ai_limit: number | null;
  max_catalog_items: number | null;
  features: string[];
  cta_label: string;
  is_active: boolean;
}

const inputCls =
  "w-full rounded-lg border border-white/10 bg-[#030712] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none disabled:opacity-50";

export default function AdminPlans() {
  const [tab, setTab] = useState<"catalog" | "addons" | "trial" | "orgs" | "requests">("catalog");
  const [addons, setAddons] = useState<EditableAddon[]>([]);
  const [addonsLoading, setAddonsLoading] = useState(false);
  const [savingAddonId, setSavingAddonId] = useState<string | null>(null);
  const [trialCfg, setTrialCfg] = useState<{
    linkEnabled: boolean;
    botEnabled: boolean;
    trialPlan: "essential" | "growth" | "team";
    durationDays: number;
    maxClaims: string;
    claimsUsed: number;
  }>({
    linkEnabled: false,
    botEnabled: false,
    trialPlan: "growth",
    durationDays: 7,
    maxClaims: "",
    claimsUsed: 0,
  });
  const [savingTrial, setSavingTrial] = useState(false);
  const [requests, setRequests] = useState<UpgradeRequestRow[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [mpesaNumber, setMpesaNumber] = useState("");
  const [mpesaHolder, setMpesaHolder] = useState("");
  const [emolaNumber, setEmolaNumber] = useState("");
  const [emolaHolder, setEmolaHolder] = useState("");
  const [savingPaymentCfg, setSavingPaymentCfg] = useState(false);
  const [plans, setPlans] = useState<EditablePlan[]>([]);
  const [orgs, setOrgs] = useState<EditableOrg[]>([]);
  const [monthKey, setMonthKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingOrgId, setSavingOrgId] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/plans/catalog");
      if (!res?.success || !Array.isArray(res.data)) {
        throw new Error(res?.error || "Resposta inválida ao carregar o catálogo.");
      }
      setPlans(
        res.data.map((r: any) => ({
          id: String(r.id),
          name: String(r.name || ""),
          tagline: String(r.tagline || ""),
          monthly_price_mt: r.monthly_price_mt == null ? null : Number(r.monthly_price_mt),
          annual_discount_rate: typeof r.annual_discount_rate === "number" ? r.annual_discount_rate : 0.18,
          is_price_ref: Boolean(r.is_price_ref),
          badge: r.badge ? String(r.badge) : null,
          is_highlighted: Boolean(r.is_highlighted),
          sort_order: Number(r.sort_order ?? 1),
          max_agents: Number(r.max_agents ?? 1),
          max_whatsapp_sessions: Number(r.max_whatsapp_sessions ?? 1),
          monthly_ai_limit: r.monthly_ai_limit == null ? null : Number(r.monthly_ai_limit),
          max_catalog_items: r.max_catalog_items == null ? null : Number(r.max_catalog_items),
          features: Array.isArray(r.features) ? r.features.map(String) : [],
          cta_label: String(r.cta_label || "Escolher plano"),
          is_active: r.is_active !== false,
        })),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar os planos.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOrgs = useCallback(async () => {
    setOrgsLoading(true);
    try {
      const res = await apiFetch("/api/admin/organizations");
      if (!res?.success || !Array.isArray(res.data)) throw new Error(res?.error || "Erro ao carregar contas.");
      setMonthKey(String(res.monthKey || ""));
      setOrgs(res.data.map((o: any) => ({
        id: String(o.id),
        name: String(o.name || o.slug || "Sem nome"),
        slug: String(o.slug || ""),
        owner_email: o.owner_email ? String(o.owner_email) : null,
        billing_tier: String(o.billing_tier || o.plan || "free"),
        max_agents: Number(o.max_agents ?? 1),
        max_whatsapp_sessions: Number(o.max_whatsapp_sessions ?? 1),
        monthly_ai_limit: o.monthly_ai_limit == null ? null : Number(o.monthly_ai_limit),
        ai_replies_used: Number(o.ai_replies_used ?? 0),
        feature_overrides: o.feature_overrides && typeof o.feature_overrides === "object" ? { ...o.feature_overrides } : {},
      })));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar as organizações.");
    } finally {
      setOrgsLoading(false);
    }
  }, []);

  const loadAddons = useCallback(async () => {
    setAddonsLoading(true);
    try {
      const res = await apiFetch("/api/admin/addons");
      if (!res?.success || !Array.isArray(res.data)) throw new Error(res?.error || "Erro ao carregar add-ons.");
      setAddons(
        res.data.map((a: any) => ({
          id: String(a.id),
          name: String(a.name || ""),
          description: String(a.description || ""),
          addon_type: String(a.addon_type || "capacity"),
          feature_key: a.feature_key ? String(a.feature_key) : null,
          monthly_price_mt: Number(a.monthly_price_mt ?? 0),
          is_active: a.is_active !== false,
          sort_order: Number(a.sort_order ?? 0),
        })),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar o catálogo de add-ons.");
    } finally {
      setAddonsLoading(false);
    }
  }, []);

  const loadTrialCampaign = useCallback(async () => {
    try {
      const res = await apiFetch("/api/admin/trial-campaign");
      if (res?.success && res.data) {
        setTrialCfg({
          linkEnabled: Boolean(res.data.linkEnabled),
          botEnabled: Boolean(res.data.botEnabled),
          trialPlan: (res.data.trialPlan || "growth") as "essential" | "growth" | "team",
          durationDays: Number(res.data.durationDays || 7),
          maxClaims: res.data.maxClaims == null ? "" : String(res.data.maxClaims),
          claimsUsed: Number(res.data.claimsUsed || 0),
        });
      }
    } catch {
      // soft-fail
    }
  }, []);

  const loadPaymentConfig = useCallback(async () => {
    try {
      const res = await apiFetch("/api/plans/upgrade-config");
      if (res?.success && res.data) {
        setMpesaNumber(String(res.data.mpesaNumber || ""));
        setMpesaHolder(String(res.data.mpesaHolder || res.data.paymentHolder || ""));
        setEmolaNumber(String(res.data.emolaNumber || ""));
        setEmolaHolder(String(res.data.emolaHolder || res.data.paymentHolder || ""));
      }
    } catch {}
  }, []);

  const handleSavePaymentConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPaymentCfg(true);
    try {
      const res = await apiFetch("/api/admin/upgrade-config", {
        method: "PUT",
        body: JSON.stringify({
          mpesa_number: mpesaNumber.trim(),
          mpesa_holder: mpesaHolder.trim(),
          emola_number: emolaNumber.trim(),
          emola_holder: emolaHolder.trim(),
          payment_holder: mpesaHolder.trim() || emolaHolder.trim(),
        }),
      });
      if (res?.success) toast.success(res.message || "Dados de pagamento guardados!");
      else toast.error(res?.error || "Não foi possível guardar os dados.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao guardar dados de pagamento.");
    } finally {
      setSavingPaymentCfg(false);
    }
  };

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    try {
      const res = await apiFetch("/api/admin/upgrade-requests");
      if (!res?.success || !Array.isArray(res.data)) throw new Error(res?.error || "Erro ao carregar pedidos.");
      setRequests(res.data as UpgradeRequestRow[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar os pedidos de upgrade.");
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  const handleDeleteRequest = async (id: string) => {
    setReviewingId(id);
    try {
      const res = await apiFetch(`/api/admin/upgrade-requests/${id}`, { method: "DELETE" });
      if (res?.success) {
        setRequests((prev) => prev.filter((r) => r.id !== id));
        toast.success("Pedido removido do histórico.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível apagar o pedido.");
    } finally {
      setReviewingId(null);
    }
  };

  const handleReviewRequest = async (id: string, action: "approve" | "reject") => {
    setReviewingId(id);
    try {
      const res = await apiFetch(`/api/admin/upgrade-requests/${encodeURIComponent(id)}/${action}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (res?.success) {
        toast.success(res.message || (action === "approve" ? "Pedido aprovado!" : "Pedido rejeitado."));
        await Promise.all([loadRequests(), loadOrgs()]);
      } else {
        toast.error(res?.error || "Falha ao atualizar o pedido.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao processar o pedido.");
    } finally {
      setReviewingId(null);
    }
  };

  useEffect(() => {
    void loadCatalog();
    void loadAddons();
    void loadTrialCampaign();
    void loadOrgs();
    void loadRequests();
    void loadPaymentConfig();
  }, [loadCatalog, loadAddons, loadTrialCampaign, loadOrgs, loadRequests, loadPaymentConfig]);

  const setOrgField = <K extends keyof EditableOrg>(id: string, field: K, value: EditableOrg[K]) => {
    setOrgs((prev) => prev.map((o) => (o.id === id ? { ...o, [field]: value } : o)));
  };

  const handleTierChange = (orgId: string, tier: string) => {
    const def = plans.find((p) => p.id === tier);
    setOrgs((prev) => prev.map((o) => o.id !== orgId ? o : {
      ...o,
      billing_tier: tier,
      ...(def ? { max_agents: def.max_agents, max_whatsapp_sessions: def.max_whatsapp_sessions, monthly_ai_limit: def.monthly_ai_limit } : {}),
    }));
  };

  const setAddonField = <K extends keyof EditableAddon>(id: string, field: K, value: EditableAddon[K]) => {
    setAddons((prev) => prev.map((a) => (a.id === id ? { ...a, [field]: value } : a)));
  };

  const handleSaveTrial = async () => {
    setSavingTrial(true);
    try {
      const res = await apiFetch("/api/admin/trial-campaign", {
        method: "PUT",
        body: JSON.stringify({
          linkEnabled: trialCfg.linkEnabled,
          botEnabled: trialCfg.botEnabled,
          trialPlan: trialCfg.trialPlan,
          durationDays: trialCfg.durationDays,
          maxClaims: trialCfg.maxClaims.trim() === "" ? null : Number(trialCfg.maxClaims),
        }),
      });
      if (res?.success) {
        toast.success(res.message || "Campanha de teste grátis guardada!");
        if (res.data) {
          setTrialCfg((p) => ({ ...p, claimsUsed: Number(res.data.claimsUsed ?? p.claimsUsed) }));
        }
      } else {
        toast.error(res?.error || "Não foi possível guardar a campanha.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao guardar campanha.");
    } finally {
      setSavingTrial(false);
    }
  };

  const handleSaveAddon = async (addon: EditableAddon) => {
    setSavingAddonId(addon.id);
    try {
      const res = await apiFetch(`/api/admin/addons/${encodeURIComponent(addon.id)}`, {
        method: "PUT",
        body: JSON.stringify(addon),
      });
      if (res?.success) toast.success(res.message || `Add-on "${addon.name}" guardado!`);
      else toast.error(res?.error || "Não foi possível guardar este add-on.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao guardar add-on.");
    } finally {
      setSavingAddonId(null);
    }
  };

  const handleSaveOrg = async (org: EditableOrg) => {
    setSavingOrgId(org.id);
    try {
      const res = await apiFetch(`/api/admin/organizations/${encodeURIComponent(org.id)}/plan`, {
        method: "PUT",
        body: JSON.stringify({
          billing_tier: org.billing_tier,
          max_agents: org.max_agents,
          max_whatsapp_sessions: org.max_whatsapp_sessions,
          monthly_ai_limit: org.monthly_ai_limit,
          feature_overrides: org.feature_overrides,
        }),
      });
      if (res?.success) toast.success(res.message || `Plano de ${org.name} atualizado!`);
      else toast.error(res?.error || "Não foi possível guardar este utilizador.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar organização.");
    } finally {
      setSavingOrgId(null);
    }
  };

  const setField = <K extends keyof EditablePlan>(id: string, field: K, value: EditablePlan[K]) => {
    setPlans((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  };

  const handleSave = async (plan: EditablePlan) => {
    setSavingId(plan.id);
    try {
      const res = await apiFetch(`/api/admin/plans/${encodeURIComponent(plan.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          ...plan,
          badge: plan.badge?.trim() ? plan.badge.trim() : null,
          features: plan.features.map((f) => f.trim()).filter(Boolean),
        }),
      });
      if (res?.success) toast.success(res.message || `Plano ${plan.name} guardado!`);
      else toast.error(res?.error || "Não foi possível guardar este plano.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao guardar alterações.");
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#030712] text-slate-300">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
        <span>A carregar o catálogo AgentX 2.0…</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 rounded-2xl border border-white/10 bg-[#030712] p-4 text-white sm:p-6">
      <header className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <Sparkles size={12} /> Catálogo AgentX 2.0
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Editar planos públicos</h1>
          <p className="mt-1 text-sm text-slate-400">
            O que guardares aqui reflete-se logo na landing page e nos limites do painel.
          </p>
        </div>
        <Link
          to="/plans"
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-slate-100 hover:border-emerald-400/50"
        >
          <ArrowLeft size={15} /> Voltar aos planos
        </Link>
      </header>

      <div className="inline-flex flex-wrap rounded-xl border border-white/10 bg-[#08111e] p-1 text-xs font-semibold">
        <button type="button" onClick={() => setTab("catalog")} className={`rounded-lg px-4 py-2 transition ${tab === "catalog" ? "bg-emerald-400 text-slate-950" : "text-slate-300 hover:text-white"}`}>Catálogo de planos</button>
        <button type="button" onClick={() => setTab("addons")} className={`rounded-lg px-4 py-2 transition ${tab === "addons" ? "bg-emerald-400 text-slate-950" : "text-slate-300 hover:text-white"}`}>Catálogo de add-ons ({addons.length})</button>
        <button type="button" onClick={() => setTab("trial")} className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition ${tab === "trial" ? "bg-emerald-400 text-slate-950" : "text-slate-300 hover:text-white"}`}><Gift size={13} /> Teste grátis ({trialCfg.linkEnabled || trialCfg.botEnabled ? "ON" : "OFF"})</button>
        <button type="button" onClick={() => setTab("orgs")} className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition ${tab === "orgs" ? "bg-emerald-400 text-slate-950" : "text-slate-300 hover:text-white"}`}><Users size={13} /> Contas & add-ons ({orgs.length})</button>
        <button type="button" onClick={() => setTab("requests")} className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition ${tab === "requests" ? "bg-emerald-400 text-slate-950" : "text-slate-300 hover:text-white"}`}><Clock size={13} /> Pedidos de upgrade ({requests.filter((r) => r.status === "pending").length})</button>
      </div>

      {tab === "trial" ? (
        <section className="max-w-2xl space-y-5 rounded-2xl border border-white/10 bg-[#08111e] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Gift size={18} className="text-emerald-400" />
                Campanha de Teste Grátis (7 dias)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Liga ou desliga com 1 clique. Quando os dias acabam, o downgrade automático devolve a conta ao plano Gratuito.
              </p>
            </div>
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-bold text-emerald-300">
              {trialCfg.claimsUsed} ativações usadas
            </span>
          </div>

          <div className="space-y-3">
            <label className="flex items-start justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 cursor-pointer">
              <div>
                <p className="text-sm font-bold text-white">Link direto de registo</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ativa automaticamente o teste ao criar conta através do link abaixo.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="rounded bg-slate-950 px-2 py-1 text-[11px] text-emerald-300">
                    {`${window.location.origin}/login?trial=${trialCfg.trialPlan}${trialCfg.durationDays}`}
                  </code>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      const url = `${window.location.origin}/login?trial=${trialCfg.trialPlan}${trialCfg.durationDays}`;
                      void navigator.clipboard?.writeText(url);
                      toast.success("Link de teste grátis copiado!");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/10"
                  >
                    <Copy size={11} /> Copiar link
                  </button>
                </div>
              </div>
              <input
                type="checkbox"
                checked={trialCfg.linkEnabled}
                onChange={(e) => setTrialCfg((p) => ({ ...p, linkEnabled: e.target.checked }))}
                className="h-5 w-5 accent-emerald-400 shrink-0 mt-0.5"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 cursor-pointer">
              <div>
                <p className="text-sm font-bold text-white">Comando <code className="text-emerald-300">TESTE7</code> no WhatsApp do admin</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Quando um cliente envia <strong>TESTE7</strong> para o WhatsApp da tua conta admin, recebe um código único em <code className="text-slate-300">license_keys</code> para ativar em <code>/activate</code> (1 por número).
                </p>
              </div>
              <input
                type="checkbox"
                checked={trialCfg.botEnabled}
                onChange={(e) => setTrialCfg((p) => ({ ...p, botEnabled: e.target.checked }))}
                className="h-5 w-5 accent-emerald-400 shrink-0 mt-0.5"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-300">Plano oferecido</span>
              <select
                className={inputCls}
                value={trialCfg.trialPlan}
                onChange={(e) => setTrialCfg((p) => ({ ...p, trialPlan: e.target.value as "essential" | "growth" | "team" }))}
              >
                <option value="growth">Crescimento (Growth)</option>
                <option value="essential">Essencial</option>
                <option value="team">Pacote Coletivo</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-300">Duração (dias)</span>
              <input
                type="number"
                min={1}
                max={30}
                className={inputCls}
                value={trialCfg.durationDays}
                onChange={(e) => setTrialCfg((p) => ({ ...p, durationDays: Math.max(1, Math.min(30, Number(e.target.value) || 7)) }))}
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-300">Limite de vagas (opcional)</span>
              <input
                type="number"
                min={1}
                placeholder="Ilimitado"
                className={inputCls}
                value={trialCfg.maxClaims}
                onChange={(e) => setTrialCfg((p) => ({ ...p, maxClaims: e.target.value }))}
              />
            </label>
          </div>

          <button
            type="button"
            disabled={savingTrial}
            onClick={() => void handleSaveTrial()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
          >
            {savingTrial ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            {savingTrial ? "A guardar…" : "Guardar campanha de teste"}
          </button>
        </section>
      ) : tab === "addons" ? (
        addonsLoading ? (
          <div className="flex min-h-[200px] items-center justify-center gap-2 text-sm text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> A carregar add-ons…
          </div>
        ) : addons.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#08111e] p-8 text-center text-sm text-slate-400">
            Ainda não há add-ons cadastrados em <code className="text-emerald-300">addon_catalog</code>.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {addons.map((a) => (
              <section key={a.id} className="space-y-4 rounded-2xl border border-white/10 bg-[#08111e] p-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      {a.id}{a.feature_key ? ` · feature: ${a.feature_key}` : ""}
                    </p>
                    <h2 className="text-base font-bold text-white">{a.name}</h2>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a.is_active}
                      onChange={(e) => setAddonField(a.id, "is_active", e.target.checked)}
                      className="h-4 w-4 accent-emerald-400"
                    />
                    Ativo
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-semibold text-slate-300">Nome</span>
                    <input className={inputCls} value={a.name} onChange={(e) => setAddonField(a.id, "name", e.target.value)} />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-semibold text-slate-300">Descrição</span>
                    <textarea rows={2} className={inputCls} value={a.description} onChange={(e) => setAddonField(a.id, "description", e.target.value)} />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-300">Preço mensal (MT)</span>
                    <input
                      type="number"
                      min={0}
                      className={inputCls}
                      value={a.monthly_price_mt}
                      onChange={(e) => setAddonField(a.id, "monthly_price_mt", Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-300">Ordem</span>
                    <input
                      type="number"
                      className={inputCls}
                      value={a.sort_order}
                      onChange={(e) => setAddonField(a.id, "sort_order", Number(e.target.value) || 0)}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={savingAddonId === a.id}
                  onClick={() => void handleSaveAddon(a)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
                >
                  {savingAddonId === a.id ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  {savingAddonId === a.id ? "A guardar…" : "Guardar add-on"}
                </button>
              </section>
            ))}
          </div>
        )
      ) : tab === "catalog" ? (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {plans.map((p) => (
          <section key={p.id} className="space-y-4 rounded-2xl border border-white/10 bg-[#08111e] p-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">{p.id}</p>
                <h2 className="text-lg font-bold">{p.name}</h2>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={p.is_active}
                  onChange={(e) => setField(p.id, "is_active", e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
                Ativo
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Nome</span>
                <input className={inputCls} value={p.name} onChange={(e) => setField(p.id, "name", e.target.value)} />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Badge (opcional)</span>
                <input
                  className={inputCls}
                  value={p.badge ?? ""}
                  placeholder="Ex: Mais popular"
                  onChange={(e) => setField(p.id, "badge", e.target.value || null)}
                />
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-300">Tagline</span>
                <input className={inputCls} value={p.tagline} onChange={(e) => setField(p.id, "tagline", e.target.value)} />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Preço mensal (MT)</span>
                <input
                  type="number"
                  min={0}
                  className={inputCls}
                  disabled={p.monthly_price_mt === null}
                  value={p.monthly_price_mt ?? ""}
                  placeholder="Sob consulta"
                  onChange={(e) =>
                    setField(p.id, "monthly_price_mt", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
                <label className="mt-1 inline-flex items-center gap-2 text-[11px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={p.monthly_price_mt === null}
                    onChange={(e) => setField(p.id, "monthly_price_mt", e.target.checked ? null : 0)}
                    className="h-3.5 w-3.5 accent-emerald-400"
                  />
                  Sob consulta
                </label>
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Desconto anual (%)</span>
                <input
                  type="number"
                  min={0}
                  max={90}
                  className={inputCls}
                  value={Math.round(p.annual_discount_rate * 100)}
                  onChange={(e) =>
                    setField(p.id, "annual_discount_rate", Math.max(0, Math.min(0.9, Number(e.target.value) / 100)))
                  }
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Lugares (agentes)</span>
                <input
                  type="number"
                  min={1}
                  className={inputCls}
                  value={p.max_agents}
                  onChange={(e) => setField(p.id, "max_agents", Math.max(1, Number(e.target.value) || 1))}
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Sessões WhatsApp</span>
                <input
                  type="number"
                  min={1}
                  className={inputCls}
                  value={p.max_whatsapp_sessions}
                  onChange={(e) => setField(p.id, "max_whatsapp_sessions", Math.max(1, Number(e.target.value) || 1))}
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Limite IA / mês (vazio = ilimitado)</span>
                <input
                  type="number"
                  min={0}
                  className={inputCls}
                  value={p.monthly_ai_limit ?? ""}
                  onChange={(e) =>
                    setField(p.id, "monthly_ai_limit", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))
                  }
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Itens catálogo (vazio = ilimitado)</span>
                <input
                  type="number"
                  min={0}
                  className={inputCls}
                  value={p.max_catalog_items ?? ""}
                  onChange={(e) =>
                    setField(p.id, "max_catalog_items", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))
                  }
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Botão (CTA)</span>
                <input className={inputCls} value={p.cta_label} onChange={(e) => setField(p.id, "cta_label", e.target.value)} />
              </label>

              <div className="flex flex-wrap items-center gap-4 pt-4 text-slate-300">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.is_price_ref}
                    onChange={(e) => setField(p.id, "is_price_ref", e.target.checked)}
                    className="h-4 w-4 accent-emerald-400"
                  />
                  Valor ref.
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.is_highlighted}
                    onChange={(e) => setField(p.id, "is_highlighted", e.target.checked)}
                    className="h-4 w-4 accent-emerald-400"
                  />
                  Destacar
                </label>
              </div>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold text-slate-300">Funcionalidades (uma por linha)</span>
                <textarea
                  rows={4}
                  className={inputCls}
                  value={p.features.join("\n")}
                  onChange={(e) => setField(p.id, "features", e.target.value.split("\n"))}
                />
              </label>
            </div>

            <button
              type="button"
              disabled={savingId === p.id}
              onClick={() => void handleSave(p)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
            >
              {savingId === p.id ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingId === p.id ? "A guardar…" : `Guardar ${p.name}`}
            </button>
          </section>
        ))}
      </div>
      ) : tab === "requests" ? (
        <div className="space-y-5">
          <form onSubmit={handleSavePaymentConfig} className="space-y-4 rounded-2xl border border-emerald-400/20 bg-[#08111e] p-5">
            <div className="border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-white">Dados de pagamento (M-Pesa / e-Mola)</h2>
              <p className="mt-0.5 text-xs text-slate-400">Mostrados automaticamente no modal de upgrade.</p>
            </div>
            {(!mpesaNumber.trim() || !emolaNumber.trim() || !mpesaHolder.trim() || !emolaHolder.trim()) && (
              <div role="alert" className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                Atenção: preenche o número e o titular de M-Pesa e e-Mola para que os clientes vejam os dados reais ao pedir upgrade.
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Número M-Pesa</span>
                <input className={inputCls} value={mpesaNumber} onChange={(e) => setMpesaNumber(e.target.value)} placeholder="84XXXXXXX" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Titular M-Pesa</span>
                <input className={inputCls} value={mpesaHolder} onChange={(e) => setMpesaHolder(e.target.value)} placeholder="Nome completo (M-Pesa)" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Número e-Mola</span>
                <input className={inputCls} value={emolaNumber} onChange={(e) => setEmolaNumber(e.target.value)} placeholder="87XXXXXXX" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-300">Titular e-Mola</span>
                <input className={inputCls} value={emolaHolder} onChange={(e) => setEmolaHolder(e.target.value)} placeholder="Nome completo (e-Mola)" />
              </label>
            </div>
            <button type="submit" disabled={savingPaymentCfg} className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60">
              {savingPaymentCfg ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {savingPaymentCfg ? "A guardar…" : "Guardar dados de pagamento"}
            </button>
          </form>
        {requestsLoading ? (
          <div className="flex min-h-[200px] items-center justify-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> A carregar pedidos de upgrade…</div>
        ) : requests.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#08111e] p-8 text-center text-sm text-slate-400">Sem pedidos de upgrade registados.</div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {requests.map((r) => (
              <section key={r.id} className="space-y-3 rounded-2xl border border-white/10 bg-[#08111e] p-5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <p className="font-bold text-white text-sm">{r.user_email || r.user_id}</p>
                    <p className="text-slate-400">
                      {r.request_kind === "addon" ? `Add-on: ${r.addon_id || "?"} ×${r.addon_quantity || 1}` : (TIER_LABELS[r.requested_tier] || r.requested_tier)} · {r.billing_cycle === "annual" ? "Anual (365d)" : "Mensal (30d)"} · {Number(r.expected_amount_mt ?? r.amount_mt ?? r.paid_amount_mt ?? 0).toLocaleString("pt-MZ")} MT
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase ${r.status === "pending" ? "bg-amber-400/15 text-amber-300" : r.status === "approved" ? "bg-emerald-400/15 text-emerald-300" : "bg-rose-400/15 text-rose-300"}`}>
                    {r.status}
                  </span>
                </div>
                <div className="space-y-1 text-slate-300">
                  <p><strong>Método:</strong> {r.provider.toUpperCase()} · <strong>Ref:</strong> <span className="font-mono text-emerald-300">{r.payment_reference}</span></p>
                  <p className="text-[11px] text-slate-400">{new Date(r.created_at).toLocaleString("pt-MZ")}</p>
                </div>
                <pre className="whitespace-pre-wrap rounded-xl border border-white/10 bg-[#030712] p-3 text-[11px] text-slate-200">{r.sms_text || r.proof_text || ""}</pre>
                {r.status === "pending" ? (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={reviewingId === r.id}
                      onClick={() => void handleReviewRequest(r.id, "approve")}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 py-2 font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
                    >
                      {reviewingId === r.id ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                      Aprovar
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === r.id}
                      onClick={() => void handleReviewRequest(r.id, "reject")}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                    >
                      <XCircle size={14} />
                      Rejeitar
                    </button>
                  </div>
                ) : (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={reviewingId === r.id}
                      onClick={() => void handleDeleteRequest(r.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-60"
                    >
                      {reviewingId === r.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                      Apagar do histórico
                    </button>
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
        </div>
      ) : orgsLoading ? (
        <div className="flex min-h-[200px] items-center justify-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> A carregar contas…</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {orgs.map((o) => (
            <section key={o.id} className="space-y-4 rounded-2xl border border-white/10 bg-[#08111e] p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-bold text-white">{o.name}</h2>
                  <p className="text-xs text-slate-400">{o.slug}{o.owner_email ? ` · ${o.owner_email}` : ""}</p>
                </div>
                <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  IA {monthKey ? `(${monthKey})` : "mês"}: {o.ai_replies_used} / {o.monthly_ai_limit ?? "∞"}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-semibold text-slate-300">Plano (preenche limites base)</span>
                  <select className={inputCls} value={o.billing_tier} onChange={(e) => handleTierChange(o.id, e.target.value)}>
                    {["free", "essential", "growth", "team", "enterprise"].map((t) => <option key={t} value={t}>{TIER_LABELS[t] || t}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-300">Lugares (add-on)</span>
                  <input type="number" min={1} className={inputCls} value={o.max_agents} onChange={(e) => setOrgField(o.id, "max_agents", Math.max(1, Number(e.target.value) || 1))} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-300">Sessões WhatsApp (add-on)</span>
                  <input type="number" min={1} className={inputCls} value={o.max_whatsapp_sessions} onChange={(e) => setOrgField(o.id, "max_whatsapp_sessions", Math.max(1, Number(e.target.value) || 1))} />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-semibold text-slate-300">Limite IA/mês (vazio = ilimitado)</span>
                  <input type="number" min={0} className={inputCls} value={o.monthly_ai_limit ?? ""} onChange={(e) => setOrgField(o.id, "monthly_ai_limit", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))} />
                </label>
                <div className="sm:col-span-2 flex flex-wrap gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(o.feature_overrides?.pos || o.billing_tier === "enterprise")}
                      onChange={(e) =>
                        setOrgField(o.id, "feature_overrides", {
                          ...(o.feature_overrides || {}),
                          pos: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-emerald-400"
                    />
                    <span className="font-semibold text-slate-200">PDV / Balcão</span>
                  </label>
                  <label className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(o.feature_overrides?.pages || o.billing_tier === "enterprise")}
                      onChange={(e) =>
                        setOrgField(o.id, "feature_overrides", {
                          ...(o.feature_overrides || {}),
                          pages: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-emerald-400"
                    />
                    <span className="font-semibold text-slate-200">AgentX Pages</span>
                  </label>
                </div>
              </div>
              <button type="button" disabled={savingOrgId === o.id} onClick={() => void handleSaveOrg(o)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60">
                {savingOrgId === o.id ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {savingOrgId === o.id ? "A guardar…" : "Guardar"}
              </button>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
