import { useSearchParams, useNavigate } from "react-router-dom";
import { CalendarClock, Copy, MessageSquare, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui/Button";

export default function ShareTarget() {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const title = params.get("title") || "";
  const text = params.get("text") || "";
  const url = params.get("url") || "";
  const combined = [title, text, url].filter(Boolean).join("\n").trim();

  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(combined);
      toast.success("Conteúdo copiado!");
    } catch {
      toast.error("Não foi possível copiar automaticamente.");
    }
  };

  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-5 my-6">
      <div className="flex items-center gap-3">
        <div className="h-11 w-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
          <Share2 size={20} />
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900">Partilhado com o AgentX</h2>
          <p className="text-xs text-slate-500">Escolhe onde queres usar este conteúdo.</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 whitespace-pre-wrap break-words min-h-[80px]">
        {combined || "Nenhum texto ou link recebido."}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Button
          type="button"
          className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
          onClick={() => navigate("/schedule", { state: { prefillText: combined } })}
        >
          <CalendarClock size={16} />
          Agendar Status / Post
        </Button>
        <Button
          type="button"
          variant="outline"
          className="gap-2"
          onClick={() => navigate("/messages", { state: { prefillText: combined } })}
        >
          <MessageSquare size={16} />
          Ir para Mensagens
        </Button>
      </div>

      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => void copyContent()}>
          <Copy size={14} />
          Copiar texto
        </Button>
      </div>
    </div>
  );
}
