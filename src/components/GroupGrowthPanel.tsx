import { useEffect, useState } from "react";
import { Award, Bell, Gift, Megaphone, MessageSquareReply, Radio, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";

interface GroupSummaryOption { id: string; subject: string }
interface GroupGrowthPanelProps {
  jid: string;
  groupName: string;
  canManage: boolean;
  canPost: boolean;
  groups: GroupSummaryOption[];
  memberLabel: (jid: string) => string | undefined;
}

type KeywordRule = {
  id: string;
  keyword: string;
  reply_text: string;
  reply_mode: "group" | "private";
  active: boolean;
};

type TopMember = { participant_jid: string; message_count: number; last_message_at?: string | null };
type BroadcastResult = { jid: string; name: string; status: "sent" | "skipped" | "failed"; reason?: string };

const panelClass = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const summaryClass = "flex cursor-pointer items-center gap-2 font-semibold text-slate-900";
const textareaClass = "min-h-20 w-full rounded-xl border border-slate-200 p-3 text-sm focus-visible:outline-emerald-500";

export function GroupGrowthPanel({ jid, groupName, canManage, canPost, groups, memberLabel }: GroupGrowthPanelProps) {
  const root = `/api/whatsapp/groups/${encodeURIComponent(jid)}`;
  const [busy, setBusy] = useState(false);

  // 1. Multi-group broadcast
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [selectedJids, setSelectedJids] = useState<string[]>([jid]);
  const [broadcastKind, setBroadcastKind] = useState<"announcement" | "promotion">("announcement");
  const [broadcastText, setBroadcastText] = useState("");
  const [delaySeconds, setDelaySeconds] = useState(3);
  const [broadcastResults, setBroadcastResults] = useState<BroadcastResult[] | null>(null);

  // 2. Keyword auto-replies
  const [keywordsOpen, setKeywordsOpen] = useState(false);
  const [rules, setRules] = useState<KeywordRule[]>([]);
  const [keyword, setKeyword] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replyMode, setReplyMode] = useState<"group" | "private">("group");

  // 3. Tag-all (@todos)
  const [tagAllText, setTagAllText] = useState("");
  const [visibleTags, setVisibleTags] = useState(true);

  // 4. Growth settings (goodbye + daily summary)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [goodbyeEnabled, setGoodbyeEnabled] = useState(false);
  const [goodbyeMsg, setGoodbyeMsg] = useState("");
  const [summaryEnabled, setSummaryEnabled] = useState(false);
  const [summaryHour, setSummaryHour] = useState(20);
  const [summaryPhone, setSummaryPhone] = useState("");
  const [migrationMissing, setMigrationMissing] = useState(false);

  // 5. Top active members
  const [topOpen, setTopOpen] = useState(false);
  const [topMembers, setTopMembers] = useState<TopMember[]>([]);

  // 6. Quick raffle (Sorteios)
  const [raffleCount, setRaffleCount] = useState(1);
  const [rafflePrize, setRafflePrize] = useState("");
  const [excludeAdmins, setExcludeAdmins] = useState(true);
  const [winners, setWinners] = useState<string[]>([]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir a operação.");
    } finally {
      setBusy(false);
    }
  }

  async function loadGrowthSettings() {
    const data = await apiFetch(`${root}/growth`);
    if (!data?.success) return;
    setMigrationMissing(Boolean(data.migrationMissing));
    if (data.settings) {
      setGoodbyeEnabled(Boolean(data.settings.goodbye_enabled));
      setGoodbyeMsg(data.settings.goodbye_msg ?? "");
      setSummaryEnabled(Boolean(data.settings.summary_enabled));
      setSummaryHour(Number(data.settings.summary_hour ?? 20));
      setSummaryPhone(data.settings.summary_phone ?? "");
    }
  }

  async function loadKeywords() {
    const data = await apiFetch(`${root}/keywords`);
    if (data?.success && Array.isArray(data.rules)) {
      setRules(data.rules);
      if (data.migrationMissing) setMigrationMissing(true);
    }
  }

  async function loadTopMembers() {
    const data = await apiFetch(`${root}/top-members`);
    if (data?.success && Array.isArray(data.members)) {
      setTopMembers(data.members);
      if (data.migrationMissing) setMigrationMissing(true);
    }
  }

  useEffect(() => {
    setSelectedJids([jid]);
    setWinners([]);
    setBroadcastResults(null);
  }, [jid]);

  useEffect(() => {
    if (settingsOpen) void loadGrowthSettings().catch(() => {});
  }, [settingsOpen, root]);

  useEffect(() => {
    if (keywordsOpen) void loadKeywords().catch(() => {});
  }, [keywordsOpen, root]);

  useEffect(() => {
    if (topOpen) void loadTopMembers().catch(() => {});
  }, [topOpen, root]);

  return (
    <div className="space-y-3">
      {migrationMissing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Para guardar definições de despedida, palavras-chave, ranking e resumo diário, aplica primeiro a migração <strong>48_group_growth_features.sql</strong> no Supabase.
        </div>
      )}

      {canPost && (
        <details className={panelClass} onToggle={(e) => setBroadcastOpen((e.currentTarget as HTMLDetailsElement).open)}>
          <summary className={summaryClass}><Radio size={16} className="text-emerald-600" /> Transmissão multi-grupos</summary>
          {broadcastOpen && (
            <form className="mt-4 space-y-3" onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const data = await apiFetch("/api/whatsapp/groups/broadcast", {
                  method: "POST",
                  body: JSON.stringify({
                    groupJids: selectedJids,
                    kind: broadcastKind,
                    text: broadcastText,
                    delaySeconds,
                  }),
                });
                if (!data?.success) throw new Error(data?.error || "Falha na transmissão.");
                setBroadcastResults(data.results ?? []);
                setBroadcastText("");
                toast.success("Transmissão concluída. Confirma o estado por grupo abaixo.");
              });
            }}>
              <div className="flex flex-wrap gap-2">
                {(["announcement", "promotion"] as const).map((kind) => (
                  <Button key={kind} type="button" size="sm" variant={broadcastKind === kind ? "primary" : "outline"}
                    onClick={() => setBroadcastKind(kind)}>
                    {kind === "announcement" ? "Anúncio" : "Promoção"}
                  </Button>
                ))}
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-2">
                {groups.map((item) => {
                  const checked = selectedJids.includes(item.id);
                  return (
                    <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-white">
                      <input type="checkbox" className="accent-emerald-600" checked={checked}
                        onChange={() => setSelectedJids((prev) => checked ? prev.filter((id) => id !== item.id) : [...prev, item.id])} />
                      <span className="truncate">{item.subject}</span>
                    </label>
                  );
                })}
              </div>
              <label className="block text-sm">Texto para enviar ({selectedJids.length} grupo(s))
                <textarea className={`${textareaClass} mt-1`} maxLength={3800} value={broadcastText} disabled={busy}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  placeholder="Escreve a mensagem que queres partilhar nos grupos selecionados…" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                Pausa segura entre grupos:
                <Input type="number" min={2} max={10} className="w-20" value={delaySeconds} disabled={busy}
                  onChange={(e) => setDelaySeconds(Math.max(2, Math.min(10, Number(e.target.value) || 3)))} />
                segundos
              </label>
              <Button type="submit" size="sm" disabled={busy || !broadcastText.trim() || selectedJids.length === 0}>
                Enviar para {selectedJids.length} grupo(s)
              </Button>
              {broadcastResults && (
                <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
                  {broadcastResults.map((res) => (
                    <li key={res.jid} className="flex justify-between gap-2">
                      <span className="truncate font-medium">{res.name}</span>
                      <span className={res.status === "sent" ? "text-emerald-700" : res.status === "skipped" ? "text-amber-700" : "text-red-600"}>
                        {res.status === "sent" ? "Enviado" : res.status === "skipped" ? `Ignorado (${res.reason})` : `Falhou (${res.reason})`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </form>
          )}
        </details>
      )}

      {canManage && (
        <details className={panelClass}>
          <summary className={summaryClass}><Megaphone size={16} className="text-emerald-600" /> Mencionar todos (@todos)</summary>
          <form className="mt-3 space-y-2" onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const data = await apiFetch(`${root}/announce`, {
                method: "POST",
                body: JSON.stringify({ text: tagAllText, mentionAll: true, visibleTags }),
              });
              if (!data?.success) throw new Error(data?.error || "Não foi possível mencionar todos.");
              setTagAllText("");
              toast.success(`Aviso enviado com menção a ${data.mentioned ?? "todos os"} membros!`);
            });
          }}>
            <p className="text-xs text-slate-600">Envia o aviso mencionando todos os membros do grupo (limite recomendado: 1 aviso a cada 10 min).</p>
            <textarea className={textareaClass} maxLength={4096} value={tagAllText} disabled={busy}
              placeholder={`Aviso importante para ${groupName}…`}
              onChange={(e) => setTagAllText(e.target.value)} />
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={visibleTags}
                onChange={(e) => setVisibleTags(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Mostrar @números no rodapé (garante notificação em todos os telemóveis)
            </label>
            <Button type="submit" size="sm" disabled={busy || !tagAllText.trim()}>Enviar com @todos</Button>
          </form>
        </details>
      )}

      {canManage && (
        <details className={panelClass} onToggle={(e) => setKeywordsOpen((e.currentTarget as HTMLDetailsElement).open)}>
          <summary className={summaryClass}><MessageSquareReply size={16} className="text-emerald-600" /> Respostas por palavra-chave</summary>
          <div className="mt-3 space-y-3">
            <form className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3" onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const data = await apiFetch(`${root}/keywords`, {
                  method: "POST",
                  body: JSON.stringify({ keyword, reply_text: replyText, reply_mode: replyMode }),
                });
                if (!data?.success) throw new Error(data?.error || "Erro ao criar regra.");
                setKeyword("");
                setReplyText("");
                toast.success("Regra de palavra-chave adicionada.");
                await loadKeywords();
              });
            }}>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input placeholder="Palavra-chave (ex.: preço)" maxLength={120} value={keyword} disabled={busy}
                  onChange={(e) => setKeyword(e.target.value)} />
                <select className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm" value={replyMode} disabled={busy}
                  onChange={(e) => setReplyMode(e.target.value as "group" | "private")}>
                  <option value="group">Responder no grupo</option>
                  <option value="private">Responder no privado (DM)</option>
                </select>
              </div>
              <textarea className={`${textareaClass} bg-white`} maxLength={2000} value={replyText} disabled={busy}
                placeholder="Resposta automática…" onChange={(e) => setReplyText(e.target.value)} />
              <Button type="submit" size="sm" disabled={busy || !keyword.trim() || !replyText.trim()}>Adicionar regra</Button>
            </form>
            {rules.length === 0 ? (
              <p className="text-sm text-slate-500">Ainda não tens palavras-chave configuradas neste grupo.</p>
            ) : (
              <ul className="space-y-2">
                {rules.map((rule) => (
                  <li key={rule.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">
                        {rule.keyword} <span className="text-xs font-normal text-slate-500">· {rule.reply_mode === "private" ? "Privado (DM)" : "No grupo"}</span>
                      </p>
                      <p className="truncate text-slate-600">{rule.reply_text}</p>
                    </div>
                    <Button size="icon" variant="ghost" disabled={busy} aria-label={`Remover ${rule.keyword}`}
                      onClick={() => void run(async () => {
                        await apiFetch(`${root}/keywords/${encodeURIComponent(rule.id)}`, { method: "DELETE" });
                        setRules((prev) => prev.filter((item) => item.id !== rule.id));
                        toast.success("Regra removida.");
                      })}>
                      <Trash2 size={15} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      )}

      {canManage && (
        <details className={panelClass}>
          <summary className={summaryClass}><Gift size={16} className="text-emerald-600" /> Sorteio rápido</summary>
          <div className="mt-3 space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-sm">Número de vencedores
                <Input type="number" min={1} max={20} className="mt-1" value={raffleCount} disabled={busy}
                  onChange={(e) => setRaffleCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
              </label>
              <label className="block text-sm">Prémio (opcional)
                <Input className="mt-1" maxLength={180} value={rafflePrize} disabled={busy}
                  placeholder="Ex.: Cupão de 500 MT" onChange={(e) => setRafflePrize(e.target.value)} />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-emerald-600" checked={excludeAdmins} disabled={busy}
                onChange={(e) => setExcludeAdmins(e.target.checked)} />
              Excluir administradores do sorteio
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => {
                const data = await apiFetch(`${root}/raffle`, {
                  method: "POST",
                  body: JSON.stringify({ count: raffleCount, excludeSelf: true, excludeAdmins, announce: false }),
                });
                if (!data?.success) throw new Error(data?.error || "Não foi possível sortear.");
                setWinners(data.winners ?? []);
              })}>Sortear agora</Button>
              {winners.length > 0 && (
                <Button size="sm" disabled={busy} onClick={() => void run(async () => {
                  const data = await apiFetch(`${root}/raffle`, {
                    method: "POST",
                    body: JSON.stringify({ winners, prize: rafflePrize, announce: true }),
                  });
                  if (!data?.success) throw new Error(data?.error || "Erro ao anunciar vencedores.");
                  toast.success("Vencedor(es) anunciados no grupo!");
                })}>Anunciar vencedor(es) no grupo</Button>
              )}
            </div>
            {winners.length > 0 && (
              <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                <p className="font-semibold">Pré-visualização do sorteio:</p>
                <p className="mt-1">{winners.map((id) => memberLabel(id) || `+${id.split("@")[0]}`).join(", ")}</p>
              </div>
            )}
          </div>
        </details>
      )}

      {canManage && (
        <details className={panelClass} onToggle={(e) => setSettingsOpen((e.currentTarget as HTMLDetailsElement).open)}>
          <summary className={summaryClass}><Bell size={16} className="text-emerald-600" /> Despedida e resumo diário</summary>
          <form className="mt-3 space-y-4" onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const data = await apiFetch(`${root}/growth`, {
                method: "PUT",
                body: JSON.stringify({
                  goodbye_enabled: goodbyeEnabled,
                  goodbye_msg: goodbyeMsg,
                  summary_enabled: summaryEnabled,
                  summary_hour: summaryHour,
                  summary_phone: summaryPhone || null,
                }),
              });
              if (!data?.success) throw new Error(data?.error || "Erro ao guardar definições.");
              toast.success("Definições de despedida e resumo guardadas.");
            });
          }}>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="accent-emerald-600" checked={goodbyeEnabled} disabled={busy}
                  onChange={(e) => setGoodbyeEnabled(e.target.checked)} />
                Enviar mensagem de despedida quando alguém sai
              </label>
              <textarea className={textareaClass} maxLength={800} value={goodbyeMsg} disabled={busy}
                placeholder="Até breve, {user}! Obrigado por teres feito parte do grupo."
                onChange={(e) => setGoodbyeMsg(e.target.value)} />
              <p className="text-xs text-slate-500">Usa {"{user}"} para mencionar o membro.</p>
            </div>
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="accent-emerald-600" checked={summaryEnabled} disabled={busy}
                  onChange={(e) => setSummaryEnabled(e.target.checked)} />
                Receber resumo diário no meu WhatsApp (Maputo)
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-sm">Hora do envio (0–23h)
                  <Input type="number" min={0} max={23} className="mt-1" value={summaryHour} disabled={busy}
                    onChange={(e) => setSummaryHour(Math.max(0, Math.min(23, Number(e.target.value) || 0)))} />
                </label>
                <label className="block text-sm">Número WhatsApp (opcional)
                  <Input className="mt-1" placeholder="Ex.: 258841234567" value={summaryPhone} disabled={busy}
                    onChange={(e) => setSummaryPhone(e.target.value)} />
                </label>
              </div>
            </div>
            <Button type="submit" size="sm" disabled={busy}>Guardar definições</Button>
          </form>
        </details>
      )}

      <details className={panelClass} onToggle={(e) => setTopOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary className={summaryClass}><Award size={16} className="text-emerald-600" /> Membros mais ativos (VIPs)</summary>
        <div className="mt-3">
          {topMembers.length === 0 ? (
            <p className="text-sm text-slate-500 flex items-center gap-2"><Users size={15} /> Ainda sem mensagens contabilizadas neste grupo.</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {topMembers.map((member, index) => (
                <li key={member.participant_jid} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                  <span><strong>#{index + 1}</strong> {memberLabel(member.participant_jid) || `+${member.participant_jid.split("@")[0]}`}</span>
                  <span className="font-semibold text-emerald-700">{member.message_count} msg</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </details>
    </div>
  );
}
