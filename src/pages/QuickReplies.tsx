import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, MessageSquare, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AutomationHubNav } from "../components/AutomationHubNav";
import { Card, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { apiFetch } from "../lib/api";

interface QuickReply {
  id: string;
  trigger: string;
  response_text: string;
  response_type: string;
}

export default function QuickReplies() {
  const navigate = useNavigate();
  const [replies, setReplies] = useState<QuickReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [newTrigger, setNewTrigger] = useState("");
  const [newText, setNewText] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchReplies = async () => {
    try {
      const response = await apiFetch("/api/packs/my");
      if (response.success) {
        setReplies(Array.isArray(response.data) ? response.data : []);
      }
    } catch (err) {
      console.error("Error fetching quick replies:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchReplies();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTrigger.trim() || !newText.trim()) {
      toast.error("Indica o atalho e o texto da resposta.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/api/packs/my", {
        method: "POST",
        body: JSON.stringify({
          trigger: newTrigger.trim(),
          response_text: newText.trim(),
        }),
      });
      if (!res?.success || !res?.data) {
        throw new Error(res?.error || "Não foi possível guardar a resposta rápida.");
      }
      setReplies((prev) => [res.data, ...prev]);
      setNewTrigger("");
      setNewText("");
      setModalOpen(false);
      toast.success("Resposta rápida criada!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar resposta rápida.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const response = await apiFetch(`/api/packs/${id}`, {
        method: "DELETE",
      });
      if (response.success) {
        toast.success("Resposta rápida apagada!");
        setReplies((prev) => prev.filter((r) => r.id !== id));
      }
    } catch {
      toast.error("Erro ao apagar resposta rápida.");
    }
  };

  const filtered = replies.filter(
    (r) =>
      r.trigger.toLowerCase().includes(search.toLowerCase()) ||
      r.response_text.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 pb-28">
      <AutomationHubNav />
      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 text-sm text-emerald-950">
        Atalhos de texto prontos para a tua equipa responder mais rápido nas conversas do WhatsApp sem escrever tudo de novo.
      </div>

      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <Input
            placeholder="Pesquisar respostas rápidas..."
            className="pl-10 rounded-xl"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="gap-2 rounded-xl"
            onClick={() => navigate("/models")}
          >
            <BookOpen size={16} className="text-emerald-600" />
            Biblioteca de Modelos
          </Button>
          <Button
            className="gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            onClick={() => setModalOpen(true)}
          >
            <Plus size={16} />
            Nova resposta rápida
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((reply) => (
          <Card key={reply.id} className="hover:border-emerald-200 transition-colors group">
            <CardContent className="p-5">
              <div className="flex justify-between items-start mb-3">
                <div className="h-9 w-9 bg-emerald-50 rounded-xl flex items-center justify-center text-emerald-600">
                  <MessageSquare size={18} />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-slate-400 hover:text-red-500 hover:bg-red-50"
                  title="Apagar resposta rápida"
                  onClick={() => handleDelete(reply.id)}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
              <div className="space-y-2">
                <div className="inline-flex px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                  Atalho: {reply.trigger}
                </div>
                <p className="text-sm text-slate-700 line-clamp-4 whitespace-pre-line">
                  {reply.response_text}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {filtered.length === 0 && !loading && (
        <div className="text-center py-16 px-4 bg-white rounded-2xl border border-dashed border-slate-200 space-y-3">
          <MessageSquare size={42} className="mx-auto text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">Ainda não tens respostas rápidas.</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Cria o teu primeiro atalho manualmente (ex.: <strong>horario</strong>, <strong>mpesa</strong>, <strong>morada</strong>) ou importa um conjunto pronto da Biblioteca de Modelos.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Button onClick={() => setModalOpen(true)} className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5">
              <Plus size={15} /> Nova resposta rápida
            </Button>
            <Button variant="outline" className="rounded-xl gap-1.5" onClick={() => navigate("/models")}>
              <BookOpen size={15} /> Ver modelos prontos
            </Button>
          </div>
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !saving && setModalOpen(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Nova resposta rápida</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Fechar"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Atalho (ex.: mpesa, horario)</label>
                <Input
                  autoFocus
                  required
                  value={newTrigger}
                  onChange={(e) => setNewTrigger(e.target.value)}
                  placeholder="Ex.: horario"
                  className="rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Texto da resposta</label>
                <textarea
                  required
                  rows={4}
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="Escreve a mensagem que queres reutilizar no chat..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} className="rounded-xl">
                Cancelar
              </Button>
              <Button type="submit" disabled={saving} className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                {saving ? "A guardar…" : "Guardar"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
