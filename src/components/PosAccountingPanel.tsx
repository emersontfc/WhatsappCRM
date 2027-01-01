import { useEffect, useState } from "react";
import {
  Banknote,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Plus,
  Send,
  Trash2,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/Card";

interface ShiftData {
  shift: {
    id: string;
    opening_float: number;
    opened_at: string;
  } | null;
  movements: Array<{
    id: string;
    movement_type: "supply" | "withdrawal";
    amount: number;
    description: string;
    created_at: string;
  }>;
  summary: {
    opening_float: number;
    cash_sales_total: number;
    supplies_total: number;
    withdrawals_total: number;
    expected_cash: number;
  } | null;
  migrationPending?: boolean;
}

interface ReceivableRow {
  id: string;
  customer_name: string;
  customer_phone: string | null;
  original_amount: number;
  amount_paid: number;
  balance_due: number;
  due_date: string;
  status: string;
  effective_status: string;
  notes: string | null;
}

function fmtMt(v: number) {
  return `${Number(v || 0).toLocaleString("pt-MZ", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} MT`;
}

export default function PosAccountingPanel() {
  const [tab, setTab] = useState<"shift" | "receivables">("shift");
  const [shiftData, setShiftData] = useState<ShiftData | null>(null);
  const [shiftHistory, setShiftHistory] = useState<Array<{
    id: string;
    opened_at: string;
    closed_at: string | null;
    opening_float: number;
    expected_cash: number | null;
    counted_cash: number | null;
    variance: number | null;
    closing_note: string | null;
  }>>([]);
  const [receivables, setReceivables] = useState<ReceivableRow[]>([]);
  const [recTotals, setRecTotals] = useState({ openBalance: 0, overdueCount: 0 });
  const [migrationPending, setMigrationPending] = useState(false);

  // Shift form states
  const [openingFloat, setOpeningFloat] = useState("0");
  const [movType, setMovType] = useState<"supply" | "withdrawal">("withdrawal");
  const [movAmount, setMovAmount] = useState("");
  const [movDesc, setMovDesc] = useState("");
  const [countedCash, setCountedCash] = useState("");
  const [closingNote, setClosingNote] = useState("");

  // Receivables form states
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 86_400_000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Maputo" }).format(d);
  });
  const [recNotes, setRecNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const loadAll = async () => {
    const [sh, hist, rec] = await Promise.all([
      apiFetch("/api/pos/shifts/current").catch(() => null),
      apiFetch("/api/pos/shifts/history").catch(() => null),
      apiFetch("/api/pos/receivables").catch(() => null),
    ]);
    if (sh?.success && sh.data) {
      setShiftData(sh.data);
      if (sh.data.migrationPending) setMigrationPending(true);
    }
    if (hist?.success && Array.isArray(hist.data)) {
      setShiftHistory(hist.data);
    }
    if (rec?.success) {
      setReceivables(rec.data ?? []);
      setRecTotals(rec.totals ?? { openBalance: 0, overdueCount: 0 });
      if (rec.migrationPending) setMigrationPending(true);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleOpenShift = async () => {
    setBusy(true);
    try {
      const res = await apiFetch("/api/pos/shifts/open", {
        method: "POST",
        body: JSON.stringify({ opening_float: Number(openingFloat || 0) }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao abrir turno.");
      toast.success("Turno de caixa aberto!");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível abrir o turno.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddMovement = async () => {
    if (!movAmount || !movDesc.trim()) {
      toast.error("Preenche o montante e a descrição.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch("/api/pos/shifts/movements", {
        method: "POST",
        body: JSON.stringify({
          movement_type: movType,
          amount: Number(movAmount),
          description: movDesc.trim(),
        }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao registar movimento.");
      setMovAmount("");
      setMovDesc("");
      toast.success(movType === "supply" ? "Entrada / reforço de caixa registado!" : "Levantamento de caixa registado!");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registar movimento.");
    } finally {
      setBusy(false);
    }
  };

  const handleCloseShift = async () => {
    if (countedCash === "") {
      toast.error("Indica o saldo contado em numerário.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch("/api/pos/shifts/close", {
        method: "POST",
        body: JSON.stringify({
          counted_cash: Number(countedCash),
          closing_note: closingNote.trim() || undefined,
        }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao fechar turno.");
      const variance = Number(res.data?.variance ?? 0);
      toast.success(
        variance === 0
          ? "Turno fechado sem diferença de caixa!"
          : variance > 0
            ? `Turno fechado com sobra de ${fmtMt(variance)}.`
            : `Turno fechado com quebra de ${fmtMt(Math.abs(variance))}.`
      );
      setCountedCash("");
      setClosingNote("");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao fechar turno.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteShiftHistory = async (id: string) => {
    if (!window.confirm("Queres mesmo apagar este fecho de caixa do histórico?")) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/pos/shifts/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res?.success) throw new Error(res?.error || "Erro ao apagar fecho.");
      setShiftHistory((prev) => prev.filter((item) => item.id !== id));
      toast.success("Fecho de caixa apagado do histórico.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao apagar fecho de caixa.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateReceivable = async () => {
    if (!custName.trim() || !recAmount || !dueDate) {
      toast.error("Preenche nome, valor e data de vencimento.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch("/api/pos/receivables", {
        method: "POST",
        body: JSON.stringify({
          customer_name: custName.trim(),
          customer_phone: custPhone.trim() || undefined,
          original_amount: Number(recAmount),
          due_date: dueDate,
          notes: recNotes.trim() || undefined,
        }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao registar conta a receber.");
      setCustName("");
      setCustPhone("");
      setRecAmount("");
      setRecNotes("");
      toast.success("Conta a receber registada!");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registar conta a receber.");
    } finally {
      setBusy(false);
    }
  };

  const handlePayReceivable = async (row: ReceivableRow) => {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/pos/receivables/${encodeURIComponent(row.id)}/pay`, {
        method: "POST",
        body: JSON.stringify({ amount: row.balance_due }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao liquidar.");
      toast.success(`Conta de ${row.customer_name} liquidada!`);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registar liquidação.");
    } finally {
      setBusy(false);
    }
  };

  const handleRemindReceivable = async (row: ReceivableRow) => {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/pos/receivables/${encodeURIComponent(row.id)}/remind`, {
        method: "POST",
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao enviar lembrete.");
      toast.success(`Lembrete de vencimento enviado para ${res.sentTo}!`);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar o lembrete.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base text-slate-900 flex items-center gap-2">
            <Banknote size={18} className="text-emerald-600" />
            Tesouraria &amp; Contas a Receber
          </CardTitle>
          <CardDescription>
            Controlo de caixa (abertura, entradas, levantamentos e fecho) e contas a receber de clientes.
          </CardDescription>
        </div>
        <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-xl bg-slate-100 p-1 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab("shift")}
            className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors text-center ${
              tab === "shift" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            Turno de Caixa
          </button>
          <button
            type="button"
            onClick={() => setTab("receivables")}
            className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors text-center ${
              tab === "receivables" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            Contas a Receber ({receivables.filter((r) => r.effective_status !== "paid").length})
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {migrationPending && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            Aplica a migração <code className="font-mono font-bold">65_status_insights_and_pos_accounting.sql</code> no Supabase para ativar o registo persistente de turnos e contas a receber.
          </div>
        )}

        {tab === "shift" ? (
          !shiftData?.shift ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row items-end gap-3">
              <div className="flex-1 w-full space-y-1">
                <label className="text-xs font-semibold text-slate-600 block">
                  Saldo Inicial de Caixa (numerário na abertura, MT)
                </label>
                <Input
                  type="number"
                  min="0"
                  value={openingFloat}
                  onChange={(e) => setOpeningFloat(e.target.value)}
                  className="rounded-xl bg-white"
                />
              </div>
              <Button
                onClick={() => void handleOpenShift()}
                disabled={busy}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0"
              >
                <Unlock size={15} className="mr-1.5" />
                Abrir Turno de Caixa
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* KPI strip */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 min-w-0">
                  <p className="text-[10px] font-bold uppercase text-slate-400 truncate">Saldo Inicial</p>
                  <p className="font-black text-slate-900 mt-0.5 truncate">{fmtMt(shiftData.summary?.opening_float ?? 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 min-w-0">
                  <p className="text-[10px] font-bold uppercase text-slate-400 truncate">Vendas Numerário</p>
                  <p className="font-black text-emerald-700 mt-0.5 truncate">{fmtMt(shiftData.summary?.cash_sales_total ?? 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 min-w-0">
                  <p className="text-[10px] font-bold uppercase text-slate-400 truncate">Entradas</p>
                  <p className="font-black text-blue-700 mt-0.5 truncate">+{fmtMt(shiftData.summary?.supplies_total ?? 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 min-w-0">
                  <p className="text-[10px] font-bold uppercase text-slate-400 truncate">Levantamentos</p>
                  <p className="font-black text-rose-700 mt-0.5 truncate">-{fmtMt(shiftData.summary?.withdrawals_total ?? 0)}</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 min-w-0 col-span-2 md:col-span-1">
                  <p className="text-[10px] font-bold uppercase text-emerald-700 truncate">Saldo Esperado</p>
                  <p className="font-black text-emerald-900 mt-0.5 truncate">{fmtMt(shiftData.summary?.expected_cash ?? 0)}</p>
                </div>
              </div>

              {/* Register supply / withdrawal */}
              <div className="rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <div className="md:col-span-3 space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600">Natureza</label>
                  <select
                    value={movType}
                    onChange={(e) => setMovType(e.target.value as "supply" | "withdrawal")}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                  >
                    <option value="withdrawal">Levantamento de Caixa (Saída)</option>
                    <option value="supply">Entrada / Reforço de Caixa</option>
                  </select>
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600">Valor (MT)</label>
                  <Input
                    type="number"
                    min="0"
                    placeholder="Ex.: 500"
                    value={movAmount}
                    onChange={(e) => setMovAmount(e.target.value)}
                    className="rounded-xl"
                  />
                </div>
                <div className="md:col-span-5 space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600">Descrição / Rubrica</label>
                  <Input
                    placeholder="Ex.: Troco adicional, compra de sacos..."
                    value={movDesc}
                    onChange={(e) => setMovDesc(e.target.value)}
                    className="rounded-xl"
                  />
                </div>
                <div className="md:col-span-2">
                  <Button onClick={() => void handleAddMovement()} disabled={busy} variant="outline" className="w-full rounded-xl font-bold">
                    Registar
                  </Button>
                </div>
              </div>

              {shiftData.movements.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
                  {shiftData.movements.map((m) => (
                    <div key={m.id} className="py-2 flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-2 text-slate-700 min-w-0">
                        {m.movement_type === "supply" ? (
                          <ArrowDownCircle size={14} className="text-blue-600 shrink-0" />
                        ) : (
                          <ArrowUpCircle size={14} className="text-rose-600 shrink-0" />
                        )}
                        <span className="truncate">{m.description}</span>
                      </span>
                      <span className={`font-bold shrink-0 ${m.movement_type === "supply" ? "text-blue-700" : "text-rose-700"}`}>
                        {m.movement_type === "supply" ? "+" : "-"}{fmtMt(m.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Close Shift */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600">Saldo Contado (MT)</label>
                  <Input
                    type="number"
                    min="0"
                    placeholder="Numerário físico"
                    value={countedCash}
                    onChange={(e) => setCountedCash(e.target.value)}
                    className="rounded-xl bg-white"
                  />
                </div>
                <div className="sm:col-span-6 space-y-1">
                  <label className="text-[11px] font-semibold text-slate-600">Observação de Fecho (opcional)</label>
                  <Input
                    placeholder="Justificação de quebra/sobra se existir"
                    value={closingNote}
                    onChange={(e) => setClosingNote(e.target.value)}
                    className="rounded-xl bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Button onClick={() => void handleCloseShift()} disabled={busy} className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold">
                    <Lock size={14} className="mr-1.5" />
                    Fechar Turno
                  </Button>
                </div>
              </div>
            </div>
          )
        ) : (
          <div className="space-y-4">
            {/* Totals */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase text-slate-400">Saldo Total a Receber</p>
                <p className="text-lg font-black text-slate-900 mt-0.5">{fmtMt(recTotals.openBalance)}</p>
              </div>
              <div className={`rounded-xl border p-3 ${recTotals.overdueCount > 0 ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-slate-50"}`}>
                <p className="text-[10px] font-bold uppercase text-slate-400">Títulos Vencidos</p>
                <p className={`text-lg font-black mt-0.5 ${recTotals.overdueCount > 0 ? "text-rose-700" : "text-slate-900"}`}>
                  {recTotals.overdueCount}
                </p>
              </div>
            </div>

            {/* New Receivable */}
            <div className="rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold text-slate-600">Cliente / Entidade</label>
                <Input placeholder="Nome completo" value={custName} onChange={(e) => setCustName(e.target.value)} className="rounded-xl" />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-semibold text-slate-600">WhatsApp (opcional)</label>
                <Input placeholder="25884..." value={custPhone} onChange={(e) => setCustPhone(e.target.value)} className="rounded-xl" />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold text-slate-600">Valor (MT)</label>
                <Input type="number" min="0" placeholder="1500" value={recAmount} onChange={(e) => setRecAmount(e.target.value)} className="rounded-xl" />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-semibold text-slate-600">Vencimento</label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="rounded-xl" />
              </div>
              <div className="sm:col-span-2">
                <Button onClick={() => void handleCreateReceivable()} disabled={busy} className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                  <Plus size={14} className="mr-1" /> Registar
                </Button>
              </div>
              <div className="sm:col-span-12 space-y-1">
                <label className="text-[11px] font-semibold text-slate-600">Nota / O que o cliente deveu (opcional)</label>
                <Input
                  placeholder="Ex.: 2 sacos de arroz 25kg + 1 óleo alimentar..."
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                  className="rounded-xl"
                />
              </div>
            </div>

            {/* List */}
            {receivables.length === 0 ? (
              <p className="text-sm text-slate-500 py-2 flex items-center gap-2">
                <FileText size={16} className="text-slate-300" />
                Nenhuma conta a receber registada.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
                {receivables.map((r) => (
                  <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 flex items-center gap-2">
                        {r.customer_name}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            r.effective_status === "paid"
                              ? "bg-emerald-100 text-emerald-800"
                              : r.effective_status === "overdue"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {r.effective_status === "paid"
                            ? "Liquidado"
                            : r.effective_status === "overdue"
                              ? "Vencido"
                              : r.effective_status === "partial"
                                ? "Parcial"
                                : "Em aberto"}
                        </span>
                      </p>
                      <p className="text-slate-500 flex items-center gap-1 mt-0.5">
                        <Clock size={11} /> Vencimento: {r.due_date}
                        {r.customer_phone ? ` · ${r.customer_phone}` : ""}
                      </p>
                      {r.notes && (
                        <p className="text-[11px] text-slate-600 mt-1 bg-slate-50 border border-slate-100 rounded-lg px-2 py-1 inline-block">
                          {r.notes}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-black text-slate-900">
                        {fmtMt(r.balance_due)}
                        <span className="text-[10px] font-normal text-slate-400"> / {fmtMt(r.original_amount)}</span>
                      </span>
                      {r.effective_status !== "paid" && (
                        <>
                          {r.customer_phone && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void handleRemindReceivable(r)}
                              className="h-7 px-2 rounded-lg text-[11px]"
                              title="Enviar lembrete de vencimento no WhatsApp"
                            >
                              <Send size={12} className="mr-1" /> Lembrar
                            </Button>
                          )}
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => void handlePayReceivable(r)}
                            className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                          >
                            <CheckCircle2 size={12} className="mr-1" /> Liquidar
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Closed shifts history so user always sees where closed cash / withdrawals went */}
        {tab === "shift" && shiftHistory.length > 0 && (
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Histórico de Fechos de Caixa
            </p>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
              {shiftHistory.map((h) => {
                const variance = Number(h.variance ?? 0);
                return (
                  <div key={h.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">
                        {h.closed_at
                          ? new Date(h.closed_at).toLocaleString("pt-MZ", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "Fecho registado"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Inicial: {fmtMt(h.opening_float)} · Esperado: {fmtMt(h.expected_cash ?? 0)} · Contado: {fmtMt(h.counted_cash ?? 0)}
                      </p>
                      {h.closing_note && (
                        <p className="text-[11px] text-slate-600 mt-0.5">{h.closing_note}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          variance === 0
                            ? "bg-emerald-100 text-emerald-800"
                            : variance > 0
                              ? "bg-blue-100 text-blue-800"
                              : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {variance === 0
                          ? "Sem diferença"
                          : variance > 0
                            ? `Sobra: +${fmtMt(variance)}`
                            : `Quebra: ${fmtMt(variance)}`}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteShiftHistory(h.id)}
                        title="Apagar fecho do histórico"
                        aria-label="Apagar fecho do histórico"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
