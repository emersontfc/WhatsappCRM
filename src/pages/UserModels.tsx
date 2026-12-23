import { useState, useEffect, useMemo } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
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
        toast.success("Pack importado com sucesso para as tuas Respostas Rápidas!");
      }
    } catch (err: any) {
      toast.error(err.message || "Erro ao importar pack");
    }
  };

  const sortedPacks = useMemo(() => {
    return [...packs].sort((a, b) => {
      const aMatch = a.niche && toCanonicalNiche(a.niche) === activeNiche ? 1 : 0;
      const bMatch = b.niche && toCanonicalNiche(b.niche) === activeNiche ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return String(a.name || "").localeCompare(String(b.name || ""), "pt-MZ");
    });
  }, [packs, activeNiche]);

  return (
    <div className="space-y-6 pb-20">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Modelos Disponíveis</h1>
        <p className="text-sm text-slate-500 mt-1">
          Packs recomendados para o teu modo <strong>{NICHE_CONFIGS[activeNiche]?.label}</strong> aparecem em primeiro lugar.
        </p>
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
            Ainda não existem modelos públicos disponíveis.
          </p>
          <p className="text-xs text-slate-500">
            Quando houver packs publicados, podes importá-los aqui para as tuas respostas rápidas.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {sortedPacks.map((pack) => {
            const isRecommended = Boolean(pack.niche) && toCanonicalNiche(pack.niche) === activeNiche;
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
                        {NICHE_CONFIGS[pack.niche]?.label || pack.niche}
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-bold text-slate-900">{pack.name}</h2>
                  <p className="text-xs text-slate-500 leading-relaxed">{pack.description || "Sem descrição."}</p>
                </div>
                <Button
                  onClick={() => handleImport(pack.id)}
                  className={`w-full ${isRecommended ? "bg-emerald-600 hover:bg-emerald-700 font-bold" : ""}`}
                >
                  Importar Pack
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
