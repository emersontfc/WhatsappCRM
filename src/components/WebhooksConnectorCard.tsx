import { useEffect, useState } from "react";
import { Copy, Plus, Send, Trash2, Webhook, CheckCircle2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Badge } from "./ui/Badge";

interface WebhookItem {
  id: string;
  url: string;
  secret: string;
  events: string[];
  is_active: boolean;
  last_status: number | null;
  last_error: string | null;
  last_triggered_at: string | null;
}

const EVENT_OPTIONS = [
  { id: "order.created", label: "Pedido criado" },
  { id: "order.paid", label: "Pedido pago" },
  { id: "lead.created", label: "Novo lead" },
  { id: "appointment.booked", label: "Marcação criada" },
];

export function WebhooksConnectorCard() {
  const [hooks, setHooks] = useState<WebhookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailableMsg, setUnavailableMsg] = useState("");
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(EVENT_OPTIONS.map((e) => e.id));
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  const loadHooks = async () => {
    setLoading(true);
    setUnavailableMsg("");
    try {
      const res = await apiFetch("/api/webhooks");
      if (res?.success) setHooks(res.data || []);
    } catch (err: any) {
      setUnavailableMsg(err?.message || "Não foi possível carregar os webhooks.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHooks();
  }, []);

  const toggleEvent = (id: string) => {
    setSelectedEvents((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreate = async () => {
    if (!url.trim()) return toast.error("Indica a URL do webhook (https://...).");
    if (!selectedEvents.length) return toast.error("Escolhe pelo menos um evento.");
    setSaving(true);
    try {
      const res = await apiFetch("/api/webhooks", {
        method: "POST",
        body: JSON.stringify({ url: url.trim(), events: selectedEvents }),
      });
      if (res?.success) {
        toast.success("Webhook guardado!");
        setUrl("");
        void loadHooks();
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível guardar o webhook.");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (hook: WebhookItem) => {
    setTestingId(hook.id);
    try {
      const res = await apiFetch(`/api/webhooks/${hook.id}/test`, { method: "POST" });
      if (res?.data?.ok) {
        toast.success(`Teste enviado com sucesso (HTTP ${res.data.status})!`);
      } else {
        toast.error(`Falha no teste: ${res?.data?.error || "sem resposta 2xx"}`);
      }
      void loadHooks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao testar webhook.");
    } finally {
      setTestingId(null);
    }
  };

  const handleToggleActive = async (hook: WebhookItem) => {
    try {
      await apiFetch(`/api/webhooks/${hook.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: !hook.is_active }),
      });
      void loadHooks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar webhook.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/webhooks/${id}`, { method: "DELETE" });
      toast.success("Webhook removido.");
      void loadHooks();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover webhook.");
    }
  };

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      toast.success("Segredo HMAC copiado!");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  };

  return (
    <section className="rounded-2xl border-2 border-slate-100 bg-white p-5 sm:p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Webhook size={21} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-bold text-slate-900">Webhooks (n8n / Make / Zapier / ERP)</h3>
              <Badge variant="success">Ativo</Badge>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              Envia eventos em tempo real assinados com <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">X-AgentX-Signature</code> (HMAC-SHA256).
            </p>
          </div>
        </div>
      </div>

      {unavailableMsg ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{unavailableMsg}</span>
        </div>
      ) : (
        <>
          {/* Create form */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Input
                className="bg-white flex-1"
                placeholder="https://teu-n8n.com/webhook/agentx"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <Button onClick={handleCreate} disabled={saving} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 font-bold shrink-0">
                <Plus size={15} /> {saving ? "A guardar..." : "Adicionar"}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {EVENT_OPTIONS.map((ev) => {
                const checked = selectedEvents.includes(ev.id);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => toggleEvent(ev.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      checked
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-white text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {ev.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Existing webhooks */}
          {loading ? (
            <p className="text-xs text-slate-500">A carregar webhooks…</p>
          ) : hooks.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhum webhook configurado ainda. Cola uma URL acima para começar.</p>
          ) : (
            <div className="space-y-3">
              {hooks.map((hook) => (
                <div key={hook.id} className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{hook.url}</p>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                        <span className={hook.is_active ? "text-emerald-700 font-semibold" : "text-slate-400 font-semibold"}>
                          {hook.is_active ? "Ativo" : "Pausado"}
                        </span>
                        <span>·</span>
                        <span>{hook.events.join(", ")}</span>
                        {hook.last_status != null && (
                          <span className={`inline-flex items-center gap-1 font-semibold ${hook.last_status >= 200 && hook.last_status < 300 ? "text-emerald-700" : "text-red-600"}`}>
                            {hook.last_status >= 200 && hook.last_status < 300 ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                            HTTP {hook.last_status}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => void copySecret(hook.secret)}>
                        <Copy size={12} /> Segredo
                      </Button>
                      <Button size="sm" variant="outline" className="h-8 text-xs gap-1" disabled={testingId === hook.id} onClick={() => void handleTest(hook)}>
                        <Send size={12} /> {testingId === hook.id ? "A testar..." : "Testar"}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => void handleToggleActive(hook)}>
                        {hook.is_active ? "Pausar" : "Ativar"}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 px-2 text-red-600 hover:bg-red-50" onClick={() => void handleDelete(hook.id)}>
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
