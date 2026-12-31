import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  KeyRound,
  Mail,
  RefreshCw,
  Save,
  Server,
  Smartphone,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";

interface HealthPayload {
  timestamp: string;
  uptimeSeconds: number;
  memoryMb: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
  };
  services: {
    supabase: { ok: boolean; latencyMs: number | null; error?: string };
    resend: { configured: boolean; from: string };
    geminiEnv: { configured: boolean };
  };
  whatsapp: {
    totalSessions: number;
    connected: number;
    disconnected: number;
  };
  queues: {
    scheduledPending: number;
    scheduledFailed: number;
    reportsFailedToday: number;
  };
  revenue?: {
    estimatedMrrMt: number;
    activePaidUsers: number;
    pendingUpgrades: number;
    byTier: Record<string, number>;
  };
  retention?: {
    expiringSoon: Array<{ id: string; name: string; email: string; plan: string; expires_at: string; daysLeft: number }>;
    recentlyExpired: Array<{ id: string; name: string; email: string; plan: string; expires_at: string; daysAgo: number }>;
  };
  disk?: {
    totalGb: number;
    usedGb: number;
    freeGb: number;
    usedPct: number;
    alert: boolean;
  } | null;
  recentErrors: Array<{
    id: string;
    category: string;
    message: string;
    created_at: string;
  }>;
}

function formatUptime(totalSec: number): string {
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function formatTimeMZ(iso: string) {
  try {
    return new Intl.DateTimeFormat("pt-MZ", {
      timeZone: "Africa/Maputo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function AdminHealth() {
  const [data, setData] = useState<HealthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiKeyInfo, setAiKeyInfo] = useState<{ configured: boolean; source: "panel" | "env" | "none"; masked: string | null }>({
    configured: false,
    source: "none",
    masked: null,
  });
  const [aiKeyInput, setAiKeyInput] = useState("");
  const [savingAiKey, setSavingAiKey] = useState(false);

  const loadAiKey = async () => {
    try {
      const res = await apiFetch("/api/admin/ai-key");
      if (res?.success && res.data) {
        setAiKeyInfo({
          configured: Boolean(res.data.configured),
          source: res.data.source || "none",
          masked: res.data.masked || null,
        });
      }
    } catch {
      // soft-fail
    }
  };

  useEffect(() => {
    void loadAiKey();
  }, []);

  const handleSaveAiKey = async () => {
    if (!aiKeyInput.trim()) {
      toast.error("Cola a tua chave de API Gemini.");
      return;
    }
    setSavingAiKey(true);
    try {
      const res = await apiFetch("/api/admin/ai-key", {
        method: "PUT",
        body: JSON.stringify({ apiKey: aiKeyInput.trim() }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao guardar chave.");
      toast.success(res.message || "Chave global guardada e ativa!");
      setAiKeyInput("");
      if (res.data) setAiKeyInfo(res.data);
      void loadHealth();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível guardar a chave global.");
    } finally {
      setSavingAiKey(false);
    }
  };

  const handleRemoveAiKey = async () => {
    setSavingAiKey(true);
    try {
      const res = await apiFetch("/api/admin/ai-key", { method: "DELETE" });
      if (res?.success) {
        toast.success("Chave global removida.");
        setAiKeyInfo({ configured: false, source: "none", masked: null });
        void loadHealth();
      }
    } catch {
      toast.error("Erro ao remover chave.");
    } finally {
      setSavingAiKey(false);
    }
  };

  async function loadHealth() {
    setLoading(true);
    try {
      const res = await apiFetch("/api/admin/health");
      if (!res?.success || !res?.data) throw new Error(res?.error || "Erro ao consultar saúde.");
      setData(res.data);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível consultar a saúde do sistema.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadHealth();
  }, []);

  const StatusPill = ({ ok, labelOk = "OK", labelBad = "Atenção" }: { ok: boolean; labelOk?: string; labelBad?: string }) => (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
        ok ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
      }`}
    >
      {ok ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
      {ok ? labelOk : labelBad}
    </span>
  );

  return (
    <div className="space-y-6 pb-24 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2.5">
            <Server className="text-emerald-600" size={24} />
            Saúde do Sistema
          </h1>
          <p className="text-sm text-slate-500">
            Monitorização em tempo real do servidor, integrações e filas (acesso exclusivo Admin).
          </p>
        </div>
        <Button variant="outline" onClick={loadHealth} disabled={loading} className="rounded-xl shrink-0">
          <RefreshCw size={15} className={`mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Atualizar
        </Button>
      </div>

      {/* Disk Usage Alert Banner */}
      {data?.disk?.alert && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 flex items-center gap-3 text-sm text-rose-800">
          <AlertTriangle size={18} className="shrink-0 text-rose-600" />
          <span>
            <strong>Atenção — disco em {data.disk.usedPct}%</strong> ({data.disk.usedGb} GB / {data.disk.totalGb} GB usados, {data.disk.freeGb} GB livres). Corre <code className="px-1.5 py-0.5 rounded bg-rose-100 text-xs font-mono">sudo docker builder prune -af</code> na VPS para libertar espaço.
          </span>
        </div>
      )}

      {/* Core Services Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <Database size={18} className="text-slate-600" />
              <StatusPill ok={Boolean(data?.services.supabase.ok)} />
            </div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Supabase</p>
            <p className="text-sm font-bold text-slate-900">
              {data?.services.supabase.latencyMs !== null && data?.services.supabase.latencyMs !== undefined
                ? `${data.services.supabase.latencyMs} ms`
                : "Indisponível"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <Mail size={18} className="text-slate-600" />
              <StatusPill
                ok={Boolean(data?.services.resend.configured)}
                labelOk="Ativo"
                labelBad="Sem chave"
              />
            </div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Resend (Email)</p>
            <p className="text-xs font-medium text-slate-700 truncate">
              {data?.services.resend.from || "—"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <Bot size={18} className="text-slate-600" />
              <StatusPill
                ok={Boolean(data?.services.geminiEnv.configured)}
                labelOk="Chave env"
                labelBad="Por conta"
              />
            </div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Gemini (IA)</p>
            <p className="text-xs text-slate-600">
              {data?.services.geminiEnv.configured
                ? "Chave global definida no .env"
                : "Usa chaves individuais em /agent"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <Smartphone size={18} className="text-slate-600" />
              <StatusPill
                ok={(data?.whatsapp.connected ?? 0) > 0}
                labelOk={`${data?.whatsapp.connected ?? 0} online`}
                labelBad="0 online"
              />
            </div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Sessões WhatsApp</p>
            <p className="text-sm font-bold text-slate-900">
              {data?.whatsapp.connected ?? 0} / {data?.whatsapp.totalSessions ?? 0} ligadas
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Revenue & Plans Overview (Admin) */}
      {data?.revenue && (
        <Card className="border-emerald-200 bg-white">
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-slate-900">
              Receita Recorrente (MRR) &amp; Clientes por Plano
            </CardTitle>
            <CardDescription>
              Estimativa mensal com base nas contas pagas ativas (não expiradas).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5">
                <p className="text-[11px] font-bold uppercase text-emerald-700">MRR Estimado</p>
                <p className="text-2xl font-black text-emerald-900 mt-1">
                  {data.revenue.estimatedMrrMt.toLocaleString("pt-MZ")} MT
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">Clientes pagos ativos</p>
                <p className="text-2xl font-black text-slate-900 mt-1">
                  {data.revenue.activePaidUsers}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">Pedidos de upgrade pendentes</p>
                <p
                  className={`text-2xl font-black mt-1 ${
                    data.revenue.pendingUpgrades > 0 ? "text-amber-600" : "text-slate-900"
                  }`}
                >
                  {data.revenue.pendingUpgrades}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              {[
                { key: "free", label: "Gratuito" },
                { key: "essential", label: "Essencial" },
                { key: "growth", label: "Crescimento" },
                { key: "team", label: "Coletivo" },
                { key: "enterprise", label: "Enterprise" },
              ].map((t) => (
                <div key={t.key} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between">
                  <span className="text-slate-600 font-medium">{t.label}</span>
                  <span className="font-black text-slate-900">{data.revenue?.byTier?.[t.key] ?? 0}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Runtime & Queues */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-slate-200 bg-white">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2 text-slate-900">
              <Cpu size={17} className="text-emerald-600" />
              Servidor Node.js
            </CardTitle>
            <CardDescription>Tempo ativo e consumo de memória RAM do container.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Clock size={12} /> Uptime
              </p>
              <p className="text-lg font-black text-slate-900 mt-1">
                {data ? formatUptime(data.uptimeSeconds) : "—"}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[11px] font-semibold text-slate-500">RAM (RSS)</p>
              <p className="text-lg font-black text-slate-900 mt-1">
                {data ? `${data.memoryMb.rss} MB` : "—"}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[11px] font-semibold text-slate-500">Heap Usado</p>
              <p className="text-lg font-black text-slate-900 mt-1">
                {data ? `${data.memoryMb.heapUsed} MB` : "—"}
              </p>
            </div>
            <div
              className={`rounded-xl border p-3 ${
                data?.disk?.alert ? "bg-rose-50 border-rose-200" : "bg-slate-50 border-slate-200"
              }`}
            >
              <p className="text-[11px] font-semibold text-slate-500">Disco VPS</p>
              <p
                className={`text-lg font-black mt-1 ${
                  data?.disk?.alert ? "text-rose-700" : "text-slate-900"
                }`}
              >
                {data?.disk ? `${data.disk.usedPct}%` : "—"}
              </p>
              {data?.disk && (
                <p className="text-[10px] text-slate-500 mt-0.5">{data.disk.freeGb} GB livres</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2 text-slate-900">
              <Activity size={17} className="text-emerald-600" />
              Filas e Agendadores
            </CardTitle>
            <CardDescription>Estado dos envios agendados e relatórios de hoje.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[11px] font-semibold text-slate-500">Posts pendentes</p>
              <p className="text-lg font-black text-slate-900 mt-1">
                {data?.queues.scheduledPending ?? 0}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[11px] font-semibold text-slate-500">Posts falhados</p>
              <p
                className={`text-lg font-black mt-1 ${
                  (data?.queues.scheduledFailed ?? 0) > 0 ? "text-rose-600" : "text-slate-900"
                }`}
              >
                {data?.queues.scheduledFailed ?? 0}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[11px] font-semibold text-slate-500">Relatórios falh.</p>
              <p
                className={`text-lg font-black mt-1 ${
                  (data?.queues.reportsFailedToday ?? 0) > 0 ? "text-amber-600" : "text-slate-900"
                }`}
              >
                {data?.queues.reportsFailedToday ?? 0}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Retention Radar */}
      {data?.retention && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="border-amber-200 bg-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-slate-900">
                A expirar nos próximos 7 dias ({data.retention.expiringSoon.length})
              </CardTitle>
              <CardDescription>Contacta antes do vencimento para evitar churn.</CardDescription>
            </CardHeader>
            <CardContent>
              {data.retention.expiringSoon.length === 0 ? (
                <p className="text-sm text-slate-500 py-2">Nenhum plano pago a expirar nos próximos 7 dias.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.retention.expiringSoon.map((u) => (
                    <div key={u.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{u.name}</p>
                        <p className="text-slate-500 truncate">{u.email} · {u.plan}</p>
                      </div>
                      <span className="shrink-0 font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                        {u.daysLeft === 0 ? "Hoje" : `${u.daysLeft}d`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-rose-200 bg-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-slate-900">
                Expirados recentemente — 30 dias ({data.retention.recentlyExpired.length})
              </CardTitle>
              <CardDescription>Oportunidades rápidas de reativação.</CardDescription>
            </CardHeader>
            <CardContent>
              {data.retention.recentlyExpired.length === 0 ? (
                <p className="text-sm text-slate-500 py-2">Nenhuma conta paga expirou nos últimos 30 dias.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.retention.recentlyExpired.map((u) => (
                    <div key={u.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{u.name}</p>
                        <p className="text-slate-500 truncate">{u.email} · {u.plan}</p>
                      </div>
                      <span className="shrink-0 font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                        há {u.daysAgo}d
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Global Gemini API Key */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2 text-slate-900">
              <KeyRound size={17} className="text-emerald-600" />
              Chave Global de IA (Gemini)
            </CardTitle>
            <CardDescription>
              Guardada encriptada e aplicada imediatamente a todos os utilizadores sem chave própria (Agente, transcrição de áudios, RAG e Copiloto).
            </CardDescription>
          </div>
          <span
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
              aiKeyInfo.configured
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {aiKeyInfo.configured
              ? aiKeyInfo.source === "panel"
                ? `Ativa (Painel) · ${aiKeyInfo.masked}`
                : `Ativa (.env) · ${aiKeyInfo.masked}`
              : "Não configurada"}
          </span>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <Input
            type="password"
            value={aiKeyInput}
            onChange={(e) => setAiKeyInput(e.target.value)}
            placeholder={aiKeyInfo.configured ? "Colar nova chave para substituir (AIza...)" : "Cola aqui a tua chave Gemini (AIza...)"}
            className="flex-1 rounded-xl font-mono text-xs"
          />
          <Button
            type="button"
            disabled={savingAiKey || !aiKeyInput.trim()}
            onClick={() => void handleSaveAiKey()}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-5"
          >
            <Save size={14} className="mr-1.5" />
            {savingAiKey ? "A guardar…" : "Guardar chave"}
          </Button>
          {aiKeyInfo.source === "panel" && (
            <Button
              type="button"
              variant="outline"
              disabled={savingAiKey}
              onClick={() => void handleRemoveAiKey()}
              className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 font-bold text-xs"
            >
              <Trash2 size={14} className="mr-1" /> Remover
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Recent Errors */}
      <Card className="border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2 text-slate-900">
            <AlertTriangle size={17} className="text-amber-500" />
            Últimos erros registados
          </CardTitle>
          <CardDescription>Até 15 eventos recentes com nível de erro na tabela logs.</CardDescription>
        </CardHeader>
        <CardContent>
          {(data?.recentErrors ?? []).length === 0 ? (
            <div className="py-6 text-center text-sm text-emerald-700 font-semibold flex items-center justify-center gap-2">
              <CheckCircle2 size={18} /> Sem erros registados recentemente!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data!.recentErrors.map((err) => (
                <div key={err.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="inline-block font-bold uppercase text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 mr-2">
                      {err.category || "error"}
                    </span>
                    <span className="text-slate-800">{err.message}</span>
                  </div>
                  <span className="text-slate-400 shrink-0">{formatTimeMZ(err.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
