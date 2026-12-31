import { useEffect, useState } from "react";
import { PhoneOff, Save } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/Card";

export function CallAutoReplyCard() {
  const [enabled, setEnabled] = useState(true);
  const [rejectCall, setRejectCall] = useState(true);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void apiFetch("/api/whatsapp/call-auto-reply")
      .then((res) => {
        if (!res?.success || !res?.data) return;
        setEnabled(res.data.enabled !== false);
        setRejectCall(res.data.rejectCall !== false);
        setMessage(String(res.data.message || ""));
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch("/api/whatsapp/call-auto-reply", {
        method: "PUT",
        body: JSON.stringify({ enabled, rejectCall, message }),
      });
      if (!res?.success) throw new Error(res?.error || "Não foi possível guardar.");
      toast.success("Configuração de chamadas guardada!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao guardar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base text-slate-900 flex items-center gap-2">
              <PhoneOff size={17} className="text-emerald-600" />
              Chamadas no WhatsApp (Recusa &amp; Resposta Humana)
            </CardTitle>
            <CardDescription>
              Quando alguém liga para o teu número, o bot pode recusar a chamada e enviar logo a tua mensagem.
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
      <CardContent className="space-y-3">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={rejectCall}
            onChange={(e) => setRejectCall(e.target.checked)}
            className="h-4 w-4 rounded accent-emerald-600"
          />
          Recusar automaticamente chamadas de voz e vídeo
        </label>
        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-700 block">
            Mensagem enviada ao cliente
          </label>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Olá! Por aqui não conseguimos atender chamadas, mas respondo já por texto ou áudio. Em que te posso ajudar? 😊"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Pausa de 3 min por contacto para evitar repetir a mensagem se ligarem várias vezes seguidas.
          </span>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5"
          >
            <Save size={13} />
            {saving ? "A guardar…" : "Guardar"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
