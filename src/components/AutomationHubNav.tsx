import { Link, useLocation } from "react-router-dom";
import { BookOpen, Hash, Zap } from "lucide-react";
import { cn } from "../lib/utils";

export function AutomationHubNav() {
  const { pathname } = useLocation();
  const tabs = [
    { label: "Gatilhos", to: "/automations", icon: Zap },
    { label: "Menus numéricos", to: "/menu-builder", icon: Hash },
  ];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/90 p-1.5 shadow-xs">
        <nav aria-label="Navegação de automações" className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = pathname === tab.to;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition-all",
                  active
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                )}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
        <Link
          to="/models"
          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors"
        >
          <BookOpen size={14} aria-hidden="true" />
          <span>Biblioteca de Modelos</span>
        </Link>
      </div>
      <p className="text-xs text-slate-500 px-1">
        Um <strong>gatilho</strong> (ex.: palavra «oi» ou «menu») é o que dispara automaticamente um <strong>menu numérico</strong> ou resposta para o cliente.
      </p>
    </div>
  );
}
