import { useEffect, useState } from "react";
import { Award, Play, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/Card";

export default function RecoveryVipCard() {
  const [enabled, setEnabled] = useState(false);
  const [delayHours, setDelayHours] = useState(2);
  const [vipThreshold, setVipThreshold] = useState(3);
  const [template, setTemplate] = useState("");
  const [migrationPending, setMigrationPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    void apiFetch("/api/recovery/settings")
      .then((res) => {
        if (!res?.success || !res?.data) return;
        setEnabled(Boolean(res.data.enabled));
        setDelayHours(Number(res.data.delay_hours ?? 2));
        setVipThreshold(Number(res.data.vip_threshold ?? 3));
        setTemplate(String(res.data.message_template || ""));
        setMigrationPending(Boolean(res.migrationPending));
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch("/api/recovery/settings", {
        method: "PUT",
        body: JSON.stringify({
          enabled,
          delay_hours: Number(delayHours),
          vip_threshold: Number(vipThreshold),
          message_template: template,
        }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao guardar definições.");
      setMigrationPending(false);
      toast.success("Regras de recuperação e etiqueta VIP guardadas!");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível guardar.");
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    try {
      const res = await apiFetch("/api/recovery/run-now", { method: "POST" });
      if (!res?.success || !res?.data) throw new Error(res?.error || "Erro ao executar.");
      const d = res.data;
      toast.success(
        `Verificados: ${d.checked} · Enviados: ${d.sent} · Bloqueados (opt-out): ${d.skippedOptOut} · Retidos (anti-ban): ${d.skippedPacing}`
      );
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível executar agora.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base text-slate-900 flex items-center gap-2">
              <RefreshCw size={17} className="text-emerald-600" />
              Recuperação de Pedidos &amp; Tag VIP
            </CardTitle>
            <CardDescription>
              Follow-up automático único para pedidos em aberto (respeita opt-out e pacing anti-ban) e etiqueta VIP automática.
            </CardDescription>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-emerald-600"
            />
            {enabled ? "Ativo" : "Desativado"}
          </label>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {migrationPending && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            Aplica a migração <code className="font-mono font-bold">66_vip_and_abandoned_recovery.sql</code> no Supabase para ativar o envio automático e o controlo de duplicação.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 block">
              Enviar follow-up após (horas em aberto)
            </label>
            <Input
              type="number"
              min={1}
              max={72}
              value={delayHours}
              onChange={(e) => setDelayHours(Number(e.target.value))}
              className="rounded-xl"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
              <Award size={13} className="text-amber-500" />
              Compras pagas para tag VIP automática
            </label>
            <Input
              type="number"
              min={2}
              max={50}
              value={vipThreshold}
              onChange={(e) => setVipThreshold(Number(e.target.value))}
              className="rounded-xl"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-600 block">
            Mensagem de recuperação (variáveis: <code>{"{{nome}}"}</code>, <code>{"{{pedido}}"}</code>, <code>{"{{valor}}"}</code>)
          </label>
          <textarea
            rows={3}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500 flex items-center gap-1">
            <ShieldCheck size={13} className="text-emerald-600" />
            1 único envio por pedido · Ignora contactos bloqueados (opt-out)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={running}
              onClick={() => void handleRunNow()}
              className="rounded-xl text-xs font-bold"
            >
              <Play size={13} className="mr-1" />
              {running ? "A verificar..." : "Executar agora"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Save size={13} className="mr-1" />
              {saving ? "A guardar..." : "Guardar"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
