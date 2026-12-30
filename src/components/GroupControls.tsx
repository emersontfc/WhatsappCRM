import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, CalendarClock, Link2, Lock, LockOpen, Plus, Repeat, Send, Settings, Trash2, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { GroupProofSettings } from "./GroupProofSettings";

export interface EditableGroup {
  id: string;
  subject: string;
  desc?: string;
  announce?: boolean;
  restrict?: boolean;
  joinApprovalMode?: boolean;
}

export interface GroupPermissions { manage: boolean; post: boolean; selfId: string }
type PromotionProduct = { id: string; name: string; price: number; currency?: string };
type ScheduledPromotion = {
  id: string;
  message: string;
  scheduled_at: string;
  status: string;
  repeat_days: number;
  repeat_weekdays?: number[] | null;
  repeat_zone?: string | null;
  error?: string | null;
};
type RecurrencePreset = "once" | "daily" | "weekdays" | "weekly" | "custom_days" | "interval";
const WEEKDAYS: Array<[number, string]> = [
  [1, "Seg"], [2, "Ter"], [3, "Qua"], [4, "Qui"], [5, "Sex"], [6, "Sáb"], [0, "Dom"]
];
function defaultMaputoDateTime() {
  const target = new Date(Date.now() + 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Africa/Maputo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(target);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
function formatRecurrence(item: ScheduledPromotion) {
  if (Array.isArray(item.repeat_weekdays) && item.repeat_weekdays.length > 0) {
    const sorted = [...item.repeat_weekdays].sort((a, b) => a - b);
    if (sorted.join(",") === "1,2,3,4,5") return "Dias úteis (Seg–Sex)";
    return sorted.map((day) => WEEKDAYS.find(([id]) => id === day)?.[1] ?? "").filter(Boolean).join(", ");
  }
  if (item.repeat_days === 1) return "Diário";
  if (item.repeat_days === 7) return "Semanal";
  if (item.repeat_days > 1) return `A cada ${item.repeat_days} dias`;
  return "Uma vez";
}

const options = [
  ["restrict", "Só administradores podem editar o grupo"],
  ["joinApprovalMode", "Exigir aprovação para novos membros"]
] as const;
const panelClass = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const summaryClass = "flex cursor-pointer items-center gap-2 font-semibold text-slate-900";
const textareaClass = "min-h-20 w-full rounded-xl border border-slate-200 p-3 text-sm focus-visible:outline-emerald-500";

export function GroupControls({ group, permissions, refresh, onPostingModeChange }: {
  group: EditableGroup;
  permissions: GroupPermissions;
  refresh: () => Promise<void>;
  onPostingModeChange?: (announce: boolean) => void;
}) {
  const root = `/api/whatsapp/groups/${encodeURIComponent(group.id)}`;
  const [pending, setPending] = useState(false);
  const [name, setName] = useState(group.subject);
  const [description, setDescription] = useState(group.desc ?? "");
  const [announcement, setAnnouncement] = useState("");
  const [announceMentionAll, setAnnounceMentionAll] = useState(false);
  const [publicationKind, setPublicationKind] = useState<"announcement" | "promotion">("announcement");
  const [productId, setProductId] = useState("");
  const [products, setProducts] = useState<PromotionProduct[]>([]);
  const [productState, setProductState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [inviteUrl, setInviteUrl] = useState("");
  const [resetting, setResetting] = useState(false);
  const [requests, setRequests] = useState<string[] | null>(null);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollMulti, setPollMulti] = useState(false);
  const [pollSelectable, setPollSelectable] = useState(2);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduledPromos, setScheduledPromos] = useState<ScheduledPromotion[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleText, setScheduleText] = useState("");
  const [scheduleProductId, setScheduleProductId] = useState("");
  const [scheduleDateTime, setScheduleDateTime] = useState(defaultMaputoDateTime);
  const [recurrencePreset, setRecurrencePreset] = useState<RecurrencePreset>("weekly");
  const [customWeekdays, setCustomWeekdays] = useState<number[]>([1, 3, 5]);
  const [intervalDays, setIntervalDays] = useState(3);
  const [weekdaysSupported, setWeekdaysSupported] = useState(true);

  async function loadScheduledPromotions(signal?: AbortSignal) {
    setScheduleLoading(true);
    try {
      const data = await apiFetch(root + "/scheduled-promotions", { signal });
      if (signal?.aborted) return;
      if (data?.success && Array.isArray(data.items)) {
        setScheduledPromos(data.items);
        if (typeof data.weekdaysSupported === "boolean") setWeekdaysSupported(data.weekdaysSupported);
      }
    } catch {
      if (!signal?.aborted) toast.error("Não foi possível carregar as promoções agendadas.");
    } finally {
      if (!signal?.aborted) setScheduleLoading(false);
    }
  }

  useEffect(() => {
    if (!scheduleOpen || !permissions.post) return;
    const controller = new AbortController();
    void loadScheduledPromotions(controller.signal);
    return () => controller.abort();
  }, [scheduleOpen, permissions.post, root]);

  useEffect(() => {
    if ((publicationKind !== "promotion" && !scheduleOpen) || !permissions.post) return;
    const controller = new AbortController();
    setProductState("loading");
    void apiFetch(root + "/promotion-products", { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      if (!data?.success || !Array.isArray(data.products)) throw new Error("Catálogo indisponível.");
      setProducts(data.products);
      setProductId((selected) => data.products.some((product: PromotionProduct) => product.id === selected) ? selected : "");
      setProductState("ready");
    }).catch(() => {
      if (!controller.signal.aborted) {
        setProducts([]);
        setProductId("");
        setProductState("unavailable");
      }
    });
    return () => controller.abort();
  }, [permissions.post, publicationKind, scheduleOpen, root]);

  async function request(path: string, method = "GET", body?: unknown) {
    const data = await apiFetch(root + path, { method, body: JSON.stringify(body) });
    if (data?.success !== true) throw new Error(data?.error || "Não foi possível concluir a operação.");
    return data;
  }

  async function run(operation: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    try {
      await operation();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir a operação.");
    } finally {
      setPending(false);
    }
  }

  async function showInvite(reset: boolean) {
    if (reset) setInviteUrl("");
    const { url } = await request(reset ? "/invite/reset" : "/invite", reset ? "POST" : "GET");
    if (typeof url !== "string" || !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+$/.test(url)) {
      throw new Error("Link de convite indisponível.");
    }
    setInviteUrl(url);
    setResetting(false);
    if (reset) toast.success("Novo link criado. O convite anterior foi revogado.");
  }

  const isPromotion = publicationKind === "promotion";
  const selectedProduct = products.find((product) => product.id === productId);
  const postingLabel = group.announce ? "Só administradores podem escrever" : "Todos os membros podem escrever";
  const PostingIcon = group.announce ? Lock : LockOpen;
  return <div className="space-y-3">
    <section className={`${panelClass} flex flex-wrap items-center justify-between gap-3`} aria-label="Escrita no grupo">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><PostingIcon size={16} className="text-emerald-600" /> {group.announce ? "Grupo fechado" : "Grupo aberto"}</h3>
        <p className="mt-1 text-sm text-slate-600">{postingLabel}.</p>
      </div>
      {permissions.manage && <Button variant="outline" disabled={pending} onClick={() => void run(async () => {
        const value = !group.announce;
        try {
          const data = await request("/settings", "PATCH", { field: "announce", value });
          if (data.announce !== value) throw new Error("O WhatsApp ainda não confirmou quem pode escrever.");
          onPostingModeChange?.(data.announce);
          toast.success(value ? "Grupo fechado. Só administradores podem escrever." : "Grupo aberto. Todos os membros podem escrever.");
        } finally {
          await refresh();
        }
      })}>{group.announce ? "Abrir grupo" : "Fechar grupo"}</Button>}
    </section>

    <section className={panelClass} aria-label="Publicar no grupo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold"><Send size={16} className="text-emerald-600" /> Publicar no grupo</h3>
        {permissions.post && <Link className="flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:underline"
          to={`/schedule?new=group&group=${encodeURIComponent(group.id)}`}><CalendarClock size={16} /> Agendar anúncio</Link>}
      </div>
      {permissions.post ? <form className="mt-3 space-y-2" onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          const result = await request(isPromotion ? "/promotions" : "/announce", "POST", {
            text: announcement,
            ...(isPromotion ? { productId: selectedProduct?.id } : { mentionAll: announceMentionAll, visibleTags: announceMentionAll })
          });
          if (result.status !== "sent") throw new Error("Envio por confirmar. Consulta o grupo antes de repetir.");
          setAnnouncement("");
          setProductId("");
          setAnnounceMentionAll(false);
          toast.success(`${isPromotion ? "Promoção aceite" : announceMentionAll ? `Anúncio com @todos (${result.mentioned ?? ""}) aceite` : "Anúncio aceite"} pelo WhatsApp em ${group.subject}.`);
        });
      }}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de publicação">
          <Button size="sm" variant={isPromotion ? "outline" : "primary"} aria-pressed={!isPromotion} disabled={pending}
            onClick={() => setPublicationKind("announcement")}>Anúncio</Button>
          <Button size="sm" variant={isPromotion ? "primary" : "outline"} aria-pressed={isPromotion} disabled={pending}
            onClick={() => setPublicationKind("promotion")}>Promoção</Button>
        </div>
        {isPromotion && <div className="space-y-2">
          <label className="block text-sm">Produto do catálogo (opcional)
            <select className="mt-1 block min-h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              value={productId} disabled={pending || productState !== "ready"}
              onChange={(event) => setProductId(event.target.value)}>
              <option value="">Só texto</option>
              {products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.price} {product.currency || "MT"}</option>)}
            </select>
          </label>
          {productState === "loading" && <p role="status" className="text-sm text-slate-600">A carregar o catálogo…</p>}
          {productState === "unavailable" && <p className="text-sm text-slate-600">Catálogo indisponível. Podes publicar uma promoção em texto.</p>}
        </div>}
        <label className="block text-sm">{isPromotion ? "Texto da promoção" : "Texto do anúncio"}
          <textarea className={textareaClass} maxLength={isPromotion ? 3800 : 4096} value={announcement} disabled={pending}
            onChange={(event) => setAnnouncement(event.target.value)} />
        </label>
        {!isPromotion && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={announceMentionAll}
              disabled={pending}
              onChange={(e) => setAnnounceMentionAll(e.target.checked)}
              className="h-4 w-4 rounded accent-emerald-600"
            />
            Mencionar todos os membros (@todos)
          </label>
        )}
        <Button type="submit" disabled={pending || (!announcement.trim() && !(isPromotion && selectedProduct))}>
          {isPromotion ? "Publicar promoção" : "Publicar agora"}
        </Button>
      </form> : <p className="mt-2 text-sm text-slate-600">A conta ligada não pode publicar neste grupo.</p>}
    </section>

    {permissions.post && <details className={panelClass}>
      <summary className={summaryClass}><BarChart3 size={16} className="text-emerald-600" /> Criar votação no grupo</summary>
      <form className="mt-3 space-y-3" onSubmit={(event) => {
        event.preventDefault();
        const cleaned = pollOptions.map((item) => item.trim()).filter(Boolean);
        const selectableCount = pollMulti ? Math.min(Math.max(2, pollSelectable), cleaned.length) : 1;
        void run(async () => {
          const result = await request("/polls", "POST", {
            name: pollQuestion.trim(),
            options: cleaned,
            selectableCount,
          });
          if (result.status !== "sent") throw new Error("Votação por confirmar. Consulta o grupo antes de repetir.");
          setPollQuestion("");
          setPollOptions(["", ""]);
          setPollMulti(false);
          setPollSelectable(2);
          toast.success(`Votação enviada para ${group.subject}.`);
        });
      }}>
        <label className="block text-sm">Pergunta da votação
          <Input className="mt-1" maxLength={255} disabled={pending} value={pollQuestion}
            placeholder="Ex.: Qual produto queres ver em promoção amanhã?"
            onChange={(event) => setPollQuestion(event.target.value)} />
        </label>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">Opções ({pollOptions.length}/12)</span>
            {pollOptions.length < 12 && <Button type="button" size="sm" variant="outline" className="gap-1" disabled={pending}
              onClick={() => setPollOptions((items) => [...items, ""])}>
              <Plus size={14} /> Adicionar opção
            </Button>}
          </div>
          {pollOptions.map((option, index) => <div key={index} className="flex items-center gap-2">
            <Input aria-label={`Opção ${index + 1}`} maxLength={100} disabled={pending} value={option}
              placeholder={`Opção ${index + 1}`}
              onChange={(event) => setPollOptions((items) => items.map((val, idx) => idx === index ? event.target.value : val))} />
            {pollOptions.length > 2 && <Button type="button" size="icon" variant="ghost" disabled={pending}
              aria-label={`Remover opção ${index + 1}`}
              onClick={() => setPollOptions((items) => items.filter((_, idx) => idx !== index))}>
              <Trash2 size={15} />
            </Button>}
          </div>)}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" className="accent-emerald-600" checked={pollMulti} disabled={pending}
              onChange={(event) => setPollMulti(event.target.checked)} />
            Permitir várias escolhas
          </label>
          {pollMulti && <label className="flex items-center gap-2">
            Máximo de escolhas:
            <select className="rounded-lg border border-slate-200 px-2 py-1 text-sm" value={pollSelectable} disabled={pending}
              onChange={(event) => setPollSelectable(Number(event.target.value))}>
              {Array.from({ length: Math.max(1, pollOptions.length - 1) }, (_, idx) => idx + 2).map((count) =>
                <option key={count} value={count}>{count}</option>)}
            </select>
          </label>}
        </div>
        <Button type="submit" disabled={pending || !pollQuestion.trim() || pollOptions.map((item) => item.trim()).filter(Boolean).length < 2}>
          Enviar votação
        </Button>
      </form>
    </details>}

    {permissions.post && <details className={panelClass} onToggle={(event) => setScheduleOpen((event.currentTarget as HTMLDetailsElement).open)}>
      <summary className={summaryClass}><Repeat size={16} className="text-emerald-600" /> Promoções agendadas e recorrentes</summary>
      <div className="mt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-slate-600">Agenda envios automáticos no fuso horário de Maputo (CAT).</p>
          <Link className="font-semibold text-emerald-700 hover:underline"
            to={`/schedule?new=group&group=${encodeURIComponent(group.id)}`}>Abrir na Agenda</Link>
        </div>

        <form className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3" onSubmit={(event) => {
          event.preventDefault();
          const scheduledIso = `${scheduleDateTime}:00+02:00`;
          const repeat_days = recurrencePreset === "daily" ? 1
            : recurrencePreset === "weekly" ? 7
            : recurrencePreset === "interval" ? intervalDays
            : 0;
          const repeat_weekdays = recurrencePreset === "weekdays" ? [1, 2, 3, 4, 5]
            : recurrencePreset === "custom_days" ? customWeekdays
            : undefined;
          void run(async () => {
            await request("/scheduled-promotions", "POST", {
              text: scheduleText,
              productId: scheduleProductId || undefined,
              scheduled_at: scheduledIso,
              repeat_days,
              repeat_zone: "Africa/Maputo",
              ...(repeat_weekdays ? { repeat_weekdays } : {}),
            });
            setScheduleText("");
            setScheduleProductId("");
            setScheduleDateTime(defaultMaputoDateTime());
            toast.success("Promoção agendada com sucesso.");
            await loadScheduledPromotions();
          });
        }}>
          <h4 className="text-sm font-semibold text-slate-900">Agendar promoção recorrente</h4>
          <label className="block text-sm">Produto do catálogo (opcional)
            <select className="mt-1 block min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
              value={scheduleProductId} disabled={pending || productState !== "ready"}
              onChange={(event) => setScheduleProductId(event.target.value)}>
              <option value="">Só texto</option>
              {products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.price} {product.currency || "MT"}</option>)}
            </select>
          </label>
          <label className="block text-sm">Texto da promoção
            <textarea className={`${textareaClass} mt-1 bg-white`} maxLength={3800} value={scheduleText} disabled={pending}
              placeholder="Ex.: Promoção especial válida hoje. Responde aqui para encomendar!"
              onChange={(event) => setScheduleText(event.target.value)} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">Primeiro envio (Maputo)
              <Input type="datetime-local" className="mt-1 bg-white" value={scheduleDateTime} disabled={pending}
                onChange={(event) => setScheduleDateTime(event.target.value)} />
            </label>
            <label className="block text-sm">Repetição
              <select className="mt-1 block min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                value={recurrencePreset} disabled={pending}
                onChange={(event) => setRecurrencePreset(event.target.value as RecurrencePreset)}>
                <option value="once">Uma vez</option>
                <option value="daily">Todos os dias</option>
                <option value="weekly">Semanal</option>
                <option value="weekdays">Dias úteis (Seg–Sex)</option>
                <option value="custom_days">Dias específicos da semana</option>
                <option value="interval">A cada N dias</option>
              </select>
            </label>
          </div>
          {!weekdaysSupported && (recurrencePreset === "weekdays" || recurrencePreset === "custom_days" || recurrencePreset === "interval") &&
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
              Para usar dias da semana ou intervalos personalizados, aplica primeiro a migração 47 no Supabase.
            </p>}
          {recurrencePreset === "custom_days" && <div className="flex flex-wrap gap-2" role="group" aria-label="Dias da semana">
            {WEEKDAYS.map(([id, label]) => {
              const active = customWeekdays.includes(id);
              return <button key={id} type="button" disabled={pending} aria-pressed={active}
                onClick={() => setCustomWeekdays((days) => days.includes(id) ? days.filter((d) => d !== id) : [...days, id])}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${active ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
                {label}
              </button>;
            })}
          </div>}
          {recurrencePreset === "interval" && <label className="flex items-center gap-2 text-sm">
            Repetir a cada
            <Input type="number" min={1} max={90} className="w-20 bg-white" value={intervalDays} disabled={pending}
              onChange={(event) => setIntervalDays(Math.max(1, Math.min(90, Number(event.target.value) || 1)))} />
            dias
          </label>}
          <Button type="submit" size="sm" disabled={pending || !scheduleDateTime || (!scheduleText.trim() && !scheduleProductId) || (recurrencePreset === "custom_days" && customWeekdays.length === 0)}>
            Agendar promoção
          </Button>
        </form>

        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-slate-900">Agendadas neste grupo</h4>
          {scheduleLoading && <p role="status" className="text-sm text-slate-500">A carregar promoções…</p>}
          {!scheduleLoading && scheduledPromos.filter((item) => item.status === "pending" || item.status === "processing").length === 0 &&
            <p className="text-sm text-slate-500">Ainda não tens promoções pendentes para este grupo.</p>}
          <ul className="space-y-2">
            {scheduledPromos.filter((item) => item.status === "pending" || item.status === "processing").map((item) =>
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 whitespace-pre-wrap break-words text-slate-900">{item.message}</p>
                  <p className="mt-1 text-xs text-slate-600">
                    {new Date(item.scheduled_at).toLocaleString("pt-MZ", { timeZone: "Africa/Maputo" })} · {formatRecurrence(item)}
                    {item.status === "processing" ? " · A enviar…" : ""}
                  </p>
                </div>
                {item.status === "pending" && <Button size="sm" variant="outline" disabled={pending}
                  onClick={() => void run(async () => {
                    await request(`/scheduled-promotions/${encodeURIComponent(item.id)}`, "DELETE");
                    toast.success("Promoção agendada cancelada.");
                    await loadScheduledPromotions();
                  })}>Cancelar</Button>}
              </li>)}
          </ul>
        </div>
      </div>
    </details>}

    {permissions.manage && <GroupProofSettings key={group.id} jid={group.id} />}
    {permissions.manage && <div className="grid items-start gap-3 xl:grid-cols-2">
      <details className={panelClass}>
        <summary className={summaryClass}><Settings size={16} className="text-emerald-600" /> Definições do grupo</summary>
        <div className="mt-4 space-y-4">
          <form className="space-y-2" onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await request("/subject", "POST", { subject: name });
              toast.success("Nome atualizado no WhatsApp.");
              await refresh();
            });
          }}>
            <label className="block text-sm">Nome do grupo
              <Input className="mt-1" value={name} maxLength={100} disabled={pending} onChange={(event) => setName(event.target.value)} />
            </label>
            <Button size="sm" type="submit" disabled={pending || !name.trim() || name.trim() === group.subject}>Guardar nome</Button>
          </form>
          <form className="space-y-2" onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await request("/settings", "PATCH", { field: "description", value: description });
              toast.success("Descrição atualizada no WhatsApp.");
              await refresh();
            });
          }}>
            <label className="block text-sm">Descrição do grupo
              <textarea className={`${textareaClass} mt-1`} value={description} maxLength={2048} disabled={pending}
                onChange={(event) => setDescription(event.target.value)} />
            </label>
            <Button size="sm" type="submit" disabled={pending || description.trim() === (group.desc ?? "")}>Guardar descrição</Button>
          </form>
          <fieldset className="grid gap-3 border-t border-slate-100 pt-3" disabled={pending}>
            {options.map(([field, label]) => <label key={field} className="flex items-start gap-2 text-sm">
              <input className="mt-1 accent-emerald-600" type="checkbox" checked={Boolean(group[field])}
                onChange={(event) => {
                  const value = event.target.checked;
                  void run(async () => {
                    await request("/settings", "PATCH", { field, value });
                    toast.success("Permissão atualizada no WhatsApp.");
                    await refresh();
                  });
                }} />{label}
            </label>)}
          </fieldset>
        </div>
      </details>

      <details className={panelClass}>
        <summary className={summaryClass}><Link2 size={16} className="text-emerald-600" /> Convites e pedidos de entrada</summary>
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => void run(() => showInvite(false))}>Mostrar link</Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => setResetting(true)}>Gerar novo link</Button>
          </div>
          {inviteUrl && <div className="flex flex-col gap-2 sm:flex-row">
            <Input aria-label="Link de convite" readOnly value={inviteUrl} onFocus={(event) => event.target.select()} />
            <Button variant="outline" onClick={() => void run(async () => {
              await navigator.clipboard.writeText(inviteUrl);
              toast.success("Link copiado.");
            })}>Copiar</Button>
          </div>}
          {resetting && <div role="group" aria-label="Confirmar revogação do convite" className="rounded-xl bg-amber-50 p-3 text-sm">
            <p>O link anterior deixa de funcionar.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setResetting(false)}>Cancelar</Button>
              <Button size="sm" variant="danger" disabled={pending} onClick={() => void run(() => showInvite(true))}>Revogar e gerar link</Button>
            </div>
          </div>}
          <div className="border-t border-slate-100 pt-3">
            <Button size="sm" variant="outline" className="gap-2" disabled={pending} onClick={() => void run(async () => {
              const data = await request("/requests");
              if (!Array.isArray(data.participants)) throw new Error("Pedidos indisponíveis.");
              setRequests(data.participants);
            })}><UserCheck size={14} /> {requests === null ? "Consultar pedidos" : "Atualizar pedidos"}</Button>
            {requests?.length === 0 && <p className="mt-2 text-sm text-slate-600">Sem pedidos pendentes.</p>}
            {requests && requests.length > 0 && <ul className="mt-2 space-y-2" aria-label="Pedidos pendentes">
              {requests.map((participant) => <li key={participant} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2 text-sm">
                <span className="mr-auto">{participant.endsWith("@lid") ? `ID ${participant.split("@")[0]}` : `+${participant.split("@")[0]}`}</span>
                {(["approve", "reject"] as const).map((action) => <Button key={action} size="sm" variant={action === "approve" ? "primary" : "outline"}
                  disabled={pending} onClick={() => void run(async () => {
                    await request("/requests", "POST", { participant, action });
                    setRequests((items) => items?.filter((item) => item !== participant) ?? null);
                    toast.success(action === "approve" ? "Entrada aprovada." : "Pedido recusado.");
                    if (action === "approve") await refresh();
                  })}>{action === "approve" ? "Aprovar" : "Recusar"}</Button>)}
              </li>)}
            </ul>}
          </div>
        </div>
      </details>
    </div>}
  </div>;
}
