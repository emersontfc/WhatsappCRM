import React, { useState, useEffect } from "react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { apiFetch } from "../lib/api";
import { toast } from "sonner";

export default function UserModels() {
  const [packs, setPacks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  useEffect(() => {
    fetchPacks();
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
   } catch (error: any) {
      console.error("Failed to fetch packs:", error);
   const message = error.message || "Erro ao carregar modelos";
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
        toast.success("Pack importado com sucesso!");
      }
    } catch (error: any) {
      toast.error(error.message || "Erro ao importar pack");
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Modelos Disponíveis</h1>
            {loading ? (
        <Card className="p-8 text-center text-sm text-slate-500">
            A carregar modelos dispon&iacute;veis...
          </Card>
      ) : error ? (
        <Card className="p-6 space-y-3 border-red-200 bg-red-50">
            <p className="text-sm text-red-700">{error}</p>
          <Button onClick={fetchPacks} variant="outline" size="sm">
              Tentar novamente
            </Button>
          </Card>
      ) : packs.length === 0 ? (
        <Card className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
                Ainda n&atilde;o existem modelos p&uacute;blicos dispon&iacute;veis.
              </p>
          <p className="text-xs text-slate-500">
              Quando houver packs publicados, podes import&aacute;-los aqui para as tuas respostas r&aacute;pidas.
            </p>
          </Card>
      ) : (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {packs.map((pack) => (
          <Card key={pack.id} className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">{pack.name}</h2>
            <p className="text-sm text-slate-500">{pack.description}</p>
            <Button onClick={() => handleImport(pack.id)} className="w-full">
              Importar Pack
            </Button>
          </Card>
        ))}
      </div>
         )}
    </div>
  );
}
