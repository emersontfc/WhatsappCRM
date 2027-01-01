import { Link } from "react-router-dom";
import { Check, Circle } from "lucide-react";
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
      sub: whatsappConnected ? "Dispositivo conectado" : "Lê o QR ou código",
      done: whatsappConnected,
      to: "/dashboard#ligar-whatsapp",
      cta: "Ligar",
    },
    {
      label: "2. Adicionar produto ou modelo",
      sub: hasProductsOrModels ? "Catálogo atualizado" : "Cria 1 item ou importa",
      done: hasProductsOrModels,
      to: "/orders?tab=products",
      cta: "Adicionar",
    },
    {
      label: "3. Enviar teste para o teu número",
      sub: hasMessages ? "Fluxo validado" : "Validar fluxo de IA",
      done: hasMessages,
      to: "/onboarding",
      cta: "Testar agora",
    },
  ];

  const completed = steps.filter((s) => s.done).length;
  if (completed === 3) return null;
  const pct = Math.round((completed / 3) * 100);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
      <div className="space-y-1">
        <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
          3 passos para começar a vender hoje
        </h2>
        <p className="text-xs sm:text-sm text-slate-500">
          Configura o teu fluxo e começa a automatizar o atendimento
        </p>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-700">
          {completed} de 3 concluídos ({pct}%)
        </p>
        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {steps.map((step) => (
          <div
            key={step.label}
            className={cn(
              "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-colors",
              step.done
                ? "border-slate-200 bg-white"
                : "border-slate-200 bg-slate-50/40"
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              {step.done ? (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shrink-0">
                  <Check size={13} strokeWidth={3} />
                </span>
              ) : (
                <Circle size={20} className="text-slate-300 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">{step.label}</p>
                <p className="text-[11px] text-slate-500 truncate">{step.sub}</p>
              </div>
            </div>
            {step.done ? (
              <span className="text-[11px] font-medium text-slate-400 shrink-0">Concluído</span>
            ) : (
              <Link
                to={step.to}
                className="rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-bold px-3 py-1.5 transition-colors shrink-0 whitespace-nowrap"
              >
                {step.cta}
              </Link>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
