import { useState, useEffect } from "react";
import { Plus, Trash2, Package, ChevronDown, ChevronUp, Save } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { apiFetch } from "../lib/api";
import { toast } from "sonner";

interface PackItemRow {
  id: string;
  pack_id: string;
  trigger: string;
  response_text: string;
  match_type: "exact" | "contains" | "starts_with";
}

interface PackRow {
  id: string;
  name: string;
  description: string;
  niche?: string | null;
}

interface PackDraftItem {
  trigger: string;
  response: string;
  match_type: "exact" | "contains" | "starts_with";
}

const NICHE_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Sem modo (geral)" },
  { value: "retail", label: "Comércio & Vendas" },
  { value: "restaurant", label: "Restaurante" },
  { value: "pharmacy", label: "Farmácia & Saúde" },
  { value: "clinic", label: "Clínica & Saúde" },
  { value: "services", label: "Barbearia, Salão & Estética" },
  { value: "real_estate", label: "Imobiliária" },
  { value: "education", label: "Escola & Cursos" },
  { value: "auto", label: "Oficina & Auto" },
  { value: "general", label: "Geral / Flexível" },
];

const NICHE_LABEL = (niche?: string | null) =>
  NICHE_OPTIONS.find((o) => o.value === (niche || ""))?.label || niche || "Sem modo";

const emptyDraft = (): PackDraftItem => ({
  trigger: "",
  response: "",
  match_type: "contains",
});

export default function AdminPacks() {
  const [packs, setPacks] = useState<PackRow[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [newNiche, setNewNiche] = useState("");
  const [importNiche, setImportNiche] = useState("");
  const [filterNiche, setFilterNiche] = useState("all");
  const [drafts, setDrafts] = useState<Record<string, PackDraftItem>>({});
  const [importJson, setImportJson] = useState("");
  const [loading, setLoading] = useState(true);

  const [expandedPackId, setExpandedPackId] = useState<string | null>(null);
  const [itemsByPack, setItemsByPack] = useState<Record<string, PackItemRow[]>>({});
  const [loadingItemsId, setLoadingItemsId] = useState<string | null>(null);
  const [savingItemId, setSavingItemId] = useState<string | null>(null);

  useEffect(() => {
    void fetchPacks();
  }, []);

  const fetchPacks = async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/packs/list");
      if (res.success) setPacks(res.data || []);
    } catch (error: any) {
      toast.error(error.message || "Erro ao carregar packs");
    } finally {
      setLoading(false);
    }
  };

  const fetchPackItems = async (packId: string) => {
    setLoadingItemsId(packId);
    try {
      const res = await apiFetch(`/api/admin/packs/${packId}/items`);
      if (res.success) {
        setItemsByPack((prev) => ({ ...prev, [packId]: res.data || [] }));
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao carregar regras do pack");
    } finally {
      setLoadingItemsId(null);
    }
  };

  const toggleExpand = (packId: string) => {
    if (expandedPackId === packId) {
      setExpandedPackId(null);
      return;
    }
    setExpandedPackId(packId);
    void fetchPackItems(packId);
  };

  const handleImportPack = async () => {
    try {
      const data = JSON.parse(importJson);
      if (!data.name || !data.items || !Array.isArray(data.items)) {
        return toast.error("JSON deve conter 'name' e 'items' (array).");
      }
      const res = await apiFetch("/api/admin/packs/import", {
        method: "POST",
        body: JSON.stringify({ ...data, niche: data.niche ?? (importNiche || null) }),
      });
      if (res.success) {
        toast.success("Pack importado com sucesso!");
        setImportJson("");
        setImportNiche("");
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
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          niche: newNiche || null,
          is_public: true,
        }),
      });
      if (res.success) {
        toast.success("Pack criado!");
        setName("");
        setDescription("");
        setNewNiche("");
        void fetchPacks();
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao criar pack");
    }
  };

  const handleUpdatePackNiche = async (packId: string, nextNiche: string) => {
    try {
      const res = await apiFetch(`/api/admin/packs/${packId}`, {
        method: "PATCH",
        body: JSON.stringify({ niche: nextNiche || null }),
      });
      if (res.success) {
        setPacks((prev) => prev.map((p) => (p.id === packId ? { ...p, niche: nextNiche || null } : p)));
        toast.success("Modo do pack atualizado!");
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao atualizar modo do pack");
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
          { trigger: draft.trigger.trim(), response: draft.response.trim(), match_type: draft.match_type },
        ]),
      });
      if (res.success) {
        toast.success("Resposta adicionada ao pack!");
        setDrafts((prev) => ({ ...prev, [packId]: emptyDraft() }));
        if (expandedPackId === packId) void fetchPackItems(packId);
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao adicionar resposta ao pack");
    }
  };

  const updateLocalItem = (packId: string, itemId: string, patch: Partial<PackItemRow>) => {
    setItemsByPack((prev) => ({
      ...prev,
      [packId]: (prev[packId] || []).map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    }));
  };

  const handleSaveItem = async (packId: string, item: PackItemRow) => {
    if (!item.trigger.trim() || !item.response_text.trim()) {
      return toast.error("Gatilho e resposta não podem ficar vazios.");
    }
    setSavingItemId(item.id);
    try {
      const res = await apiFetch(`/api/admin/packs/${packId}/items/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({
          trigger: item.trigger.trim(),
          match_type: item.match_type,
          response_text: item.response_text,
        }),
      });
      if (res.success) toast.success("Regra atualizada!");
    } catch (error: any) {
      toast.error(error.message || "Erro ao guardar regra");
    } finally {
      setSavingItemId(null);
    }
  };

  const handleDeleteItem = async (packId: string, itemId: string) => {
    try {
      const res = await apiFetch(`/api/admin/packs/${packId}/items/${itemId}`, { method: "DELETE" });
      if (res.success) {
        setItemsByPack((prev) => ({
          ...prev,
          [packId]: (prev[packId] || []).filter((it) => it.id !== itemId),
        }));
        toast.success("Regra removida!");
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao remover regra");
    }
  };

  const handleDeletePack = async (packId: string) => {
    try {
      const res = await apiFetch(`/api/admin/packs/${packId}`, { method: "DELETE" });
      if (res.success) {
        toast.success("Pack eliminado!");
        void fetchPacks();
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao eliminar pack");
    }
  };

  const visiblePacks = packs.filter((p) => {
    if (filterNiche === "all") return true;
    if (filterNiche === "none") return !p.niche;
    return String(p.niche || "").toLowerCase() === filterNiche;
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-20">
      <div>
        <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
          <Package className="text-emerald-600" size={24} /> Gerir Model Packs
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Organiza os packs por modo de negócio e edita as regras individuais sem precisar de recriar nada.
        </p>
      </div>

      {/* Create new pack */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
        <h2 className="text-base font-bold text-slate-900">Novo Pack</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input placeholder="Nome (ex: Pack Farmácia)" value={name} onChange={(e) => setName(e.target.value)} />
          <Input placeholder="Descrição curta" value={description} onChange={(e) => setDescription(e.target.value)} />
          <select
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
            value={newNiche}
            onChange={(e) => setNewNiche(e.target.value)}
          >
            {NICHE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        <Button onClick={handleCreatePack} className="gap-2 bg-emerald-600 hover:bg-emerald-700 font-bold">
          <Plus size={16} /> Criar Pack
        </Button>
      </div>

      {/* Filter by niche */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilterNiche("all")}
          className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${filterNiche === "all" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
        >
          Todos ({packs.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterNiche("none")}
          className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${filterNiche === "none" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
        >
          Sem modo ({packs.filter((p) => !p.niche).length})
        </button>
        {NICHE_OPTIONS.filter((o) => o.value).map((opt) => {
          const count = packs.filter((p) => String(p.niche || "").toLowerCase() === opt.value).length;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFilterNiche(opt.value)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${filterNiche === opt.value ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
            >
              {opt.label}{count > 0 ? ` (${count})` : ""}
            </button>
          );
        })}
      </div>

      {/* Existing packs */}
      <div className="space-y-4">
        {loading ? (
          <p className="text-sm text-slate-500">A carregar packs…</p>
        ) : visiblePacks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            Nenhum pack encontrado para este filtro.
          </div>
        ) : (
          visiblePacks.map((pack) => {
            const draft = drafts[pack.id] || emptyDraft();
            const isExpanded = expandedPackId === pack.id;
            const packItems = itemsByPack[pack.id] || [];
            return (
              <div key={pack.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900">{pack.name}</h3>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${pack.niche ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500"}`}>
                        {NICHE_LABEL(pack.niche)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{pack.description || "Sem descrição."}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Modo do pack ${pack.name}`}
                      className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"
                      value={pack.niche || ""}
                      onChange={(e) => void handleUpdatePackNiche(pack.id, e.target.value)}
                    >
                      {NICHE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1.5 text-xs font-bold"
                      onClick={() => toggleExpand(pack.id)}
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      Ver / editar regras
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-red-600 hover:text-red-700 hover:bg-red-50 h-9 px-2.5"
                      onClick={() => handleDeletePack(pack.id)}
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                </div>

                {/* Expanded existing rules editor */}
                {isExpanded && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                    <p className="text-xs font-bold text-slate-800">
                      Regras guardadas ({loadingItemsId === pack.id ? "…" : packItems.length})
                    </p>
                    {loadingItemsId === pack.id ? (
                      <p className="text-xs text-slate-500">A carregar regras…</p>
                    ) : packItems.length === 0 ? (
                      <p className="text-xs text-slate-500">Este pack ainda não tem regras. Adiciona uma abaixo.</p>
                    ) : (
                      <div className="space-y-3">
                        {packItems.map((item) => (
                          <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <Input
                                className="sm:col-span-2 h-9 text-xs"
                                value={item.trigger}
                                onChange={(e) => updateLocalItem(pack.id, item.id, { trigger: e.target.value })}
                                placeholder="Gatilho"
                              />
                              <select
                                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700"
                                value={item.match_type || "exact"}
                                onChange={(e) => updateLocalItem(pack.id, item.id, { match_type: e.target.value as PackItemRow["match_type"] })}
                              >
                                <option value="contains">Contém</option>
                                <option value="exact">Exata</option>
                                <option value="starts_with">Começa com</option>
                              </select>
                            </div>
                            <textarea
                              className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                              rows={2}
                              value={item.response_text || ""}
                              onChange={(e) => updateLocalItem(pack.id, item.id, { response_text: e.target.value })}
                            />
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 text-xs text-red-600 hover:bg-red-50 gap-1"
                                onClick={() => void handleDeleteItem(pack.id, item.id)}
                              >
                                <Trash2 size={13} /> Remover
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs font-bold border-emerald-200 text-emerald-800 hover:bg-emerald-50 gap-1"
                                disabled={savingItemId === item.id}
                                onClick={() => void handleSaveItem(pack.id, item)}
                              >
                                <Save size={13} /> {savingItemId === item.id ? "A guardar..." : "Guardar regra"}
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Visual add new rule */}
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 space-y-3">
                  <p className="text-xs font-bold text-slate-700">Adicionar nova resposta a este pack</p>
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
          <select
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
            value={importNiche}
            onChange={(e) => setImportNiche(e.target.value)}
          >
            {NICHE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <textarea
            className="w-full p-2.5 border border-slate-200 rounded-xl text-xs font-mono bg-white text-slate-900 focus:ring-2 focus:ring-emerald-500/20 outline-none"
            rows={4}
            placeholder='{"name": "...", "description": "...", "niche": "pharmacy", "items": [...]}'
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
