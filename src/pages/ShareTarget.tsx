import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { CalendarClock, Copy, MessageSquare, Share2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui/Button";
import { apiFetch } from "../lib/api";
import { clearSharedMedia, readSharedMedia, type SharedMediaItem } from "../lib/shareTargetCache";

export default function ShareTarget() {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const title = params.get("title") || "";
  const text = params.get("text") || "";
  const url = params.get("url") || "";
  const hasMediaParam = params.get("hasMedia") === "1";
  const combined = [title, text, url].filter(Boolean).join("\n").trim();

  const [media, setMedia] = useState<SharedMediaItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!hasMediaParam) return;
    let active = true;
    let objectUrl: string | null = null;
    void readSharedMedia().then((item) => {
      if (!active || !item) return;
      setMedia(item);
      objectUrl = URL.createObjectURL(item.blob);
      setPreviewUrl(objectUrl);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasMediaParam]);

  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(combined);
      toast.success("Conteúdo copiado!");
    } catch {
      toast.error("Não foi possível copiar automaticamente.");
    }
  };

  const handleGoToSchedule = async () => {
    if (!media) {
      navigate("/schedule", { state: { prefillText: combined } });
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      const file = new File([media.blob], media.name, { type: media.type });
      formData.append("file", file);
      const uploaded = await apiFetch("/api/media/upload", { method: "POST", body: formData, timeout: 60_000 });
      await clearSharedMedia();
      const mediaType = media.type.startsWith("video/") ? "video" : "image";
      navigate("/schedule", {
        state: {
          prefillText: combined,
          prefillMediaUrl: uploaded?.url || "",
          prefillMediaType: mediaType,
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao carregar o ficheiro partilhado.");
    } finally {
      setUploading(false);
    }
  };

  const handleGoToMessages = async () => {
    if (media) await clearSharedMedia();
    navigate("/messages", { state: { prefillText: combined } });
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

      {previewUrl && media && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950/95 flex items-center justify-center max-h-64">
          {media.type.startsWith("video/") ? (
            <video src={previewUrl} controls className="max-h-64 w-full object-contain" />
          ) : (
            <img src={previewUrl} alt={media.name} className="max-h-64 w-full object-contain" />
          )}
        </div>
      )}

      {(combined || !media) && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 whitespace-pre-wrap break-words min-h-[72px]">
          {combined || "Nenhum texto ou link recebido."}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Button
          type="button"
          disabled={uploading}
          className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
          onClick={() => void handleGoToSchedule()}
        >
          {uploading ? <Upload size={16} className="animate-bounce" /> : <CalendarClock size={16} />}
          {uploading ? "A carregar…" : "Agendar Status / Post"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={uploading}
          className="gap-2"
          onClick={() => void handleGoToMessages()}
        >
          <MessageSquare size={16} />
          Ir para Mensagens
        </Button>
      </div>

      {combined && (
        <div className="flex justify-end">
          <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => void copyContent()}>
            <Copy size={14} />
            Copiar texto
          </Button>
        </div>
      )}
    </div>
  );
}
