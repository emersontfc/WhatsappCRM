import { useCallback, useEffect, useState } from "react";
import { BarChart3, BookmarkPlus, Download, FileBarChart2, Gift, Megaphone, Plus, Send, ShieldAlert, Sparkles, Trash2, Trophy, X } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/Card";

interface GroupTemplate {
  id: string;
  title: string;
  text: string;
  price?: string | null;
}

interface ActivityStats {
  total: number;
  inbound: number;
  outbound: number;
  ranking: Array<{ name: string; count: number }>;
}

export function GroupProPanel({ groupJid, groupName }: { groupJid: string; groupName: string }) {
  // Poll state
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [sendingPoll, setSendingPoll] = useState(false);

  // Templates state
  const [templates, setTemplates] = useState<GroupTemplate[]>([]);
  const [tplTitle, setTplTitle] = useState("");
  const [tplPrice, setTplPrice] = useState("");
  const [tplText, setTplText] = useState("");
  const [savingTpl, setSavingTpl] = useState(false);
  const [sendingTplId, setSendingTplId] = useState<string | null>(null);

  // Activity state
  const [activity, setActivity] = useState<ActivityStats | null>(null);

  // Welcome link state
  const [welcomeEnabled, setWelcomeEnabled] = useState(false);
  const [welcomeMsg, setWelcomeMsg] = useState("");
  const [includeStoreLink, setIncludeStoreLink] = useState(true);
  const [sendInPrivate, setSendInPrivate] = useState(false);
  const [storeUrl, setStoreUrl] = useState<string | null>(null);
  const [savingWelcome, setSavingWelcome] = useState(false);

  // Extras state (keywords, anti-spam, weekly report, broadcast)
  const [keywords, setKeywords] = useState<Array<{ id?: string; keyword: string; reply: string; replyInPrivate: boolean }>>([]);
  const [kwWord, setKwWord] = useState("");
  const [kwReply, setKwReply] = useState("");
  const [kwPrivate, setKwPrivate] = useState(false);
  const [antiSpamEnabled, setAntiSpamEnabled] = useState(false);
  const [blockedWordsText, setBlockedWordsText] = useState("");
  const [maxMsgsPerMin, setMaxMsgsPerMin] = useState(6);
  const [savingExtras, setSavingExtras] = useState(false);
  const [report, setReport] = useState<{
    groupName: string;
    totalMembers: number;
    adminCount: number;
    messagesLast7Days: number;
    inbound: number;
    outbound: number;
    topActive: Array<{ name: string; count: number }>;
  } | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [allGroups, setAllGroups] = useState<Array<{ id: string; subject: string }>>([]);
  const [broadcastSelected, setBroadcastSelected] = useState<string[]>([]);
  const [broadcastText, setBroadcastText] = useState("");
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const loadAll = useCallback(async () => {
    const [tRes, aRes, wRes] = await Promise.all([
      apiFetch("/api/whatsapp/groups/pro/templates").catch(() => null),
      apiFetch(`/api/whatsapp/groups/${encodeURIComponent(groupJid)}/activity`).catch(() => null),
      apiFetch(`/api/whatsapp/groups/${encodeURIComponent(groupJid)}/welcome-link`).catch(() => null),
    ]);
    if (tRes?.success && Array.isArray(tRes.templates)) setTemplates(tRes.templates);
    if (aRes?.success) {
      setActivity({
        total: Number(aRes.total || 0),
        inbound: Number(aRes.inbound || 0),
        outbound: Number(aRes.outbound || 0),
        ranking: Array.isArray(aRes.ranking) ? aRes.ranking : [],
      });
    }
    if (wRes?.success && wRes.config) {
      setWelcomeEnabled(Boolean(wRes.config.enabled));
      setWelcomeMsg(String(wRes.config.message || ""));
      setIncludeStoreLink(wRes.config.includeStoreLink !== false);
      setSendInPrivate(Boolean(wRes.config.sendInPrivate));
      setStoreUrl(wRes.storeUrl || null);
    }
    const eRes = await apiFetch(`/api/whatsapp/groups/${encodeURIComponent(groupJid)}/extras`).catch(() => null);
    if (eRes?.success) {
      setKeywords(Array.isArray(eRes.keywords) ? eRes.keywords : []);
      if (eRes.antiSpam) {
        setAntiSpamEnabled(Boolean(eRes.antiSpam.enabled));
        setBlockedWordsText(Array.isArray(eRes.antiSpam.blockedWords) ? eRes.antiSpam.blockedWords.join(", ") : "");
        setMaxMsgsPerMin(Number(eRes.antiSpam.maxMessagesPerMinute || 6));
      }
    }
  }, [groupJid]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSendPoll = async () => {
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleanOpts.length < 2) {
      toast.error("Escreve a pergunta e pelo menos 2 opções.");
      return;
    }
    setSendingPoll(true);
    try {
      const res = await apiFetch(`/api/whatsapp/groups/${encodeURIComponent(groupJid)}/poll`, {
        method: "POST",
        body: JSON.stringify({ question: pollQuestion.trim(), options: cleanOpts, selectableCount: 1 }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao enviar enquete.");
      toast.success(`Enquete enviada para ${groupName}!`);
      setPollQuestion("");
      setPollOptions(["", ""]);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar a enquete.");
    } finally {
      setSendingPoll(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!tplTitle.trim() || !tplText.trim()) {
      toast.error("Indica o título e o texto do anúncio.");
      return;
    }
    setSavingTpl(true);
    try {
      const res = await apiFetch("/api/whatsapp/groups/pro/templates", {
        method: "POST",
        body: JSON.stringify({ title: tplTitle.trim(), text: tplText.trim(), price: tplPrice.trim() || null }),
      });
      if (!res?.success || !res.template) throw new Error(res?.error || "Erro ao guardar anúncio.");
      setTemplates((prev) => [res.template, ...prev]);
      setTplTitle("");
      setTplPrice("");
      setTplText("");
      toast.success("Anúncio guardado na biblioteca!");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível guardar.");
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      await apiFetch(`/api/whatsapp/groups/pro/templates/${encodeURIComponent(id)}`, { method: "DELETE" });
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      toast.success("Anúncio removido.");
    } catch {
      toast.error("Erro ao remover anúncio.");
    }
  };

  const handleSendTemplate = async (t: GroupTemplate) => {
    setSendingTplId(t.id);
    try {
      const text = t.price ? `*${t.title}* — ${t.price}\n\n${t.text}` : `*${t.title}*\n\n${t.text}`;
      const res = await apiFetch("/api/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({ jid: groupJid, text }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao enviar anúncio.");
      toast.success(`"${t.title}" enviado para ${groupName}!`);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao disparar anúncio.");
    } finally {
      setSendingTplId(null);
    }
  };

  const handleSaveWelcome = async () => {
    setSavingWelcome(true);
    try {
      const res = await apiFetch(`/api/whatsapp/groups/${encodeURIComponent(groupJid)}/welcome-link`, {
        method: "PUT",
        body: JSON.stringify({ enabled: welcomeEnabled, message: welcomeMsg, includeStoreLink }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao guardar.");
      toast.success("Boas-vindas com link da loja guardadas!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao guardar boas-vindas.");
    } finally {
      setSavingWelcome(false);
    }
  };

  const maxCount = Math.max(1, ...(activity?.ranking.map((r) => r.count) ?? [1]));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pt-4 border-t border-slate-200">
      {/* 1. Enquete rápida */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 size={16} className="text-emerald-600" />
            Enquete / Votação Rápida
          </CardTitle>
          <CardDescription className="text-xs">
            Envia uma enquete nativa do WhatsApp para aumentar a interação em <strong>{groupName}</strong>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            placeholder="Ex.: Qual produto entra em promoção hoje?"
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            className="rounded-xl text-xs"
          />
          <div className="space-y-2">
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  placeholder={`Opção ${idx + 1}`}
                  value={opt}
                  onChange={(e) => setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                  className="rounded-xl text-xs"
                />
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-rose-600"
                    aria-label="Remover opção"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pollOptions.length >= 8}
              onClick={() => setPollOptions((prev) => [...prev, ""])}
              className="rounded-xl text-xs"
            >
              <Plus size={13} className="mr-1" /> Opção
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={sendingPoll}
              onClick={() => void handleSendPoll()}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Send size={13} className="mr-1.5" />
              {sendingPoll ? "A enviar…" : "Enviar enquete"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 2. Ranking de membros ativos */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Trophy size={16} className="text-amber-500" />
              Ranking de Membros Ativos
            </CardTitle>
            <CardDescription className="text-xs">
              {activity ? `${activity.inbound} recebidas · ${activity.outbound} enviadas (últimas 100)` : "Atividade recente do grupo."}
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadAll()} className="rounded-xl text-[11px] h-7 px-2.5">
            Atualizar
          </Button>
        </CardHeader>
        <CardContent>
          {!activity || activity.ranking.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Ainda não há mensagens suficientes para gerar o ranking deste grupo.
            </p>
          ) : (
            <div className="space-y-2">
              {activity.ranking.slice(0, 6).map((m, idx) => (
                <div key={m.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 truncate">
                      {idx === 0 ? "🥇 " : idx === 1 ? "🥈 " : idx === 2 ? "🥉 " : `${idx + 1}. `}
                      {m.name}
                    </span>
                    <span className="font-bold text-emerald-700 shrink-0">{m.count} msgs</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.round((m.count / maxCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Banco de anúncios / Templates */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookmarkPlus size={16} className="text-emerald-600" />
            Banco de Anúncios ({templates.length})
          </CardTitle>
          <CardDescription className="text-xs">
            Guarda promoções favoritas e dispara neste grupo com 1 clique.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              placeholder="Título (ex.: Promoção iPhone)"
              value={tplTitle}
              onChange={(e) => setTplTitle(e.target.value)}
              className="rounded-xl text-xs sm:col-span-2"
            />
            <Input
              placeholder="Preço (opcional)"
              value={tplPrice}
              onChange={(e) => setTplPrice(e.target.value)}
              className="rounded-xl text-xs"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Texto da promoção..."
            value={tplText}
            onChange={(e) => setTplText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={savingTpl}
            onClick={() => void handleSaveTemplate()}
            className="rounded-xl text-xs font-bold"
          >
            <Plus size={13} className="mr-1" /> {savingTpl ? "A guardar…" : "Guardar na biblioteca"}
          </Button>

          {templates.length > 0 && (
            <div className="divide-y divide-slate-100 pt-2 border-t border-slate-100 max-h-56 overflow-y-auto">
              {templates.map((t) => (
                <div key={t.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {t.title}{t.price ? ` · ${t.price}` : ""}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{t.text}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="sm"
                      disabled={sendingTplId === t.id}
                      onClick={() => void handleSendTemplate(t)}
                      className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                    >
                      <Send size={11} className="mr-1" /> Enviar
                    </Button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(t.id)}
                      className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      aria-label="Apagar anúncio"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Boas-vindas com Link da Loja */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Gift size={16} className="text-emerald-600" />
              Boas-vindas com Link da Loja
            </CardTitle>
            <CardDescription className="text-xs">
              Saudação automática para novos membros com o link da tua loja AgentX Pages.
            </CardDescription>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={welcomeEnabled}
              onChange={(e) => setWelcomeEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-600 rounded"
            />
            Ativo
          </label>
        </CardHeader>
        <CardContent className="space-y-3">
          <textarea
            rows={3}
            value={welcomeMsg}
            onChange={(e) => setWelcomeMsg(e.target.value)}
            placeholder="Bem-vindo(a) ao grupo!"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none"
          />
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includeStoreLink}
              onChange={(e) => setIncludeStoreLink(e.target.checked)}
              className="h-4 w-4 accent-emerald-600 rounded"
            />
            <span>
              Incluir link automático da loja{" "}
              {storeUrl ? <code className="text-emerald-700 font-semibold">{storeUrl}</code> : "(publica em /pages)"}
            </span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={sendInPrivate}
              onChange={(e) => setSendInPrivate(e.target.checked)}
              className="h-4 w-4 accent-emerald-600 rounded"
            />
            <span>Enviar boas-vindas também no privado do novo membro</span>
          </label>
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={savingWelcome}
              onClick={() => void handleSaveWelcome()}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Sparkles size={13} className="mr-1.5" />
              {savingWelcome ? "A guardar…" : "Guardar boas-vindas"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Organized collapsible extras */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <details className="rounded-2xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileBarChart2 size={16} className="text-emerald-600" /> Relatório semanal &amp; Exportar CSV
          </summary>
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loadingReport}
                onClick={async () => {
                  setLoadingReport(true);
                  try {
                    const r = await apiFetch(`/api/whatsapp/groups/${encodeURIComponent(groupJid)}/report`);
                    if (r?.success && r.report) setReport(r.report);
                  } catch {
                    toast.error("Não foi possível gerar o relatório.");
                  } finally {
                    setLoadingReport(false);
                  }
                }}
                className="rounded-xl text-xs font-semibold"
              >
                <FileBarChart2 size={13} className="mr-1.5" />
                {loadingReport ? "A gerar…" : "Gerar relatório (7 dias)"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    const blob = await apiFetch(`/api/whatsapp/groups/${encodeURIComponent(groupJid)}/members/csv`, {
                      responseType: "blob",
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `membros-${groupName.replace(/[^a-zA-Z0-9_-]/g, "_")}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                    toast.success("Lista de membros exportada em CSV!");
                  } catch {
                    toast.error("Não foi possível exportar membros.");
                  }
                }}
                className="rounded-xl text-xs font-semibold"
              >
                <Download size={13} className="mr-1.5" /> Exportar membros CSV
              </Button>
            </div>
            {report && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1.5">
                <p><strong>{report.totalMembers}</strong> membros ({report.adminCount} admin)</p>
                <p><strong>{report.messagesLast7Days}</strong> mensagens nos últimos 7 dias ({report.inbound} recebidas · {report.outbound} enviadas)</p>
                {report.topActive.length > 0 && (
                  <p>Top ativos: {report.topActive.map((u, i) => `${i + 1}. ${u.name} (${u.count})`).join(" · ")}</p>
                )}
              </div>
            )}
          </div>
        </details>

        <details
          className="rounded-2xl border border-slate-200 bg-white p-4"
          onToggle={(e) => {
            if ((e.target as HTMLDetailsElement).open && allGroups.length === 0) {
              void apiFetch("/api/whatsapp/groups")
                .then((r) => {
                  if (r?.success && Array.isArray(r.groups)) {
                    setAllGroups(r.groups.map((g: any) => ({ id: String(g.id), subject: String(g.subject || g.id) })));
                  }
                })
                .catch(() => {});
            }
          }}
        >
          <summary className="cursor-pointer flex items-center gap-2 text-sm font-bold text-slate-900">
            <Megaphone size={16} className="text-emerald-600" /> Publicar em vários grupos
          </summary>
          <div className="mt-3 space-y-2.5">
            <textarea
              rows={2}
              value={broadcastText}
              onChange={(e) => setBroadcastText(e.target.value)}
              placeholder="Escreve a promoção ou aviso para os grupos selecionados..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            />
            <div className="max-h-32 overflow-y-auto space-y-1 rounded-xl border border-slate-200 p-2 bg-slate-50">
              {allGroups.length === 0 ? (
                <p className="text-[11px] text-slate-500">A carregar grupos…</p>
              ) : (
                allGroups.map((g) => (
                  <label key={g.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={broadcastSelected.includes(g.id)}
                      onChange={(e) => {
                        setBroadcastSelected((prev) =>
                          e.target.checked ? [...prev, g.id] : prev.filter((id) => id !== g.id)
                        );
                      }}
                      className="h-3.5 w-3.5 rounded accent-emerald-600"
                    />
                    <span className="truncate">{g.subject}</span>
                  </label>
                ))
              )}
            </div>
            <Button
              type="button"
              size="sm"
              disabled={sendingBroadcast || !broadcastText.trim() || broadcastSelected.length === 0}
              onClick={async () => {
                setSendingBroadcast(true);
                try {
                  const res = await apiFetch("/api/whatsapp/groups/broadcast", {
                    method: "POST",
                    body: JSON.stringify({ text: broadcastText.trim(), groupJids: broadcastSelected }),
                  });
                  if (!res?.success) throw new Error(res?.error || "Erro ao enviar.");
                  toast.success(`Enviado para ${res.sentCount} grupo(s)!${res.failedCount ? ` (${res.failedCount} falharam)` : ""}`);
                  setBroadcastText("");
                  setBroadcastSelected([]);
                } catch (err: any) {
                  toast.error(err?.message || "Falha no envio múltiplo.");
                } finally {
                  setSendingBroadcast(false);
                }
              }}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <Send size={13} className="mr-1.5" />
              {sendingBroadcast ? "A enviar com pausa segura…" : `Enviar para ${broadcastSelected.length} grupo(s)`}
            </Button>
          </div>
        </details>

        <details className="rounded-2xl border border-slate-200 bg-white p-4 md:col-span-2">
          <summary className="cursor-pointer flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldAlert size={16} className="text-emerald-600" /> Auto-resposta por palavra-chave &amp; Anti-spam
          </summary>
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-slate-700">Palavras-chave do grupo</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input value={kwWord} onChange={(e) => setKwWord(e.target.value)} placeholder="Ex.: preco" className="h-9 text-xs rounded-xl" />
                <Input value={kwReply} onChange={(e) => setKwReply(e.target.value)} placeholder="Resposta automática..." className="h-9 text-xs rounded-xl" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input type="checkbox" checked={kwPrivate} onChange={(e) => setKwPrivate(e.target.checked)} className="h-3.5 w-3.5 rounded accent-emerald-600" />
                  Responder no privado
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!kwWord.trim() || !kwReply.trim()) return;
                    setKeywords((prev) => [...prev, { keyword: kwWord.trim(), reply: kwReply.trim(), replyInPrivate: kwPrivate }]);
                    setKwWord("");
                    setKwReply("");
                  }}
                  className="rounded-xl text-xs font-semibold h-8"
                >
                  <Plus size={13} className="mr-1" /> Adicionar
                </Button>
              </div>
              {keywords.length > 0 && (
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {keywords.map((k, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-xs">
                      <span className="truncate">
                        <strong>{k.keyword}</strong> → {k.reply} {k.replyInPrivate ? "(privado)" : ""}
                      </span>
                      <button type="button" onClick={() => setKeywords((prev) => prev.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-rose-600">
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-700">Anti-spam &amp; palavras proibidas</p>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={antiSpamEnabled} onChange={(e) => setAntiSpamEnabled(e.target.checked)} className="h-3.5 w-3.5 rounded accent-emerald-600" />
                  Ativo
                </label>
              </div>
              <Input
                value={blockedWordsText}
                onChange={(e) => setBlockedWordsText(e.target.value)}
                placeholder="Palavras proibidas separadas por vírgula..."
                className="h-9 text-xs rounded-xl"
              />
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span>Máx. msgs/min por membro:</span>
                <Input
                  type="number"
                  min={2}
                  max={30}
                  value={maxMsgsPerMin}
                  onChange={(e) => setMaxMsgsPerMin(Number(e.target.value) || 6)}
                  className="h-8 w-20 text-xs rounded-xl"
                />
              </div>
              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  size="sm"
                  disabled={savingExtras}
                  onClick={async () => {
                    setSavingExtras(true);
                    try {
                      const res = await apiFetch(`/api/whatsapp/groups/${encodeURIComponent(groupJid)}/extras`, {
                        method: "PUT",
                        body: JSON.stringify({
                          keywords,
                          antiSpam: {
                            enabled: antiSpamEnabled,
                            blockedWords: blockedWordsText.split(",").map((w) => w.trim()).filter(Boolean),
                            maxMessagesPerMinute: maxMsgsPerMin,
                          },
                          welcome: {
                            enabled: welcomeEnabled,
                            message: welcomeMsg,
                            includeStoreLink,
                            sendInPrivate,
                          },
                        }),
                      });
                      if (!res?.success) throw new Error(res?.error || "Erro ao guardar.");
                      toast.success("Regras extras do grupo guardadas!");
                    } catch (err: any) {
                      toast.error(err?.message || "Não foi possível guardar.");
                    } finally {
                      setSavingExtras(false);
                    }
                  }}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  {savingExtras ? "A guardar…" : "Guardar regras extras"}
                </Button>
              </div>
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
