import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Send,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { cn } from "../lib/utils";
import { usePlanAccess } from "../lib/usePlanAccess";
import PlanLockCard from "../components/PlanLockCard";

type Frequency = "weekly" | "biweekly" | "monthly" | "custom";
type SubStatus = "active" | "paused" | "completed" | "cancelled";
type CycleStatus = "pending" | "awaiting_proof" | "paid" | "overdue" | "cancelled";

interface ReminderMarker {
  kind: string;
  sent_at: string;
  manual?: boolean;
}

interface Cycle {
  id: string;
  subscription_id: string;
  due_at: string;
  amount: number;
  currency: string;
  status: CycleStatus;
  payment_reference: string | null;
  reminders_sent: ReminderMarker[];
  paid_at: string | null;
}

interface Subscription {
  id: string;
  customer_name: string;
  customer_phone: string;
  title: string;
  description: string | null;
  amount: number;
  currency: string;
  frequency: Frequency;
  custom_interval_days: number | null;
  due_time: string;
  reminder_days_before: number[];
  reminder_hour: number;
  overdue_alert_enabled: boolean;
  payment_instructions: string | null;
  next_due_at: string;
  status: SubStatus;
  last_reminded_at: string | null;
  current_cycle: Cycle | null;
  cycles: Cycle[];
}

interface FormState {
  customer_name: string;
  customer_phone: string;
  title: string;
  description: string;
  amount: string;
  currency: string;
  frequency: Frequency;
  custom_interval_days: string;
  due_date: string;
  due_time: string;
  reminder_days_text: string;
  reminder_hour: string;
  overdue_alert_enabled: boolean;
  payment_instructions: string;
}

const FREQ_LABELS: Record<Frequency, string> = {
  weekly: "Semanal",
  biweekly: "Quinzenal",
  monthly: "Mensal",
  custom: "Personalizada",
};

const SUB_STATUS_META: Record<SubStatus, { label: string; cls: string }> = {
  active: { label: "Ativa", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  paused: { label: "Pausada", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  completed: { label: "Concluída", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  cancelled: { label: "Cancelada", cls: "bg-red-50 text-red-700 border-red-200" },
};

const CYCLE_STATUS_META: Record<CycleStatus, { label: string; cls: string }> = {
  pending: { label: "Pendente", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  awaiting_proof: { label: "A aguardar SMS", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  paid: { label: "Pago", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  overdue: { label: "Em atraso", cls: "bg-red-50 text-red-700 border-red-200" },
  cancelled: { label: "Cancelado", cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

function todayMaputoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Maputo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function isoToMaputoDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Maputo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

function formatMaputo(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: "Africa/Maputo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function formatMoney(amount: number, currency: string): string {
  const n = Number(amount || 0);
  const f = Number.isInteger(n)
    ? n.toLocaleString("pt-PT")
    : n.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${f} ${currency || "MT"}`;
}

function emptyForm(): FormState {
  return {
    customer_name: "",
    customer_phone: "",
    title: "",
    description: "",
    amount: "",
    currency: "MT",
    frequency: "monthly",
    custom_interval_days: "",
    due_date: todayMaputoDate(),
    due_time: "17:00",
    reminder_days_text: "2, 0",
    reminder_hour: "9",
    overdue_alert_enabled: true,
    payment_instructions: "",
  };
}

function BillingSubscriptionsUnlocked() {
  const [items, setItems] = useState<Subscription[]>([]);
  const [whatsappConnected, setWhatsappConnected] = useState(true);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "active" | "overdue" | "paused" | "completed">("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());

  const [payModal, setPayModal] = useState<{ sub: Subscription; cycle: Cycle } | null>(null);
  const [payReference, setPayReference] = useState("");
  const [paying, setPaying] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Subscription | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/subscriptions");
      if (res?.success) {
        setItems(Array.isArray(res.data) ? res.data : []);
        setWhatsappConnected(res.whatsapp_connected !== false);
      } else {
        toast.error(res?.error || "Não foi possível carregar as cobranças.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar cobranças.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const active = items.filter((s) => s.status === "active");
    const overdue = active.filter((s) => s.current_cycle?.status === "overdue");
    const pendingTotal = active.reduce((acc, s) => acc + Number(s.current_cycle?.amount ?? s.amount ?? 0), 0);
    const paidThisMonth = items.reduce((acc, s) => {
      const now = new Date();
      const count = (s.cycles || []).filter((c) => {
        if (c.status !== "paid" || !c.paid_at) return false;
        const d = new Date(c.paid_at);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }).length;
      return acc + count;
    }, 0);
    return { activeCount: active.length, overdueCount: overdue.length, pendingTotal, paidThisMonth };
  }, [items]);

  const filtered = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "overdue") return items.filter((s) => s.status === "active" && s.current_cycle?.status === "overdue");
    return items.filter((s) => s.status === filter);
  }, [items, filter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (sub: Subscription) => {
    setEditing(sub);
    setForm({
      customer_name: sub.customer_name,
      customer_phone: sub.customer_phone,
      title: sub.title,
      description: sub.description || "",
      amount: String(sub.amount),
      currency: sub.currency || "MT",
      frequency: sub.frequency,
      custom_interval_days: sub.custom_interval_days ? String(sub.custom_interval_days) : "",
      due_date: isoToMaputoDate(sub.next_due_at),
      due_time: sub.due_time || "17:00",
      reminder_days_text: (sub.reminder_days_before || [2, 0]).join(", "),
      reminder_hour: String(sub.reminder_hour ?? 9),
      overdue_alert_enabled: sub.overdue_alert_enabled !== false,
      payment_instructions: sub.payment_instructions || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(form.amount);
    if (!form.customer_name.trim() || !form.customer_phone.trim() || !form.title.trim()) {
      toast.error("Preenche o nome, o telemóvel e o título da cobrança.");
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error("Indica um valor válido maior que zero.");
      return;
    }

    const reminderDays = Array.from(
      new Set(
        form.reminder_days_text
          .split(/[\s,;]+/)
          .filter(Boolean)
          .map((x) => Number(x))
          .filter((n) => Number.isInteger(n) && n >= 0 && n <= 60)
      )
    ).sort((a, b) => b - a);

    const payload = {
      customer_name: form.customer_name.trim(),
      customer_phone: form.customer_phone.trim(),
      title: form.title.trim(),
      description: form.description.trim() || null,
      amount: amountNum,
      currency: form.currency,
      frequency: form.frequency,
      custom_interval_days:
        form.frequency === "custom" && form.custom_interval_days.trim()
          ? Number(form.custom_interval_days)
          : null,
      next_due_at: form.due_date,
      due_time: form.due_time || "17:00",
      reminder_days_before: reminderDays.length > 0 ? reminderDays : [2, 0],
      reminder_hour: Number(form.reminder_hour),
      overdue_alert_enabled: form.overdue_alert_enabled,
      payment_instructions: form.payment_instructions.trim() || null,
    };

    setSaving(true);
    try {
      const res = await apiFetch(editing ? `/api/subscriptions/${editing.id}` : "/api/subscriptions", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      if (!res?.success) {
        toast.error(res?.error || "Não foi possível guardar.");
        return;
      }
      toast.success(editing ? "Cobrança atualizada." : "Cobrança criada!");
      setModalOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao guardar cobrança.");
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePause = async (sub: Subscription) => {
    const nextStatus: SubStatus = sub.status === "paused" ? "active" : "paused";
    setBusyId(sub.id);
    try {
      const res = await apiFetch(`/api/subscriptions/${sub.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res?.success) {
        toast.error(res?.error || "Não foi possível alterar o estado.");
        return;
      }
      toast.success(nextStatus === "paused" ? "Cobrança pausada." : "Cobrança retomada.");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao alterar o estado.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReminder = async (sub: Subscription) => {
    setBusyId(sub.id);
    try {
      const res = await apiFetch(`/api/subscriptions/${sub.id}/remind`, { method: "POST" });
      if (!res?.success) {
        toast.error(res?.error || "Não foi possível enviar o aviso.");
        return;
      }
      toast.success(`Aviso enviado para ${sub.customer_name}.`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar aviso.");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    setPaying(true);
    try {
      const res = await apiFetch(`/api/subscriptions/cycles/${payModal.cycle.id}/mark-paid`, {
        method: "POST",
        body: JSON.stringify({ payment_reference: payReference.trim() || undefined }),
      });
      if (!res?.success) {
        toast.error(res?.error || "Não foi possível registar o pagamento.");
        return;
      }
      toast.success("Pagamento marcado como pago e próximo ciclo atualizado!");
      setPayModal(null);
      setPayReference("");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registar pagamento.");
    } finally {
      setPaying(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await apiFetch(`/api/subscriptions/${deleteTarget.id}`, { method: "DELETE" });
      if (!res?.success) {
        toast.error(res?.error || "Não foi possível apagar.");
        return;
      }
      toast.success("Cobrança removida.");
      setDeleteTarget(null);
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            Alertas automáticos de mensalidades e cobranças recorrentes por WhatsApp (fuso Maputo).
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-60"
          >
            <RefreshCw size={16} className={cn(loading && "animate-spin")} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold shadow-sm hover:bg-emerald-700 transition-colors"
          >
            <Plus size={16} />
            Nova cobrança
          </button>
        </div>
      </div>

      {!whatsappConnected && (
        <div className="flex items-center gap-3 p-4 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-sm">
          <AlertTriangle size={18} className="shrink-0" />
          <span>O teu WhatsApp não está ligado. Os avisos automáticos e manuais só saem quando a sessão estiver ativa.</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wide">
            <span>Ativas</span>
            <Repeat size={16} className="text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{stats.activeCount}</p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wide">
            <span>Por receber</span>
            <Wallet size={16} className="text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(stats.pendingTotal, "MT")}</p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wide">
            <span>Em atraso</span>
            <AlertTriangle size={16} className="text-red-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-600">{stats.overdueCount}</p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wide">
            <span>Pagos este mês</span>
            <CheckCircle2 size={16} className="text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{stats.paidThisMonth}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", "Todas"],
            ["active", "Ativas"],
            ["overdue", "Em atraso"],
            ["paused", "Pausadas"],
            ["completed", "Concluídas"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              "px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors",
              filter === key
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm">
          <Loader2 size={18} className="animate-spin text-emerald-600" />
          A carregar cobranças…
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center">
          <CalendarClock size={32} className="mx-auto text-slate-300 mb-3" />
          <p className="text-sm font-semibold text-slate-700">Ainda não tens cobranças neste filtro.</p>
          <p className="text-xs text-slate-500 mt-1">Cria a primeira mensalidade ou alerta recorrente para começar.</p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
          >
            <Plus size={14} />
            Criar cobrança
          </button>
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map((sub) => {
            const subMeta = SUB_STATUS_META[sub.status] ?? SUB_STATUS_META.active;
            const cycle = sub.current_cycle;
            const cycleMeta = cycle ? CYCLE_STATUS_META[cycle.status] : null;
            const isBusy = busyId === sub.id;

            return (
              <div
                key={sub.id}
                className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 truncate">{sub.title}</h3>
                    <span className={cn("text-[11px] font-semibold px-2.5 py-0.5 rounded-full border", subMeta.cls)}>
                      {subMeta.label}
                    </span>
                    {cycleMeta && sub.status === "active" && (
                      <span className={cn("text-[11px] font-semibold px-2.5 py-0.5 rounded-full border", cycleMeta.cls)}>
                        Ciclo: {cycleMeta.label}
                      </span>
                    )}
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {FREQ_LABELS[sub.frequency]}
                      {sub.frequency === "custom" && sub.custom_interval_days ? ` (${sub.custom_interval_days}d)` : ""}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                    <span>
                      <strong className="text-slate-800">{sub.customer_name}</strong> · +{sub.customer_phone}
                    </span>
                    <span className="font-semibold text-emerald-700">{formatMoney(sub.amount, sub.currency)}</span>
                    <span>Próximo vencimento: {formatMaputo(cycle?.due_at || sub.next_due_at)}</span>
                    <span>
                      Avisos: {(sub.reminder_days_before || []).map((d) => (d === 0 ? "no dia" : `${d}d antes`)).join(", ")} às{" "}
                      {String(sub.reminder_hour ?? 9).padStart(2, "0")}h
                    </span>
                  </div>

                  {sub.last_reminded_at && (
                    <p className="text-[11px] text-slate-400">
                      Último aviso enviado em {formatMaputo(sub.last_reminded_at)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {sub.status !== "cancelled" && sub.status !== "completed" && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSendReminder(sub)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors disabled:opacity-60"
                      >
                        {isBusy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                        Enviar aviso
                      </button>

                      {cycle && cycle.status !== "paid" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setPayReference("");
                            setPayModal({ sub, cycle });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors disabled:opacity-60"
                        >
                          <CheckCircle2 size={14} />
                          Marcar pago
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTogglePause(sub)}
                        title={sub.status === "paused" ? "Retomar" : "Pausar"}
                        className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-60"
                      >
                        {sub.status === "paused" ? <Play size={15} /> : <Pause size={15} />}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openEdit(sub)}
                    title="Editar"
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-60"
                  >
                    <Pencil size={15} />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setDeleteTarget(sub)}
                    title="Apagar"
                    className="p-2 rounded-xl border border-slate-200 text-red-500 hover:bg-red-50 hover:border-red-200 transition-colors disabled:opacity-60"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white">
              <h2 className="text-lg font-bold text-slate-900">
                {editing ? "Editar cobrança" : "Nova cobrança recorrente"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Nome do cliente *</span>
                  <input
                    required
                    value={form.customer_name}
                    onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                    placeholder="Ex.: Carlos M."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">WhatsApp (MZ) *</span>
                  <input
                    required
                    value={form.customer_phone}
                    onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
                    placeholder="841234567"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Título da cobrança *</span>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex.: Mensalidade Ginásio"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>

              <div className="grid sm:grid-cols-3 gap-4">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-semibold text-slate-700">Valor *</span>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    placeholder="1500"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Moeda</span>
                  <select
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="MT">MT</option>
                    <option value="MZN">MZN</option>
                    <option value="USD">USD</option>
                    <option value="ZAR">ZAR</option>
                  </select>
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Frequência</span>
                  <select
                    value={form.frequency}
                    onChange={(e) => setForm({ ...form, frequency: e.target.value as Frequency })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="weekly">Semanal (+7 dias)</option>
                    <option value="biweekly">Quinzenal (+14 dias)</option>
                    <option value="monthly">Mensal (+1 mês)</option>
                    <option value="custom">Personalizada</option>
                  </select>
                </label>

                {form.frequency === "custom" && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-700">Intervalo em dias (opcional)</span>
                    <input
                      type="number"
                      min="1"
                      max="3650"
                      value={form.custom_interval_days}
                      onChange={(e) => setForm({ ...form, custom_interval_days: e.target.value })}
                      placeholder="Ex.: 30 (vazio = única)"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </label>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Data de vencimento *</span>
                  <input
                    required
                    type="date"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Hora limite (Maputo)</span>
                  <input
                    type="time"
                    value={form.due_time}
                    onChange={(e) => setForm({ ...form, due_time: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Avisar quantos dias antes?</span>
                  <input
                    value={form.reminder_days_text}
                    onChange={(e) => setForm({ ...form, reminder_days_text: e.target.value })}
                    placeholder="Ex.: 2, 0"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[11px] text-slate-400">0 = no próprio dia</span>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700">Hora do aviso (0–23h)</span>
                  <input
                    type="number"
                    min="0"
                    max="23"
                    value={form.reminder_hour}
                    onChange={(e) => setForm({ ...form, reminder_hour: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.overdue_alert_enabled}
                  onChange={(e) => setForm({ ...form, overdue_alert_enabled: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                Enviar 1 alerta automático se passar do vencimento
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700">Instruções de pagamento (opcional)</span>
                <textarea
                  rows={3}
                  value={form.payment_instructions}
                  onChange={(e) => setForm({ ...form, payment_instructions: e.target.value })}
                  placeholder="Deixa vazio para usar automaticamente os dados M-Pesa / e-Mola / Banco do Vendedor."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving && <Loader2 size={15} className="animate-spin" />}
                  {editing ? "Guardar alterações" : "Criar cobrança"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmPaid}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">Confirmar pagamento</h3>
            <p className="text-sm text-slate-600">
              Vais marcar <strong>{payModal.sub.title}</strong> ({formatMoney(payModal.cycle.amount, payModal.cycle.currency)}) de{" "}
              <strong>{payModal.sub.customer_name}</strong> como pago e avançar para o próximo ciclo.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">Referência SMS / comprovativo (opcional)</span>
              <input
                value={payReference}
                onChange={(e) => setPayReference(e.target.value)}
                placeholder="Ex.: BL94827XYZ"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={paying}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60"
              >
                {paying && <Loader2 size={14} className="animate-spin" />}
                Confirmar pago
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Apagar cobrança?</h3>
            <p className="text-sm text-slate-600">
              Esta ação remove <strong>{deleteTarget.title}</strong> ({deleteTarget.customer_name}) e todos os ciclos associados.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60"
              >
                {busyId === deleteTarget.id && <Loader2 size={14} className="animate-spin" />}
                Apagar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// [plan-lock:billing_subscriptions]
export default function BillingSubscriptions(props: any) {
  const { hasFeature, loading, planName } = usePlanAccess();
  if (loading) {
    return (
      <div className="flex min-h-[260px] items-center justify-center text-sm text-slate-500">
        A verificar o teu plano…
      </div>
    );
  }
  if (!hasFeature("billing_subscriptions")) {
    return (
      <PlanLockCard
        featureName="Cobranças recorrentes"
        requiredPlanName="Crescimento"
        currentPlanName={planName}
        description="Automatiza subscrições, ciclos de pagamento e lembretes para os teus clientes."
      />
    );
  }
  return <BillingSubscriptionsUnlocked {...props} />;
}
