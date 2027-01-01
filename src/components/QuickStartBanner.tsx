import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Rocket } from "lucide-react";
import { cn } from "../lib/utils";

interface QuickStartBannerProps {
  whatsappConnected: boolean;
  hasProductsOrModels: boolean;
  hasMessages: boolean;
}

export function QuickStartBanner({
  whatsappConnected,
  hasProductsOrModels,
  hasMessages,
}: QuickStartBannerProps) {
  const steps = [
    {
      label: "1. Ligar WhatsApp",
      done: whatsappConnected,
      to: "/dashboard#ligar-whatsapp",
    },
    {
      label: "2. Adicionar produto ou modelo",
      done: hasProductsOrModels,
      to: "/orders?tab=products",
    },
    {
      label: "3. Enviar teste para o teu número",
      done: hasMessages,
      to: "/onboarding",
    },
  ];

  const completed = steps.filter((s) => s.done).length;
  if (completed === 3) return null;
  const pct = Math.round((completed / 3) * 100);

  return (
    <div className="rounded-2xl border border-emerald-200/80 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Rocket size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              3 passos para começar a vender hoje
            </h2>
            <p className="text-xs text-slate-500">
              {completed}/3 concluídos · {pct}% pronto
            </p>
          </div>
        </div>
        <Link
          to="/onboarding"
          className="inline-flex items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 transition-colors shrink-0"
        >
          Testar agora
        </Link>
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {steps.map((step) => (
          <Link
            key={step.label}
            to={step.to}
            className={cn(
              "flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
              step.done
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-emerald-300"
            )}
          >
            {step.done ? (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            ) : (
              <Circle size={15} className="text-slate-400 shrink-0" />
            )}
            <span className="truncate">{step.label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
