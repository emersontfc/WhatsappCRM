import { Link, useLocation } from "react-router-dom";
import { LayoutDashboard, Menu, MessageSquare, ShoppingBag, ShoppingCart, Users2 } from "lucide-react";
import { cn } from "../lib/utils";

interface MobileAppNavProps {
  hasPosAccess: boolean;
  onOpenMenu: () => void;
}

export function MobileAppNav({ hasPosAccess, onOpenMenu }: MobileAppNavProps) {
  const location = useLocation();

  const items = [
    { name: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
    { name: "Conversas", path: "/messages", icon: MessageSquare },
    hasPosAccess
      ? { name: "PDV", path: "/pos", icon: ShoppingCart }
      : { name: "Catálogo", path: "/orders", icon: ShoppingBag },
    { name: "Grupos", path: "/groups", icon: Users2 },
  ];

  return (
    <nav
      aria-label="Navegação da app"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-[0_-4px_20px_rgba(15,23,42,0.06)] pwa-safe-bottom"
    >
      <div className="grid grid-cols-5 h-16 px-1">
        {items.map((item) => {
          const active = location.pathname === item.path;
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              to={item.path}
              className={cn(
                "flex flex-col items-center justify-center gap-1 rounded-xl mx-0.5 my-1 text-[10px] font-semibold transition-all active:scale-95",
                active
                  ? "text-emerald-700"
                  : "text-slate-500 hover:text-slate-900"
              )}
            >
              <span
                className={cn(
                  "flex items-center justify-center w-9 h-6 rounded-full transition-colors",
                  active ? "bg-emerald-100 text-emerald-700" : ""
                )}
              >
                <Icon size={18} strokeWidth={active ? 2.4 : 1.9} />
              </span>
              <span className="truncate max-w-full leading-none">{item.name}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onOpenMenu}
          className="flex flex-col items-center justify-center gap-1 rounded-xl mx-0.5 my-1 text-[10px] font-semibold text-slate-500 hover:text-slate-900 transition-all active:scale-95"
        >
          <span className="flex items-center justify-center w-9 h-6 rounded-full">
            <Menu size={18} strokeWidth={1.9} />
          </span>
          <span className="truncate max-w-full leading-none">Mais</span>
        </button>
      </div>
    </nav>
  );
}
