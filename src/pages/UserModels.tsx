import { useState, useEffect, useMemo } from "react";
import { Search, Sparkles } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { AutomationHubNav } from "../components/AutomationHubNav";
import { Input } from "../components/ui/Input";
import { apiFetch } from "../lib/api";
import { fetchBusinessProfile, getStoredNiche, NICHE_CONFIGS, toCanonicalNiche, type CanonicalBusinessType } from "../lib/niches";
import { toast } from "sonner";

interface ModelPack {
  id: string;
  name: string;
  description: string;
  niche?: string | null;
}

export default function UserModels() {
  const [packs, setPacks] = useState<ModelPack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [onlyRecommended, setOnlyRecommended] = useState(false);
  const [activeNiche, setActiveNiche] = useState<CanonicalBusinessType>(() => getStoredNiche());

  useEffect(() => {
    void fetchPacks();
    void fetchBusinessProfile().then(({ type }) => setActiveNiche(type));
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<CanonicalBusinessType>).detail;
      if (next) setActiveNiche(toCanonicalNiche(next));
    };
    window.addEventListener("crm_niche_changed", onChange);
    return () => window.removeEventListener("crm_niche_changed", onChange);
  }, []);

  const fetchPacks = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/packs/list");
      if (res.success) {
        setPacks(Array.isArray(res.data) ? res.data : []);
      } else {
        setError(res.error || "Não foi possível carregar os modelos.");
      }
    } catch (err: any) {
      const message = err.message || "Erro ao carregar modelos";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async (packId: string) => {
    try {
      const res = await apiFetch(`/api/packs/import/${packId}`, { method: "POST" });
      if (res.success) {
        toast.success("Modelo importado para as tuas Respostas Rápidas!");
      }
    } catch (err: any) {
      toast.error(err.message || "Erro ao importar modelo");
    }
  };

  const isPackMatch = (pack: ModelPack): boolean => {
    if (pack.niche && toCanonicalNiche(pack.niche) === activeNiche) return true;
    const text = `${pack.name || ""} ${pack.description || ""}`.toLowerCase();
    if (activeNiche === "general") return /boas|geral|sauda|atendimento|b[aá]sico|faq|hor[aá]rio/i.test(text);
    if (activeNiche === "restaurant") return /restaur|ementa|card[aá]pio|comida|take|pedido/i.test(text);
    if (activeNiche === "clinic") return /cl[ií]nica|consulta|sa[uú]de|paciente|m[eé]dic/i.test(text);
    if (activeNiche === "services") return /sal[aã]o|barbear|est[eé]tica|cabelo|beleza/i.test(text);
    if (activeNiche === "pharmacy") return /farm[aá]cia|medic|sa[uú]de|receita/i.test(text);
    if (activeNiche === "real_estate") return /im[oó]vel|imobili|casa|apartamento|arrend/i.test(text);
    if (activeNiche === "education") return /escola|curso|aluno|matr[ií]cula|forma[cç]/i.test(text);
    if (activeNiche === "auto") return /oficina|auto|carro|viatura|pe[cç]a|revis/i.test(text);
    if (activeNiche === "retail") return /loja|venda|produto|cat[aá]logo|entrega|pedido/i.test(text);
    return false;
  };

  const isOtherNichePack = (pack: ModelPack): boolean => {
    const text = `${pack.name || ""} ${pack.description || ""}`.toLowerCase();
    if (activeNiche === "retail") return /p[oó]s-consulta|cl[ií]nica|paciente|m[eé]dic|receita m[eé]dica/i.test(text);
    if (activeNiche === "restaurant") return /p[oó]s-consulta|paciente|viatura|oficina|imobili/i.test(text);
    return false;
  };

  const sortedPacks = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...packs]
      .filter((p) => {
        if (!term && !onlyRecommended && isOtherNichePack(p)) return false;
        if (onlyRecommended && !isPackMatch(p)) return false;
        if (!term) return true;
        return (
          String(p.name || "").toLowerCase().includes(term) ||
          String(p.description || "").toLowerCase().includes(term)
        );
      })
      .sort((a, b) => {
        const aMatch = isPackMatch(a) ? 1 : 0;
        const bMatch = isPackMatch(b) ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return String(a.name || "").localeCompare(String(b.name || ""), "pt-MZ");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packs, activeNiche, search, onlyRecommended]);

  return (
    <div className="space-y-6 pb-28">
      <AutomationHubNav />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Conjuntos recomendados para o teu modo <strong>{NICHE_CONFIGS[activeNiche]?.label}</strong> aparecem em primeiro lugar.
        </p>
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar modelos..."
              className="pl-9 rounded-xl h-10"
            />
          </div>
          <Button
            type="button"
            variant={onlyRecommended ? "default" : "outline"}
            size="sm"
            onClick={() => setOnlyRecommended((v) => !v)}
            className="rounded-xl h-10 whitespace-nowrap"
          >
            <Sparkles size={14} className="mr-1.5" /> Recomendados
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          A carregar modelos disponíveis…
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 space-y-3">
          <p className="text-sm text-red-700">{error}</p>
          <Button onClick={fetchPacks} variant="outline" size="sm">
            Tentar novamente
          </Button>
        </div>
      ) : sortedPacks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700">
            Nenhum modelo corresponde à pesquisa.
          </p>
          <p className="text-xs text-slate-500">
            Experimenta limpar a pesquisa ou desativar o filtro «Recomendados».
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {sortedPacks.map((pack) => {
            const isRecommended = isPackMatch(pack);
            return (
              <div
                key={pack.id}
                className={`rounded-2xl border bg-white p-5 flex flex-col justify-between gap-4 shadow-xs ${
                  isRecommended ? "border-emerald-400 ring-2 ring-emerald-500/15" : "border-slate-200"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {isRecommended && (
                      <Badge variant="success" className="text-[10px] inline-flex items-center gap-1 whitespace-nowrap">
                        <Sparkles size={10} /> Recomendado
                      </Badge>
                    )}
                    {pack.niche && !isRecommended && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                        {NICHE_CONFIGS[toCanonicalNiche(pack.niche)]?.label || pack.niche}
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-slate-900">{pack.name}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{pack.description}</p>
                </div>
                <Button onClick={() => handleImport(pack.id)} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                  Importar modelo
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
