import { useState, useEffect } from "react";
import { Plus, Trash2, Package } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { apiFetch } from "../lib/api";
import { toast } from "sonner";

interface PackDraftItem {
  trigger: string;
  response: string;
  match_type: "exact" | "contains" | "starts_with";
}

const emptyDraft = (): PackDraftItem => ({
  trigger: "",
  response: "",
  match_type: "contains",
});

export default function AdminPacks() {
  const [packs, setPacks] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [drafts, setDrafts] = useState<Record<string, PackDraftItem>>({});
  const [importJson, setImportJson] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void fetchPacks();
  }, []);

  const fetchPacks = async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/packs/list");
      if (res.success) setPacks(res.data || []);
    } catch (error: any) {
      console.error("Failed to fetch packs:", error);
      toast.error(error.message || "Erro ao carregar packs");
    } finally {
      setLoading(false);
    }
  };

  const handleImportPack = async () => {
    try {
      const data = JSON.parse(importJson);
      if (!data.name || !data.items || !Array.isArray(data.items)) {
        return toast.error("JSON deve conter 'name' e 'items' (array).");
      }

      const res = await apiFetch("/api/admin/packs/import", {
        method: "POST",
        body: JSON.stringify(data),
      });

      if (res.success) {
        toast.success("Pack importado com sucesso!");
        setImportJson("");
        void fetchPacks();
      } else {
        toast.error(res.error || "Erro ao importar pack");
      }
    } catch {
      toast.error("JSON inválido");
    }
  };

  const handleCreatePack = async () => {
    if (!name.trim()) return toast.error("O nome é obrigatório.");

    try {
      const res = await apiFetch("/api/admin/packs", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), description: description.trim(), is_public: true }),
      });

      if (res.success) {
        toast.success("Pack criado!");
        setName("");
        setDescription("");
        void fetchPacks();
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao criar pack");
    }
  };

  const updateDraft = (packId: string, patch: Partial<PackDraftItem>) => {
    setDrafts((prev) => ({
      ...prev,
      [packId]: { ...(prev[packId] || emptyDraft()), ...patch },
    }));
  };

  const handleAddVisualItem = async (packId: string) => {
    const draft = drafts[packId] || emptyDraft();
    if (!draft.trigger.trim() || !draft.response.trim()) {
      return toast.error("Preenche o gatilho e a resposta.");
    }
    try {
      const res = await apiFetch(`/api/admin/packs/${packId}/items`, {
        method: "POST",
        body: JSON.stringify([
          {
            trigger: draft.trigger.trim(),
            response: draft.response.trim(),
            match_type: draft.match_type,
          },
        ]),
      });

      if (res.success) {
        toast.success("Resposta adicionada ao pack!");
        setDrafts((prev) => ({ ...prev, [packId]: emptyDraft() }));
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao adicionar resposta ao pack");
    }
  };

  const handleDeletePack = async (packId: string) => {
    try {
      const res = await apiFetch(`/api/admin/packs/${packId}`, {
        method: "DELETE",
      });

      if (res.success) {
        toast.success("Pack eliminado!");
        void fetchPacks();
      }
    } catch (error: any) {
      console.error("Erro ao eliminar pack:", error);
      toast.error(error.message || "Erro ao eliminar pack");
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      <div>
        <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
          <Package className="text-emerald-600" size={24} /> Gerir Model Packs
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Cria pacotes de respostas prontas por modo de negócio (Farmácia, Oficina, Imobiliária, Escola, etc.) para os clientes ativarem em 1 clique.
        </p>
      </div>

      {/* Create new pack */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
        <h2 className="text-base font-bold text-slate-900">Novo Pack</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input placeholder="Nome (ex: Pack Farmácia)" value={name} onChange={(e) => setName(e.target.value)} />
          <Input placeholder="Descrição curta" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <Button onClick={handleCreatePack} className="gap-2 bg-emerald-600 hover:bg-emerald-700 font-bold">
          <Plus size={16} /> Criar Pack
        </Button>
      </div>

      {/* Existing packs */}
      <div className="space-y-4">
        {loading ? (
          <p className="text-sm text-slate-500">A carregar packs…</p>
        ) : packs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Ainda não existem packs criados. Cria o primeiro acima!
          </div>
        ) : (
          packs.map((pack) => {
            const draft = drafts[pack.id] || emptyDraft();
            return (
              <div key={pack.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 truncate">{pack.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{pack.description || "Sem descrição."}</p>
                  </div>
                  <Button
                    variant="ghost"
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 h-9 px-2.5 shrink-0"
                    onClick={() => handleDeletePack(pack.id)}
                  >
                    <Trash2 size={15} />
                  </Button>
                </div>

                {/* Visual item creator */}
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 space-y-3">
                  <p className="text-xs font-bold text-slate-700">Adicionar resposta automática a este pack</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <Input
                      className="bg-white sm:col-span-2"
                      placeholder="Gatilho (ex: horario, receita, preco)"
                      value={draft.trigger}
                      onChange={(e) => updateDraft(pack.id, { trigger: e.target.value })}
                    />
                    <select
                      className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
                      value={draft.match_type}
                      onChange={(e) => updateDraft(pack.id, { match_type: e.target.value as PackDraftItem["match_type"] })}
                    >
                      <option value="contains">Contém</option>
                      <option value="exact">Exata</option>
                      <option value="starts_with">Começa com</option>
                    </select>
                  </div>
                  <textarea
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    rows={2}
                    placeholder="Texto da resposta que o cliente vai receber..."
                    value={draft.response}
                    onChange={(e) => updateDraft(pack.id, { response: e.target.value })}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 font-bold border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                    onClick={() => handleAddVisualItem(pack.id)}
                  >
                    <Plus size={14} /> Adicionar resposta
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Advanced JSON import hidden behind collapsible toggle */}
      <details className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <summary className="cursor-pointer select-none text-xs font-bold text-slate-600 hover:text-slate-900">
          Modo avançado — Importar pack por JSON
        </summary>
        <div className="mt-3 space-y-3">
          <pre className="bg-white p-3 rounded-lg text-[11px] font-mono overflow-x-auto text-slate-700 border border-slate-200">
{`{
  "name": "Pack Farmácia",
  "description": "Respostas prontas para farmácias",
  "items": [{ "trigger": "receita", "response": "Envia foto da receita que a equipa analisa.", "match_type": "contains" }]
}`}
          </pre>
          <textarea
            className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-mono bg-white text-slate-900 focus:ring-2 focus:ring-emerald-500/20 outline-none"
            rows={4}
            placeholder='{"name": "...", "description": "...", "items": [...]}'
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
          />
          <Button onClick={handleImportPack} variant="outline" className="w-full">
            Importar Pack Completo
          </Button>
        </div>
      </details>
    </div>
  );
}
