import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, Flame, Clock, Send, HelpCircle } from "lucide-react";
import { apiFetch } from "../lib/api";
import { toCanonicalNiche, type BusinessNiche } from "../lib/niches";

interface RadarItem {
  id: string;
  name?: string | null;
  phone?: string | null;
  stage?: string | null;
  status?: string | null;
  value?: number | null;
  hoursSinceActivity: number;
  hoursInStage: number;
  bucket: "critico" | "em_risco" | "em_voo" | "em_dia";
  next_followup_at?: string | null;
}

interface RadarResponse {
  items: RadarItem[];
  counts: { critico: number; em_risco: number; em_voo: number };
  sem_proximo_passo: number;
}

const BUCKET_META = {
  critico: { label: "Crítico", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  em_risco: { label: "Em risco", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  em_voo: { label: "Em voo", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  em_dia: { label: "Em dia", cls: "bg-slate-50 text-slate-600 border-slate-200" },
} as const;

export function RadarLeadsCard({ niche }: { niche: BusinessNiche }) {
  const canonical = toCanonicalNiche(niche);
  const [data, setData] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch(`/api/leads/radar?niche=${encodeURIComponent(canonical)}`)
      .then((res) => {
        if (active && res && res.counts) setData(res as RadarResponse);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [canonical]);

  const counts = data?.counts ?? { critico: 0, em_risco: 0, em_voo: 0 };
  const semProximo = data?.sem_proximo_passo ?? 0;
  const topCold = (data?.items ?? []).slice(0, 5);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">Radar de Leads Frios</h3>
            <p className="text-[11px] text-slate-500">Oportunidades paradas que precisam da tua atenção</p>
          </div>
        </div>
        <Link
          to="/leads"
          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline shrink-0"
        >
          Abrir Leads <ArrowRight size={13} />
        </Link>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
            <p className="text-[10px] font-bold uppercase text-rose-700 flex items-center gap-1">
              <Flame size={12} /> Crítico
            </p>
            <p className="text-xl font-black text-rose-800 mt-1">{loading ? "…" : counts.critico}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
            <p className="text-[10px] font-bold uppercase text-amber-800 flex items-center gap-1">
              <Clock size={12} /> Em Risco
            </p>
            <p className="text-xl font-black text-amber-900 mt-1">{loading ? "…" : counts.em_risco}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <p className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
              <Send size={12} /> Em Voo
            </p>
            <p className="text-xl font-black text-emerald-800 mt-1">{loading ? "…" : counts.em_voo}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[10px] font-bold uppercase text-slate-600 flex items-center gap-1">
              <HelpCircle size={12} /> Sem próximo passo
            </p>
            <p className="text-xl font-black text-slate-900 mt-1">{loading ? "…" : semProximo}</p>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">A analisar atividade dos leads…</p>
        ) : topCold.length === 0 ? (
          <p className="text-xs text-slate-500">Excelente! Não tens leads frios ou parados neste momento.</p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/40">
            {topCold.map((item) => {
              const meta = BUCKET_META[item.bucket] || BUCKET_META.em_risco;
              return (
                <div key={item.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{item.name || item.phone || "Sem nome"}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.hoursSinceActivity} h sem atividade
                      {item.value ? ` · ${Number(item.value).toLocaleString("pt-MZ")} MT` : ""}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${meta.cls}`}>
                    {meta.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
