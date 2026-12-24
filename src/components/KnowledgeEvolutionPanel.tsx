import { useEffect, useState } from "react";
import {
  BookOpen,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Check,
  X,
  AlertTriangle,
  Sparkles,
  ShieldAlert,
  Play,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "./ui/Card";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";

interface KnowledgeSource {
  id: string;
  title: string;
  kind: "faq" | "document" | "policy" | "catalog";
  content: string;
  is_active: boolean;
  updated_at: string;
  active_version?: {
    version_number: number;
    chunk_count: number;
    embedding_model: string;
  } | null;
}

interface EvolutionData {
  metrics: {
    totalSearches: number;
    emptySearches: number;
    nearMissAi: number;
    pendingProposals: number;
    recentHandoffs: number;
  };
  handoffs: Array<{
    id: string;
    gate: string;
    reason: string;
    message_excerpt: string | null;
    confidence: number | null;
    created_at: string;
  }>;
  proposals: Array<{
    id: string;
    bullet: string;
    status: "pending" | "approved" | "rejected";
    created_at: string;
    reviewed_at: string | null;
  }>;
}

interface SearchResult {
  id: string;
  sourceId: string;
  content: string;
  score: number;
}

const GATE_LABELS: Record<string, string> = {
  G1: "G1 · Pedido humano",
  G2: "G2 · Sentimento negativo",
  G3: "G3 · Baixa confiança",
  G4: "G4 · Legal / INAE",
};

function formatDateMZ(iso: string) {
  try {
    return new Intl.DateTimeFormat("pt-MZ", {
      timeZone: "Africa/Maputo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function KnowledgeEvolutionPanel() {
  const [sources, setSources] = useState<KnowledgeSource[]>([]);
  const [evolution, setEvolution] = useState<EvolutionData | null>(null);
  const [loading, setLoading] = useState(true);

  const [newTitle, setNewTitle] = useState("");
  const [newKind, setNewKind] = useState<"faq" | "document" | "policy" | "catalog">("faq");
  const [newContent, setNewContent] = useState("");
  const [saving, setSaving] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searchTopScore, setSearchTopScore] = useState<number | null>(null);

  const [runningFlywheel, setRunningFlywheel] = useState(false);
  const [reindexingId, setReindexingId] = useState<string | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [srcRes, evoRes] = await Promise.all([
        apiFetch("/api/knowledge/sources"),
        apiFetch("/api/ai/evolution"),
      ]);
      const srcJson = await srcRes.json();
      const evoJson = await evoRes.json();
      if (srcJson?.success) setSources(srcJson.data ?? []);
      if (evoJson?.success) setEvolution(evoJson.data ?? null);
    } catch {
      toast.error("Não foi possível carregar a Base de Conhecimento.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleCreateSource() {
    if (!newTitle.trim() || !newContent.trim()) {
      toast.error("Preenche o título e o conteúdo.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/api/knowledge/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          kind: newKind,
          content: newContent.trim(),
          autoIndex: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Erro ao guardar");
      toast.success("Fonte criada e indexada com sucesso!");
      setNewTitle("");
      setNewContent("");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar fonte.");
    } finally {
      setSaving(false);
    }
  }

  async function handleReindex(id: string) {
    setReindexingId(id);
    try {
      const res = await apiFetch(`/api/knowledge/sources/${id}/reindex`, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Erro ao reindexar");
      toast.success(`Reindexado: v${json.data?.versionNumber} (${json.data?.chunkCount} blocos)`);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao reindexar.");
    } finally {
      setReindexingId(null);
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await apiFetch(`/api/knowledge/sources/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Erro ao apagar");
      toast.success("Fonte removida.");
      setSources((prev) => prev.filter((s) => s.id !== id));
    } catch (err: any) {
      toast.error(err?.message || "Erro ao apagar fonte.");
    }
  }

  async function handleSearch() {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await apiFetch("/api/knowledge/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Erro na pesquisa");
      setSearchResults(json.data?.results ?? []);
      setSearchTopScore(json.data?.topScore ?? null);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao pesquisar.");
    } finally {
      setSearching(false);
    }
  }

  async function handleRunFlywheel() {
    setRunningFlywheel(true);
    try {
      const res = await apiFetch("/api/ai/flywheel/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 10 }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Erro ao executar avaliação");
      const d = json.data;
      if (d?.skippedNoKey) {
        toast.info("Configura GEMINI_API_KEY para executar a avaliação automática.");
      } else {
        toast.success(
          `Avaliados: ${d?.evaluated ?? 0} · Propostas criadas: ${d?.proposalsCreated ?? 0}`
        );
      }
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao executar avaliação.");
    } finally {
      setRunningFlywheel(false);
    }
  }

  async function handleProposalDecision(id: string, action: "approve" | "reject") {
    setDecidingId(id);
    try {
      const res = await apiFetch(`/api/ai/flywheel/proposals/${id}/${action}`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Erro ao atualizar proposta");
      toast.success(action === "approve" ? "Proposta aprovada!" : "Proposta rejeitada.");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao decidir proposta.");
    } finally {
      setDecidingId(null);
    }
  }

  const metrics = evolution?.metrics ?? {
    totalSearches: 0,
    emptySearches: 0,
    nearMissAi: 0,
    pendingProposals: 0,
    recentHandoffs: 0,
  };

  return (
    <div className="space-y-6">
      {/* Métricas rápidas de evolução */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Buscas totais
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{metrics.totalSearches}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Sem resposta
            </p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{metrics.emptySearches}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Quase-acerto (IA)
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{metrics.nearMissAi}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Propostas pendentes
            </p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">
              {metrics.pendingProposals}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Adicionar FAQ / Fonte + Pesquisa de teste */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-slate-200 bg-white">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 text-slate-900">
              <BookOpen className="w-4 h-4 text-emerald-600" />
              Adicionar FAQ ou Documento
            </CardTitle>
            <CardDescription>
              Cada fonte é versionada e indexada de forma isolada para a tua organização.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                placeholder="Título (ex.: Política de entregas em Maputo)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="flex-1"
              />
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as any)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
              >
                <option value="faq">FAQ</option>
                <option value="policy">Política</option>
                <option value="document">Documento</option>
                <option value="catalog">Catálogo</option>
              </select>
            </div>
            <textarea
              rows={4}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Escreve as respostas, horários, garantias ou regras que a IA deve conhecer..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <Button onClick={handleCreateSource} disabled={saving} className="w-full sm:w-auto">
              <Plus className="w-4 h-4 mr-1.5" />
              {saving ? "A indexar..." : "Guardar e indexar"}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 text-slate-900">
              <Search className="w-4 h-4 text-emerald-600" />
              Testar pesquisa semântica
            </CardTitle>
            <CardDescription>
              Pesquisas feitas aqui ficam registadas como teste humano (não poluem o quase-acerto da IA).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input
                placeholder="Ex.: Quanto tempo demora a entrega?"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              />
              <Button onClick={handleSearch} disabled={searching} className="shrink-0">
                {searching ? "A procurar..." : "Pesquisar"}
              </Button>
            </div>

            {searchResults !== null && (
              <div className="space-y-2 pt-2">
                <p className="text-xs text-slate-500">
                  Melhor score:{" "}
                  <span className="font-semibold text-slate-900">
                    {searchTopScore === null ? "não medido" : searchTopScore.toFixed(3)}
                  </span>
                </p>
                {searchResults.length === 0 ? (
                  <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800">
                    Nenhum bloco atingiu o limiar de relevância (0.40).
                  </div>
                ) : (
                  searchResults.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-emerald-700">
                          Relevância: {(r.score * 100).toFixed(0)}%
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap">{r.content}</p>
                    </div>
                  ))
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Lista de Fontes */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base text-slate-900">Fontes indexadas</CardTitle>
            <CardDescription>
              {sources.length} {sources.length === 1 ? "fonte ativa" : "fontes ativas"}
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </CardHeader>
        <CardContent>
          {sources.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              Ainda não adicionaste nenhuma FAQ ou documento.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {sources.map((s) => (
                <div
                  key={s.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{s.title}</p>
                    <p className="text-xs text-slate-500">
                      {s.kind.toUpperCase()} ·{" "}
                      {s.active_version
                        ? `v${s.active_version.version_number} (${s.active_version.chunk_count} blocos)`
                        : "Não indexado"}{" "}
                      · {formatDateMZ(s.updated_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleReindex(s.id)}
                      disabled={reindexingId === s.id}
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 mr-1 ${
                          reindexingId === s.id ? "animate-spin" : ""
                        }`}
                      />
                      Reindexar
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDelete(s.id)}
                      className="text-rose-600 hover:bg-rose-50 hover:border-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Propostas da IA (gate humano obrigatório) */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2 text-slate-900">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              Propostas de melhoria da IA
            </CardTitle>
            <CardDescription>
              Nenhuma proposta é aplicada automaticamente. Revisa e aprova ou rejeita cada sugestão.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRunFlywheel}
            disabled={runningFlywheel}
          >
            <Play className="w-3.5 h-3.5 mr-1.5" />
            {runningFlywheel ? "A avaliar..." : "Executar avaliação"}
          </Button>
        </CardHeader>
        <CardContent>
          {(evolution?.proposals ?? []).length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              Ainda não há propostas geradas. Clica em &quot;Executar avaliação&quot; para analisar os
              últimos turnos.
            </p>
          ) : (
            <div className="space-y-3">
              {(evolution?.proposals ?? []).map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          p.status === "pending"
                            ? "bg-amber-100 text-amber-800"
                            : p.status === "approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {p.status === "pending"
                          ? "Pendente"
                          : p.status === "approved"
                            ? "Aprovada"
                            : "Rejeitada"}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatDateMZ(p.created_at)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap">{p.bullet}</p>
                  </div>
                  {p.status === "pending" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        onClick={() => handleProposalDecision(p.id, "approve")}
                        disabled={decidingId === p.id}
                      >
                        <Check className="w-3.5 h-3.5 mr-1" />
                        Aprovar
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleProposalDecision(p.id, "reject")}
                        disabled={decidingId === p.id}
                        className="text-rose-600 hover:bg-rose-50"
                      >
                        <X className="w-3.5 h-3.5 mr-1" />
                        Rejeitar
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Handoffs recentes */}
      <Card className="border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2 text-slate-900">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            Transferências recentes para humanos
          </CardTitle>
          <CardDescription>
            Eventos acionados pelas 4 portas de segurança (G1–G4).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(evolution?.handoffs ?? []).length === 0 ? (
            <p className="text-sm text-slate-500 py-2">
              Nenhuma transferência registada recentemente.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {(evolution?.handoffs ?? []).map((h) => (
                <div key={h.id} className="py-3 flex flex-col gap-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      <AlertTriangle className="w-3 h-3" />
                      {GATE_LABELS[h.gate] || h.gate}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {formatDateMZ(h.created_at)}
                    </span>
                    {h.confidence !== null && (
                      <span className="text-[11px] text-slate-500">
                        Confiança: {(h.confidence * 100).toFixed(0)}%
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-800">{h.reason}</p>
                  {h.message_excerpt && (
                    <p className="text-xs text-slate-500 italic truncate">
                      &ldquo;{h.message_excerpt}&rdquo;
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
