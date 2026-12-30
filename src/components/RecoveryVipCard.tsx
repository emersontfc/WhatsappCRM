import { useEffect, useState } from "react";
import { Award, ChevronDown, ChevronUp, Play, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { getStoredNiche } from "../lib/niches";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Card, CardContent } from "./ui/Card";

export default function RecoveryVipCard() {
  const [expanded, setExpanded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [delayHours, setDelayHours] = useState(2);
  const [vipThreshold, setVipThreshold] = useState(3);
  const [template, setTemplate] = useState("");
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
      if (!res?.success) throw new Error(res?.error || "Não foi possível guardar.");
      toast.success("Configurações guardadas com sucesso!");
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
      if (!res?.success || !res?.data) throw new Error(res?.error || "Erro ao verificar pedidos.");
      const d = res.data;
      toast.success(`Pedidos verificados: ${d.checked} · Lembretes enviados: ${d.sent}`);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível verificar agora.");
    } finally {
      setRunning(false);
    }
  };

  const insertToken = (token: string) => {
    setTemplate((prev) => (prev ? `${prev} ${token}` : token));
  };

  const activeNiche = getStoredNiche();
  const cardCopy =
    activeNiche === "real_estate"
      ? {
          title: "Lembretes de Reservas & Clientes Frequentes",
          sub: "Avisa interessados com sinal pendente e destaca clientes recorrentes.",
          vipLabel: "Marcar como Cliente VIP após (reservas)",
        }
      : activeNiche === "education"
        ? {
            title: "Lembretes de Matrículas & Alunos Frequentes",
            sub: "Avisa alunos com inscrição pendente e destaca alunos recorrentes.",
            vipLabel: "Marcar como VIP após (matrículas)",
          }
        : activeNiche === "clinic"
          ? {
              title: "Lembretes de Pagamento & Pacientes Frequentes",
              sub: "Avisa pacientes com pagamento pendente e destaca quem regressa com frequência.",
              vipLabel: "Marcar como VIP após (consultas pagas)",
            }
          : activeNiche === "auto"
            ? {
                title: "Lembretes de Orçamentos & Clientes VIP",
                sub: "Avisa clientes com orçamento pendente e marca clientes recorrentes.",
                vipLabel: "Marcar como Cliente VIP após (serviços)",
              }
            : {
                title: "Lembretes de Pedidos & Clientes VIP",
                sub: "Avisa clientes com pagamento pendente e marca automaticamente quem compra várias vezes como VIP.",
                vipLabel: "Marcar como Cliente VIP após (compras)",
              };

  return (
    <Card className="border-slate-200 bg-white">
      <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <RefreshCw size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">{cardCopy.title}</h3>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
                }`}
              >
                {enabled ? "Ativo" : "Desativado"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {cardCopy.sub}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-emerald-600"
            />
            Ativar
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-xl text-xs font-semibold gap-1"
          >
            {expanded ? "Fechar" : "Configurar"}
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </Button>
        </div>
      </div>

      {expanded && (
        <CardContent className="pt-0 pb-4 px-4 space-y-4 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 block">
                Lembrar cliente depois de (horas)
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
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Award size={13} className="text-amber-500" />
                {cardCopy.vipLabel}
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

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">Mensagem de lembrete</label>
              <div className="flex items-center gap-1">
                {[
                  { label: "+ Nome", token: "{{nome}}" },
                  { label: "+ Pedido", token: "{{pedido}}" },
                  { label: "+ Valor", token: "{{valor}}" },
                ].map((chip) => (
                  <button
                    key={chip.token}
                    type="button"
                    onClick={() => insertToken(chip.token)}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-[11px] font-semibold text-slate-600"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              rows={3}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              placeholder="Olá {{nome}}! O teu pedido {{pedido}} ({{valor}}) ainda aguarda confirmação. Precisas de ajuda?"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <ShieldCheck size={13} className="text-emerald-600" />
              Envia apenas 1 lembrete por pedido e respeita quem pediu para parar.
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={running}
                onClick={() => void handleRunNow()}
                className="rounded-xl text-xs font-semibold"
              >
                <Play size={13} className="mr-1" />
                {running ? "A verificar…" : "Testar agora"}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={() => void handleSave()}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <Save size={13} className="mr-1" />
                {saving ? "A guardar…" : "Guardar"}
              </Button>
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
