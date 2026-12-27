import { useEffect, useState } from "react";
import { MessageSquareReply, Sparkles } from "lucide-react";
import { apiFetch } from "../lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/Card";

interface StatusInsightsData {
  total: number;
  byStatus: Array<{ key: string; caption: string; replies: number; lastReplyAt: string }>;
  recent: Array<{
    id: string;
    contact_phone: string | null;
    status_caption: string | null;
    reply_text: string | null;
    created_at: string;
  }>;
  migrationPending?: boolean;
}

export default function StatusInsightsCard() {
  const [data, setData] = useState<StatusInsightsData | null>(null);

  useEffect(() => {
    void apiFetch("/api/schedule/status-insights")
      .then((res) => {
        if (res?.success && res?.data) setData(res.data);
      })
      .catch(() => {});
  }, []);

  if (!data) return null;

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className="pb-3">
        <CardTitle className="text-base text-slate-900 flex items-center gap-2">
          <MessageSquareReply size={18} className="text-emerald-600" />
          Respostas &amp; Interesse em Status ({data.total})
        </CardTitle>
        <CardDescription>
          Quem respondeu diretamente aos teus Status publicados no WhatsApp.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {data.migrationPending ? (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
            Aplica a migração <code className="font-mono font-bold">65_status_insights_and_pos_accounting.sql</code> no Supabase para começar a guardar as respostas aos teus Status.
          </p>
        ) : data.total === 0 ? (
          <p className="text-sm text-slate-500 flex items-center gap-2 py-1">
            <Sparkles size={15} className="text-slate-300" />
            Ainda não há respostas registadas aos teus Status.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 px-3">
              {data.byStatus.slice(0, 5).map((s) => (
                <div key={s.key} className="py-2 flex items-center justify-between gap-2">
                  <span className="truncate text-slate-700 font-medium">{s.caption}</span>
                  <span className="shrink-0 font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    {s.replies} resp.
                  </span>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 px-3">
              {data.recent.slice(0, 5).map((r) => (
                <div key={r.id} className="py-2">
                  <p className="font-bold text-slate-900">{r.contact_phone || "Contacto"}</p>
                  <p className="text-slate-600 truncate">{r.reply_text || "(mídia / reação)"}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
