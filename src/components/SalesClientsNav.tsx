import { Link, useLocation } from "react-router-dom";
import { ShoppingCart, Store, Users, UserPlus, Users2 } from "lucide-react";
import { cn } from "../lib/utils";

type NavGroup = "sales" | "clients";

const SALES_ITEMS = [
  { label: "Painel da Loja", to: "/seller", icon: Store },
  { label: "Catálogo e Pedidos", to: "/orders", icon: ShoppingCart },
  { label: "Equipa e Tarefas", to: "/team", icon: Users2 },
];

const CLIENT_ITEMS = [
  { label: "Contactos", to: "/contacts", icon: Users },
  { label: "Funil de Leads", to: "/leads", icon: UserPlus },
];

export function SalesClientsNav({ group }: { group: NavGroup }) {
  const { pathname } = useLocation();
  const items = group === "sales" ? SALES_ITEMS : CLIENT_ITEMS;
  const crossLink =
    group === "sales"
      ? { label: "Ir para Clientes", to: "/contacts", icon: Users }
      : { label: "Ir para Vendas", to: "/orders", icon: ShoppingCart };
  const CrossIcon = crossLink.icon;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/90 p-1.5 shadow-xs">
      <nav aria-label={group === "sales" ? "Navegação de vendas" : "Navegação de clientes"} className="flex flex-wrap items-center gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition-all",
                active
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              )}
            >
              <Icon size={15} aria-hidden />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <Link
        to={crossLink.to}
        className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors"
      >
        <CrossIcon size={14} aria-hidden />
        <span>{crossLink.label}</span>
      </Link>
    </div>
  );
}
