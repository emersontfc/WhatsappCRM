import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ShoppingCart, Store, Users, UserPlus, Users2 } from "lucide-react";
import { cn } from "../lib/utils";
import { getStoredNiche, type CanonicalBusinessType } from "../lib/niches";

type NavGroup = "sales" | "clients";

const NAV_LABELS: Partial<
  Record<
    CanonicalBusinessType,
    { seller: string; orders: string; clientsLink: string; salesLink: string; contacts: string; leads: string }
  >
> = {
  pharmacy: {
    seller: "Farmácia",
    orders: "Medicamentos e stock",
    clientsLink: "Ir para Clientes",
    salesLink: "Ir para Farmácia",
    contacts: "Clientes",
    leads: "Pedidos",
  },
  auto: {
    seller: "Oficina",
    orders: "Peças e serviços",
    clientsLink: "Ir para Contactos",
    salesLink: "Ir para Oficina",
    contacts: "Clientes",
    leads: "Orçamentos",
  },
  clinic: {
    seller: "Clínica",
    orders: "Pagamentos e taxas",
    clientsLink: "Ir para Pacientes",
    salesLink: "Ir para Clínica",
    contacts: "Pacientes",
    leads: "Interessados",
  },
  restaurant: {
    seller: "Restaurante",
    orders: "Cardápio e pedidos",
    clientsLink: "Ir para Clientes",
    salesLink: "Ir para Restaurante",
    contacts: "Clientes",
    leads: "Pedidos",
  },
  education: {
    seller: "Escola",
    orders: "Cursos e matrículas",
    clientsLink: "Ir para Alunos",
    salesLink: "Ir para Escola",
    contacts: "Alunos",
    leads: "Interessados",
  },
  real_estate: {
    seller: "Imobiliária",
    orders: "Imóveis e reservas",
    clientsLink: "Ir para Interessados",
    salesLink: "Ir para Imobiliária",
    contacts: "Contactos",
    leads: "Interessados",
  },
  services: {
    seller: "Salão",
    orders: "Produtos e pagamentos",
    clientsLink: "Ir para Clientes",
    salesLink: "Ir para Salão",
    contacts: "Clientes",
    leads: "Interessados",
  },
};

export function SalesClientsNav({ group }: { group: NavGroup }) {
  const { pathname } = useLocation();
  const [niche, setNiche] = useState<CanonicalBusinessType>(() => getStoredNiche());

  useEffect(() => {
    const onChange = (e: Event) => {
      const next = (e as CustomEvent)?.detail;
      setNiche(next || getStoredNiche());
    };
    window.addEventListener("crm_niche_changed", onChange);
    return () => window.removeEventListener("crm_niche_changed", onChange);
  }, []);

  const labels = NAV_LABELS[niche];

  const items =
    group === "sales"
      ? [
          { label: labels?.seller || "Vendedor", to: "/seller", icon: Store },
          { label: labels?.orders || "Pedidos e catálogo", to: "/orders", icon: ShoppingCart },
          { label: "Equipa", to: "/team", icon: Users2 },
        ]
      : [
          { label: labels?.contacts || "Contactos", to: "/contacts", icon: Users },
          { label: labels?.leads || "Leads", to: "/leads", icon: UserPlus },
        ];

  const crossLink =
    group === "sales"
      ? { label: labels?.clientsLink || "Ir para Clientes", to: "/contacts", icon: Users }
      : { label: labels?.salesLink || "Ir para Vendas", to: "/orders", icon: ShoppingCart };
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
