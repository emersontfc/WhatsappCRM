import { Link, useLocation } from "react-router-dom";
import { BookOpen, Hash, MessageSquareText, Zap } from "lucide-react";
import { cn } from "../lib/utils";

export function AutomationHubNav() {
  const { pathname } = useLocation();
  const tabs = [
    { label: "Menus Numéricos", to: "/menu-builder", icon: Hash },
    { label: "Gatilhos", to: "/automations", icon: Zap },
    { label: "Respostas Rápidas", to: "/quick-replies", icon: MessageSquareText },
    { label: "Modelos", to: "/models", icon: BookOpen },
  ];

  return (
    <div className="space-y-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
        <nav
          aria-label="Hub de automações"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = pathname === tab.to;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all",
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
      </div>
      <p className="text-xs text-slate-500 px-1">
        Um <strong>gatilho</strong> dispara automaticamente um <strong>menu numérico</strong> ou resposta. Usa <strong>Modelos</strong> para começar em segundos.
      </p>
    </div>
  );
}
