import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Smartphone,
  Unplug,
  Webhook,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { usePlanAccess } from "../lib/usePlanAccess";
import PlanLockCard from "../components/PlanLockCard";

interface GoogleCalendarStatus {
  configured: boolean;
  connected: boolean;
  googleEmail: string | null;
  calendarId: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
}

const ERROR_MESSAGES: Record<string, string> = {
  cancelled: "Ligação ao Google Calendar cancelada.",
  invalid_state: "Não foi possível validar o pedido OAuth. Tenta novamente.",
  expired_state: "O pedido de ligação expirou. Tenta ligar novamente.",
  missing_params: "A resposta do Google chegou incompleta. Tenta novamente.",
  not_configured: "A integração Google Calendar ainda não está configurada no servidor.",
  callback_failed: "Não foi possível concluir a ligação com o Google Calendar.",
};

function formatLastSynced(iso: string | null): string {
  if (!iso) return "Ainda sem sincronizações";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "Ainda sem sincronizações";
  return new Intl.DateTimeFormat("pt-MZ", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Maputo",
  }).format(date);
}

const UPCOMING_CONNECTORS = [
  {
    id: "webhook-n8n",
    name: "Webhook / n8n",
    description:
      "Envia eventos de marcações, leads e pedidos em tempo real para o n8n, Make ou o teu próprio servidor.",
    icon: Webhook,
  },
  {
    id: "google-sheets",
    name: "Google Sheets",
    description:
      "Exporta automaticamente leads, marcações e encomendas para uma folha de cálculo partilhada com a equipa.",
    icon: FileSpreadsheet,
  },
  {
    id: "mpesa-emola",
    name: "M-Pesa / e-Mola (API automática)",
    description:
      "Reconciliação automática via API de pagamentos móveis. O fluxo manual por referência/SMS já funciona em Pedidos e Cobranças.",
    icon: Smartphone,
  },
];

function ConnectorsUnlocked() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch("/api/integrations/google-calendar/status", { timeout: 10000 });
      if (response?.success) {
        setStatus({
          configured: Boolean(response.configured),
          connected: Boolean(response.connected),
          googleEmail: response.googleEmail ?? null,
          calendarId: response.calendarId ?? null,
          lastSyncedAt: response.lastSyncedAt ?? null,
          lastError: response.lastError ?? null,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Não foi possível carregar o estado dos conectores.";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const connected = searchParams.get("connected");
    const errorCode = searchParams.get("error");
    if (!connected && !errorCode) return;

    if (connected === "google-calendar") {
      const message = "Google Calendar ligado com sucesso! As tuas marcações serão sincronizadas automaticamente.";
      setBanner({ type: "success", message });
      toast.success(message);
    } else if (errorCode) {
      const message = ERROR_MESSAGES[errorCode] || `Erro ao ligar o Google Calendar: ${errorCode}`;
      setBanner({ type: "error", message });
      toast.error(message);
    }

    const next = new URLSearchParams(searchParams);
    next.delete("connected");
    next.delete("error");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const response = await apiFetch("/api/integrations/google-calendar/connect", { timeout: 10000 });
      if (response?.success && typeof response.url === "string" && response.url.startsWith("https://")) {
        window.location.href = response.url;
        return;
      }
      toast.error("Não foi possível obter o link de autorização do Google.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Não foi possível iniciar a ligação com o Google.";
      toast.error(message);
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await apiFetch("/api/integrations/google-calendar", {
        method: "DELETE",
        timeout: 10000,
      });
      toast.success("Google Calendar desligado.");
      setBanner(null);
      await loadStatus();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Não foi possível desligar o Google Calendar.";
      toast.error(message);
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            Liga o AgentX às tuas ferramentas externas para sincronizar marcações, alertas e pagamentos.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadStatus()}
          disabled={loading}
          className="self-start sm:self-auto gap-2 rounded-xl"
        >
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          Atualizar estado
        </Button>
      </div>

      {banner && (
        <div
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.type === "success" ? (
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-400 hover:text-slate-700 transition-colors"
            aria-label="Fechar aviso"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Active connector: Google Calendar */}
      <section className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400">
          Disponível agora
        </h2>
        <div className="rounded-2xl border-2 border-slate-100 bg-white p-6 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="h-12 w-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                <Calendar size={24} className="text-emerald-600" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900">Google Calendar</h3>
                  {loading ? (
                    <Badge variant="default">A verificar…</Badge>
                  ) : status?.connected ? (
                    <Badge variant="success">Ligado</Badge>
                  ) : status?.configured ? (
                    <Badge variant="warning">Não ligado</Badge>
                  ) : (
                    <Badge variant="warning">Configuração pendente</Badge>
                  )}
                </div>
                <p className="text-sm text-slate-500 max-w-xl">
                  Sincroniza automaticamente novas marcações, alterações e cancelamentos (dashboard, link público e WhatsApp) com a tua agenda Google em <span className="font-medium text-slate-700">Africa/Maputo</span>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {loading ? (
                <Button disabled className="gap-2 rounded-xl">
                  <Loader2 size={16} className="animate-spin" />
                  A carregar
                </Button>
              ) : status?.connected ? (
                <Button
                  variant="outline"
                  onClick={() => void handleDisconnect()}
                  disabled={disconnecting}
                  className="gap-2 rounded-xl text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  {disconnecting ? <Loader2 size={16} className="animate-spin" /> : <Unplug size={16} />}
                  Desligar
                </Button>
              ) : (
                <Button
                  onClick={() => void handleConnect()}
                  disabled={connecting || !status?.configured}
                  className="gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {connecting ? <Loader2 size={16} className="animate-spin" /> : <ExternalLink size={16} />}
                  Ligar com Google
                </Button>
              )}
            </div>
          </div>

          {!loading && !status?.configured && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex items-start gap-2.5">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
              <div className="space-y-1">
                <p className="font-semibold">Configuração do servidor necessária</p>
                <p className="text-amber-800/90">
                  O administrador deve adicionar as variáveis de ambiente{" "}
                  <code className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-xs font-mono">
                    GOOGLE_CLIENT_ID
                  </code>
                  ,{" "}
                  <code className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-xs font-mono">
                    GOOGLE_CLIENT_SECRET
                  </code>{" "}
                  e{" "}
                  <code className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-xs font-mono">
                    GOOGLE_CALENDAR_REDIRECT_URI
                  </code>{" "}
                  no servidor para ativar a ligação OAuth.
                </p>
              </div>
            </div>
          )}

          {!loading && status?.connected && (
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-slate-100 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Conta Google</p>
                <p className="mt-1 font-medium text-slate-900 break-all">
                  {status.googleEmail || "Email não disponível"}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Calendário</p>
                <p className="mt-1 font-medium text-slate-900">{status.calendarId || "primary"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Última sincronização</p>
                <p className="mt-1 font-medium text-slate-900">{formatLastSynced(status.lastSyncedAt)}</p>
              </div>
            </div>
          )}

          {!loading && status?.lastError && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle size={14} className="shrink-0 text-amber-600" />
              <span>{status.lastError}</span>
            </div>
          )}
        </div>
      </section>

      {/* Upcoming connectors */}
      <section className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400">
          Em breve
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {UPCOMING_CONNECTORS.map((connector) => {
            const Icon = connector.icon;
            return (
              <div
                key={connector.id}
                className="rounded-2xl border-2 border-slate-100 bg-white/80 p-5 flex flex-col justify-between gap-4 opacity-90"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                      <Icon size={20} className="text-slate-500" />
                    </div>
                    <Badge variant="default">Em breve</Badge>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{connector.name}</h3>
                    <p className="mt-1 text-sm text-slate-500 leading-relaxed">
                      {connector.description}
                    </p>
                  </div>
                </div>
                <Button variant="outline" size="sm" disabled className="w-full rounded-xl">
                  Indisponível
                </Button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}


// [plan-lock:google_calendar]
export default function Connectors(props: any) {
  const { hasFeature, loading, planName } = usePlanAccess();
  if (loading) {
    return (
      <div className="flex min-h-[260px] items-center justify-center text-sm text-slate-500">
        A verificar o teu plano…
      </div>
    );
  }
  if (!hasFeature("google_calendar")) {
    return (
      <PlanLockCard
        featureName="Google Calendar"
        requiredPlanName="Essencial"
        currentPlanName={planName}
        description="Liga a tua agenda do Google para sincronizar marcações automaticamente pelo WhatsApp."
      />
    );
  }
  return <ConnectorsUnlocked {...props} />;
}
