import { useEffect, useState } from "react";
import { BarChart3, Send, Package, AlertTriangle, CalendarCheck, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { toCanonicalNiche, type BusinessNiche } from "../lib/niches";
import { Card } from "./ui/Card";
import { Button } from "./ui/Button";

type Period = "day" | "week" | "month";

interface AnalyticsData {
  period: Period;
  sales: {
    totalOrders: number;
    approvedOrders: number;
    pendingOrders: number;
    cancelledOrders: number;
    revenueMt: number;
    topProducts: { name: string; quantity: number; revenue: number }[];
    lowStock: { id: string; name: string; stock: number; price: number; currency: string }[];
    stockSnapshot: { id: string; name: string; stock: number; price: number; currency: string }[];
    series: { label: string; value: number }[];
  };
  bookings: {
    total: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    topServices: { name: string; count: number }[];
    series: { label: string; value: number }[];
  };
  general: {
    messagesReceived: number;
    newLeads: number;
    convertedLeads: number;
    totalContacts: number;
    series: { label: string; value: number }[];
  };
}

const PERIOD_LABELS: Record<Period, string> = {
  day: "Hoje",
  week: "Semana",
  month: "Mês",
};

export function NicheAnalyticsPanel({ niche }: { niche: BusinessNiche }) {
  const canonical = toCanonicalNiche(niche);
  const [period, setPeriod] = useState<Period>("week");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch(`/api/analytics/niche?period=${period}`)
      .then((res) => {
        if (active && res?.data) setData(res.data);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [period]);

  const handleSendReport = async () => {
    setSending(true);
    try {
      const res = await apiFetch("/api/analytics/niche/send-report", {
        method: "POST",
        body: JSON.stringify({ period, niche: canonical }),
      });
      if (res?.success) {
        toast.success(`Relatório (${PERIOD_LABELS[period]}) enviado no WhatsApp.`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar o relatório.");
    } finally {
      setSending(false);
    }
  };

  const isSales = canonical === "retail" || canonical === "restaurant" || canonical === "pharmacy";
  const isBookings = canonical === "clinic" || canonical === "services" || canonical === "auto";
  const series = data ? (isSales ? data.sales.series : isBookings ? data.bookings.series : data.general.series) : [];
  const maxVal = Math.max(1, ...series.map((s) => s.value));
  const title = canonical === "auto"
    ? "Oficina: Revisões e Atendimentos"
    : canonical === "pharmacy"
      ? "Farmácia: Vendas e Stock Crítico"
      : canonical === "real_estate"
        ? "Imobiliária: Interessados e Leads"
        : canonical === "education"
          ? "Escola: Alunos e Inscrições"
          : isSales
            ? "Estatísticas de Vendas e Stock"
            : isBookings
              ? "Estatísticas de Marcações e Atendimentos"
              : "Resumo de Atendimento e Leads";

  const Icon = isSales ? Package : isBookings ? CalendarCheck : MessageSquare;

  return (
    <Card className="w-full border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <BarChart3 size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">{title}</h3>
            <p className="text-[11px] text-slate-500">Fuso horário Africa/Maputo · dados reais em tempo real</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(["day", "week", "month"] as Period[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors min-h-[32px] ${
                  period === p
                    ? "bg-white text-emerald-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSendReport}
            disabled={sending}
            className="gap-1.5 text-xs font-bold min-h-[40px] border-emerald-200 text-emerald-800 hover:bg-emerald-50"
          >
            <Send size={13} />
            {sending ? "A enviar..." : "Enviar relatório"}
          </Button>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">A carregar estatísticas…</div>
        ) : !data ? (
          <div className="py-8 text-center text-xs text-slate-500">Não foi possível obter as estatísticas agora.</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: KPIs + Chart */}
            <div className="lg:col-span-7 space-y-4">
              {isSales ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Faturação aprovada</p>
                    <p className="text-lg font-black text-emerald-700 mt-1">
                      {data.sales.revenueMt.toLocaleString("pt-MZ")} MT
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Vendas aprovadas</p>
                    <p className="text-lg font-black text-slate-900 mt-1">{data.sales.approvedOrders}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 col-span-2 sm:col-span-1">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Pendentes</p>
                    <p className="text-lg font-black text-amber-700 mt-1">{data.sales.pendingOrders}</p>
                  </div>
                </div>
              ) : isBookings ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Total marcações</p>
                    <p className="text-lg font-black text-slate-900 mt-1">{data.bookings.total}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Confirmadas</p>
                    <p className="text-lg font-black text-emerald-700 mt-1">{data.bookings.confirmed}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 col-span-2 sm:col-span-1">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Concluídas</p>
                    <p className="text-lg font-black text-slate-900 mt-1">{data.bookings.completed}</p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Mensagens recebidas</p>
                    <p className="text-lg font-black text-slate-900 mt-1">{data.general.messagesReceived}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Novos leads</p>
                    <p className="text-lg font-black text-emerald-700 mt-1">{data.general.newLeads}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 col-span-2 sm:col-span-1">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Convertidos</p>
                    <p className="text-lg font-black text-slate-900 mt-1">{data.general.convertedLeads}</p>
                  </div>
                </div>
              )}

              {/* Simple responsive bar chart */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-[11px] font-bold text-slate-600 mb-3">
                  {isSales ? "Receita por período (MT)" : isBookings ? "Marcações por período" : "Mensagens por período"}
                </p>
                {series.every((point) => point.value <= 0) ? (
                  <div className="h-28 flex items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                    <p className="text-xs text-slate-500">
                      {isSales
                        ? "Sem vendas registadas neste período. Assim que registares uma venda, o gráfico aparece aqui."
                        : isBookings
                          ? "Sem marcações neste período."
                          : "Sem mensagens neste período."}
                    </p>
                  </div>
                ) : (
                <div className="flex items-end gap-1.5 h-28">
                  {series.map((point) => {
                    const pct = Math.max(4, Math.round((point.value / maxVal) * 100));
                    return (
                      <div key={point.label} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                        <div className="w-full flex-1 flex items-end justify-center">
                          <div
                            title={`${point.label}: ${point.value.toLocaleString("pt-MZ")}`}
                            className={`w-full max-w-[36px] rounded-t-md transition-all ${
                              point.value > 0 ? "bg-emerald-500" : "bg-slate-200"
                            }`}
                            style={{ height: `${point.value > 0 ? pct : 6}%` }}
                          />
                        </div>
                        <span className="text-[9px] font-semibold text-slate-500 truncate w-full text-center">
                          {point.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            </div>

            {/* Right: Top items & stock */}
            <div className="lg:col-span-5 space-y-4">
              {isSales ? (
                <>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                    <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-2.5">
                      <Icon size={14} className="text-emerald-600" /> Top produtos vendidos
                    </h4>
                    {data.sales.topProducts.length === 0 ? (
                      <p className="text-xs text-slate-500">Sem vendas registadas neste período.</p>
                    ) : (
                      <div className="space-y-2">
                        {data.sales.topProducts.map((p) => (
                          <div key={p.name} className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800 truncate">{p.name}</span>
                            <span className="text-slate-600 whitespace-nowrap shrink-0">
                              <strong className="text-slate-900">{p.quantity} un</strong> · {p.revenue.toLocaleString("pt-MZ")} MT
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                    <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-2.5">
                      <AlertTriangle size={14} className="text-amber-600" /> Stock atual
                    </h4>
                    {(data.sales.stockSnapshot.length === 0) ? (
                      <p className="text-xs text-slate-500">Sem produtos ativos no catálogo.</p>
                    ) : (
                      <div className="space-y-2">
                        {data.sales.stockSnapshot.map((p) => (
                          <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-800 truncate">{p.name}</span>
                            <span className={`font-bold whitespace-nowrap shrink-0 ${p.stock <= 5 ? "text-amber-700" : "text-slate-600"}`}>
                              {p.stock} un
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : isBookings ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-2.5">
                    <Icon size={14} className="text-emerald-600" /> Serviços mais pedidos
                  </h4>
                  {data.bookings.topServices.length === 0 ? (
                    <p className="text-xs text-slate-500">Sem marcações registadas neste período.</p>
                  ) : (
                    <div className="space-y-2">
                      {data.bookings.topServices.map((s) => (
                        <div key={s.name} className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800 truncate">{s.name}</span>
                          <span className="font-bold text-slate-900 whitespace-nowrap shrink-0">{s.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-2.5">
                    <Icon size={14} className="text-emerald-600" /> Visão da base
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">Contactos totais</span>
                      <strong className="text-slate-900">{data.general.totalContacts}</strong>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">Mensagens no período</span>
                      <strong className="text-slate-900">{data.general.messagesReceived}</strong>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600">Leads convertidos</span>
                      <strong className="text-emerald-700">{data.general.convertedLeads}</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
