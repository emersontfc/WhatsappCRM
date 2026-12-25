import { useEffect, useState } from "react";
import {
  BarChart3,
  Clock,
  Eye,
  Save,
  Send,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/Card";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";

interface ReportSettings {
  niche: "retail" | "restaurant" | "clinic" | "services" | "general";
  enabled: boolean;
  send_hour: number;
  send_minute: number;
  timezone: string;
  daily_enabled: boolean;
  weekly_enabled: boolean;
  weekly_day: number;
  monthly_enabled: boolean;
  monthly_day: number;
  recipient_phone: string;
  include_stock_alerts: boolean;
  include_channel_split: boolean;
}

interface ReportLog {
  id: string;
  report_type: "daily" | "weekly" | "monthly";
  niche: string;
  recipient_phone: string;
  status: string;
  error: string | null;
  sent_at: string;
}

const WEEKDAYS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

const TYPE_LABEL: Record<string, string> = {
  daily: "Diário",
  weekly: "Semanal",
  monthly: "Mensal",
};

function formatDateMZ(iso: string) {
  try {
    return new Intl.DateTimeFormat("pt-MZ", {
      timeZone: "Africa/Maputo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function NicheReportsCard() {
  const [settings, setSettings] = useState<ReportSettings>({
    niche: "retail",
    enabled: false,
    send_hour: 20,
    send_minute: 0,
    timezone: "Africa/Maputo",
    daily_enabled: true,
    weekly_enabled: true,
    weekly_day: 0,
    monthly_enabled: true,
    monthly_day: 1,
    recipient_phone: "",
    include_stock_alerts: true,
    include_channel_split: true,
  });
  const [logs, setLogs] = useState<ReportLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewType, setPreviewType] = useState<"daily" | "weekly" | "monthly">("daily");
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [sJson, lJson] = await Promise.all([
        apiFetch("/api/reports/settings"),
        apiFetch("/api/reports/logs?limit=10").catch(() => ({ success: false, data: [] })),
      ]);
      if (sJson?.success && sJson?.data) {
        const d = sJson.data;
        setSettings({
          niche: d.niche || "retail",
          enabled: Boolean(d.enabled),
          send_hour: Number(d.send_hour ?? 20),
          send_minute: Number(d.send_minute ?? 0),
          timezone: d.timezone || "Africa/Maputo",
          daily_enabled: d.daily_enabled !== false,
          weekly_enabled: d.weekly_enabled !== false,
          weekly_day: Number(d.weekly_day ?? 0),
          monthly_enabled: d.monthly_enabled !== false,
          monthly_day: Number(d.monthly_day ?? 1),
          recipient_phone: d.recipient_phone || "",
          include_stock_alerts: d.include_stock_alerts !== false,
          include_channel_split: d.include_channel_split !== false,
        });
      }
      if (lJson?.success) setLogs(lJson.data ?? []);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível carregar os relatórios automáticos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await apiFetch("/api/reports/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao guardar.");
      toast.success("Configuração de relatórios automáticos guardada!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao guardar configuração.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePreview(type: "daily" | "weekly" | "monthly" = previewType) {
    setPreviewType(type);
    setPreviewing(true);
    try {
      const res = await apiFetch(`/api/reports/preview?type=${type}`);
      if (!res?.success || !res?.data) throw new Error(res?.error || "Erro na pré-visualização.");
      setPreviewText(res.data.message);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível gerar pré-visualização.");
    } finally {
      setPreviewing(false);
    }
  }

  async function handleSendNow() {
    setSending(true);
    try {
      // Save latest settings first so recipient_phone matches
      await apiFetch("/api/reports/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      const res = await apiFetch("/api/reports/send-now", {
        method: "POST",
        body: JSON.stringify({ type: previewType }),
      });
      if (!res?.success) throw new Error(res?.error || "Não foi possível enviar.");
      toast.success(`Relatório ${TYPE_LABEL[previewType]} enviado pelo WhatsApp!`);
      if (res.data?.message) setPreviewText(res.data.message);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar relatório agora.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base flex items-center gap-2 text-slate-900">
            <BarChart3 className="text-emerald-600" size={18} />
            Relatórios Automáticos por WhatsApp
          </CardTitle>
          <CardDescription>
            Recebe resumos diários, semanais e mensais adaptados ao teu nicho diretamente no WhatsApp.
          </CardDescription>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          {settings.enabled ? "Ativado" : "Desativado"}
        </label>
      </CardHeader>

      <CardContent className="space-y-5">
        {loading ? (
          <p className="text-sm text-slate-500">A carregar configuração...</p>
        ) : (
          <>
            {/* Grid principal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Nicho / Formato</label>
                <select
                  value={settings.niche}
                  onChange={(e) => setSettings((s) => ({ ...s, niche: e.target.value as any }))}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"
                >
                  <option value="retail">Loja & Comércio</option>
                  <option value="restaurant">Restaurante & Takeaway</option>
                  <option value="clinic">Clínica & Saúde</option>
                  <option value="services">Serviços</option>
                  <option value="general">Geral</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  WhatsApp destinatário (c/ indicativo)
                </label>
                <Input
                  placeholder="Ex.: 258841234567"
                  value={settings.recipient_phone}
                  onChange={(e) => setSettings((s) => ({ ...s, recipient_phone: e.target.value }))}
                  className="rounded-xl"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">
                  <Clock size={12} className="inline mr-1" />
                  Hora de envio ({settings.timezone})
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={23}
                    value={settings.send_hour}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, send_hour: Math.min(23, Math.max(0, Number(e.target.value) || 0)) }))
                    }
                    className="rounded-xl text-center"
                  />
                  <span className="font-bold text-slate-400">:</span>
                  <Input
                    type="number"
                    min={0}
                    max={59}
                    value={settings.send_minute}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, send_minute: Math.min(59, Math.max(0, Number(e.target.value) || 0)) }))
                    }
                    className="rounded-xl text-center"
                  />
                </div>
              </div>
            </div>

            {/* Frequências */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.daily_enabled}
                    onChange={(e) => setSettings((s) => ({ ...s, daily_enabled: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                  Relatório Diário
                </label>
                <p className="text-[11px] text-slate-500">Todos os dias às {String(settings.send_hour).padStart(2, "0")}:{String(settings.send_minute).padStart(2, "0")}.</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.weekly_enabled}
                    onChange={(e) => setSettings((s) => ({ ...s, weekly_enabled: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                  Relatório Semanal
                </label>
                <select
                  value={settings.weekly_day}
                  onChange={(e) => setSettings((s) => ({ ...s, weekly_day: Number(e.target.value) }))}
                  className="w-full h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                >
                  {WEEKDAYS.map((day, idx) => (
                    <option key={day} value={idx}>
                      {day}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.monthly_enabled}
                    onChange={(e) => setSettings((s) => ({ ...s, monthly_enabled: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                  Relatório Mensal
                </label>
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>Dia</span>
                  <Input
                    type="number"
                    min={1}
                    max={28}
                    value={settings.monthly_day}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, monthly_day: Math.min(28, Math.max(1, Number(e.target.value) || 1)) }))
                    }
                    className="h-8 w-16 rounded-lg text-center"
                  />
                </div>
              </div>
            </div>

            {/* Opções de conteúdo */}
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.include_stock_alerts}
                  onChange={(e) => setSettings((s) => ({ ...s, include_stock_alerts: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                Incluir alertas de stock inteligente e rutura
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.include_channel_split}
                  onChange={(e) => setSettings((s) => ({ ...s, include_channel_split: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                Incluir divisão WhatsApp vs. Balcão / PDV
              </label>
            </div>

            {/* Ações */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button onClick={handleSave} disabled={saving} className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                <Save size={15} className="mr-1.5" />
                {saving ? "A guardar..." : "Guardar configuração"}
              </Button>

              <select
                value={previewType}
                onChange={(e) => setPreviewType(e.target.value as any)}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
              >
                <option value="daily">Diário</option>
                <option value="weekly">Semanal</option>
                <option value="monthly">Mensal</option>
              </select>

              <Button variant="outline" onClick={() => handlePreview()} disabled={previewing} className="rounded-xl">
                <Eye size={15} className="mr-1.5" />
                {previewing ? "A gerar..." : "Pré-visualizar"}
              </Button>

              <Button variant="outline" onClick={handleSendNow} disabled={sending} className="rounded-xl border-emerald-200 text-emerald-700 hover:bg-emerald-50">
                <Send size={15} className="mr-1.5" />
                {sending ? "A enviar..." : "Enviar Agora"}
              </Button>
            </div>

            {/* Preview */}
            {previewText && (
              <div className="rounded-2xl border border-emerald-200 bg-[#efeae2] p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Pré-visualização no WhatsApp ({TYPE_LABEL[previewType]})
                </p>
                <div className="rounded-2xl rounded-tl-sm bg-white p-3.5 text-xs text-slate-800 whitespace-pre-wrap shadow-xs max-w-md leading-relaxed">
                  {previewText}
                </div>
              </div>
            )}

            {/* Histórico */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Últimos envios
                </h4>
                <button
                  type="button"
                  onClick={loadAll}
                  className="text-xs text-slate-400 hover:text-slate-700 inline-flex items-center gap-1"
                >
                  <RefreshCw size={12} /> Atualizar
                </button>
              </div>
              {logs.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum relatório enviado ainda.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <div key={l.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {l.status === "sent" ? (
                          <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                        ) : (
                          <AlertCircle size={14} className="text-rose-500 shrink-0" />
                        )}
                        <span className="font-bold text-slate-800">{TYPE_LABEL[l.report_type] || l.report_type}</span>
                        <span className="text-slate-500 truncate">{formatDateMZ(l.sent_at)}</span>
                        {l.error && <span className="text-rose-600 truncate">· {l.error}</span>}
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                          l.status === "sent"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {l.status === "sent" ? "Enviado" : "Falhou"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
