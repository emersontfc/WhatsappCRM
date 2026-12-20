import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Loader2, Save, Sparkles } from "lucide-react";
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
  const [plans, setPlans] = useState<EditablePlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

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

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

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
    </div>
  );
}
