import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Loader2, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { cn } from "../lib/utils";
import { Button } from "./ui/Button";

interface UpgradeConfig {
  mpesaNumber: string;
  emolaNumber: string;
  paymentHolder: string;
  mpesaHolder?: string;
  emolaHolder?: string;
}

interface PlanUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  accountId: string;
  planId: string;
  planName: string;
  monthlyPriceMt: number | null;
  discountRate: number;
  initialCycle: "monthly" | "annual";
  requestKind?: "plan" | "addon";
  addonId?: string;
  addonQuantity?: number;
  onSubmitted?: () => void;
}

export default function PlanUpgradeModal({
  open,
  onClose,
  accountId,
  planId,
  planName,
  monthlyPriceMt,
  discountRate,
  initialCycle,
  requestKind = "plan",
  addonId,
  addonQuantity = 1,
  onSubmitted,
}: PlanUpgradeModalProps) {
  const [cycle, setCycle] = useState<"monthly" | "annual">(initialCycle);
  const [provider, setProvider] = useState<"mpesa" | "emola">("mpesa");
  const [reference, setReference] = useState("");
  const [smsText, setSmsText] = useState("");
  const [config, setConfig] = useState<UpgradeConfig>({ mpesaNumber: "", emolaNumber: "", paymentHolder: "" });
  const [loadingCfg, setLoadingCfg] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setCycle(initialCycle);
  }, [initialCycle, open]);

  useEffect(() => {
    if (!open) return;
    setLoadingCfg(true);
    apiFetch("/api/plans/upgrade-config", { accountId })
      .then((res) => {
        if (res?.success && res.data) {
          setConfig({
            mpesaNumber: String(res.data.mpesaNumber || ""),
            emolaNumber: String(res.data.emolaNumber || ""),
            paymentHolder: String(res.data.paymentHolder || ""),
            mpesaHolder: String(res.data.mpesaHolder || res.data.paymentHolder || ""),
            emolaHolder: String(res.data.emolaHolder || res.data.paymentHolder || ""),
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoadingCfg(false));
  }, [open, accountId]);

  if (!open) return null;

  const isAnnual = cycle === "annual";
  const totalMt = monthlyPriceMt === null
    ? null
    : isAnnual
      ? Math.round(monthlyPriceMt * 12 * (1 - (discountRate || 0.18)))
      : Math.round(monthlyPriceMt);
  const destNumber = provider === "mpesa" ? config.mpesaNumber : config.emolaNumber;
  const discountPct = Math.round((discountRate || 0.18) * 100);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reference.trim() || !smsText.trim()) {
      toast.error("Preenche a referência e cola a SMS de confirmação.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch("/api/plans/upgrade-requests", {
        accountId,
        method: "POST",
        body: JSON.stringify({
          request_kind: requestKind,
          tier: requestKind === "plan" ? planId : undefined,
          requested_tier: planId,
          addon_id: requestKind === "addon" ? addonId : undefined,
          addon_quantity: requestKind === "addon" ? addonQuantity : undefined,
          billing_cycle: cycle,
          provider,
          payment_reference: reference.trim(),
          sms_text: smsText.trim(),
        }),
      });
      if (res?.success) {
        toast.success(res.message || "Pedido enviado com sucesso!");
        setReference("");
        setSmsText("");
        onSubmitted?.();
        onClose();
      } else {
        toast.error(res?.error || "Não foi possível enviar o pedido.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar o pedido.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{requestKind === "addon" ? `Ativar add-on: ${planName}` : `Ativar plano ${planName}`}</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Transfere via M-Pesa ou e-Mola e cola o texto da SMS (sem captura nem leitura por IA).
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 inline-flex w-full rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setCycle("monthly")}
            className={cn(
              "flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition",
              !isAnnual ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900",
            )}
          >
            Mensal (30 dias)
          </button>
          <button
            type="button"
            onClick={() => setCycle("annual")}
            className={cn(
              "flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition",
              isAnnual ? "bg-emerald-600 text-white" : "text-slate-600 hover:text-slate-900",
            )}
          >
            Anual (365 dias) −{discountPct}%
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-slate-700">
          <div className="flex items-baseline justify-between">
            <span className="font-semibold text-slate-800">Total a transferir</span>
            <span className="text-lg font-bold text-emerald-700">
              {totalMt === null ? "Sob consulta" : `${totalMt.toLocaleString("pt-MZ")} MT`}
            </span>
          </div>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setProvider("mpesa")}
              className={cn(
                "flex-1 rounded-lg border px-3 py-1.5 font-semibold transition",
                provider === "mpesa" ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700",
              )}
            >
              M-Pesa
            </button>
            <button
              type="button"
              onClick={() => setProvider("emola")}
              className={cn(
                "flex-1 rounded-lg border px-3 py-1.5 font-semibold transition",
                provider === "emola" ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700",
              )}
            >
              e-Mola
            </button>
          </div>

          {loadingCfg ? (
            <p className="mt-3 flex items-center gap-2 text-slate-500"><Loader2 size={13} className="animate-spin" /> A carregar dados de pagamento…</p>
          ) : (
            <div className="mt-3 space-y-1 text-slate-700">
              <p><strong>Número ({provider === "mpesa" ? "M-Pesa" : "e-Mola"}):</strong> {destNumber || "Não configurado — confirma com o suporte"}</p>
              <p><strong>Titular:</strong> {(provider === "mpesa" ? config.mpesaHolder : config.emolaHolder) || config.paymentHolder || "Não configurado"}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-slate-700">Referência da transação (ID da SMS)</span>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Ex: CKL9482710"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-slate-700">Texto completo da SMS de confirmação</span>
            <textarea
              rows={4}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder="Cola aqui a SMS recebida do M-Pesa ou e-Mola…"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </label>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> A enviar pedido…</>
            ) : (
              <><ShieldCheck className="mr-2 h-4 w-4" /> Submeter comprovativo SMS</>
            )}
          </Button>
        </form>

        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <KeyRound size={14} className="text-emerald-600" />
            Tens um código de 3, 7 ou 30 dias?
          </span>
          <Link to="/activate" onClick={onClose} className="font-semibold text-emerald-700 hover:underline">
            Ativar código →
          </Link>
        </div>
      </div>
    </div>
  );
}
