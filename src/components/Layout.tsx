import React, { useState, useEffect } from "react";
import { PwaInstallButton } from "./PwaInstallButton";
import { MobileAppNav } from "./MobileAppNav";
import { NetworkStatusBanner } from "./NetworkStatusBanner";
import { PwaUpdateToast } from "./PwaUpdateToast";
import { OperatorPinGate } from "./OperatorPinGate";
import { PWA_START_ROUTE_KEY } from "./PwaSettingsCard";
import { CommandPalette, type CommandItem } from "./CommandPalette";
import { updateAppBadge } from "../lib/pwaBadge";
import type { User } from "@supabase/supabase-js";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { 
  LayoutDashboard, 
  Users, 
  MessageSquare, 
  Settings, 
  LogOut, 
  CreditCard,
  Zap,
  ShieldCheck,
  Menu,
  Search,
  X,
  Bot,
  Calendar as CalendarIcon,
  Package,
  Terminal,
  Rocket,
  Clock,
  Activity,
  MessageCircle,
  MessageSquareText,
  FileText,
  Users2,
  Hash,
  UserPlus,
  CalendarCheck,
  BookOpen,
  ShoppingCart,
  ShoppingBag,
  Repeat,
  Plug,
  Globe,
  AlertTriangle
} from "lucide-react";
import AgentXLogo from "./AgentXLogo";
import { supabase } from "../supabase";
import { cn } from "../lib/utils";
import { Badge } from "./ui/Badge";
import { apiFetch } from "../lib/api";
import { Button } from "./ui/Button";
import { AgentexCopilot } from "./AgentexCopilot";
import { DEFAULT_NICHE, NICHE_CONFIGS, getStoredNiche, toCanonicalNiche, type CanonicalBusinessType } from "../lib/niches";
import { usePlanAccess, broadcastPlanUpdated, type PlanFeature } from "../lib/usePlanAccess";

import { getModeLabel, isSecondaryModePath } from '../config/businessModes';
interface LayoutProps {
  children: React.ReactNode;
  user: Pick<User, "id" | "email" | "user_metadata">;
  pageTitle?: string;
}

// Lightweight module-level cache so route changes don't refetch subscription/niche every click
const LAYOUT_CACHE_TTL_MS = 60_000;
let cachedSubscription: { userId: string; plan: string; isAdmin: boolean; expiresAt: number } | null = null;
let cachedNiche: { userId: string; type: CanonicalBusinessType; expiresAt: number } | null = null;

export default function Layout({ children, user, pageTitle }: LayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { id: userId, email: userEmail = "" } = user;
  const rawName = user.user_metadata?.full_name;
  const userName = (typeof rawName === "string" && rawName.trim()) || userEmail.split("@")[0] || "Utilizador";
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [subscription, setSubscription] = useState<{ userId: string; plan: string; isAdmin: boolean } | undefined>(() =>
    cachedSubscription && cachedSubscription.userId === userId && Date.now() < cachedSubscription.expiresAt
      ? { userId: cachedSubscription.userId, plan: cachedSubscription.plan, isAdmin: cachedSubscription.isAdmin }
      : undefined
  );
  const [niche, setNiche] = useState<{ userId: string; type: CanonicalBusinessType } | undefined>(() =>
    cachedNiche && cachedNiche.userId === userId && Date.now() < cachedNiche.expiresAt
      ? { userId: cachedNiche.userId, type: cachedNiche.type }
      : undefined
  );
  const [waDisconnected, setWaDisconnected] = useState(false);
  const [waStatusLoaded, setWaStatusLoaded] = useState(false);
  const [waBannerDismissed, setWaBannerDismissed] = useState(false);
  const currentSubscription = subscription?.userId === userId ? subscription : undefined;
  const isAdmin = currentSubscription?.isAdmin ?? false;
  const userPlan = currentSubscription?.plan;
  const activeNiche = niche?.userId === userId ? niche.type : (typeof window !== "undefined" ? getStoredNiche() : DEFAULT_NICHE);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const options = { accountId: userId, signal, timeout: 15000 };
    let editedNiche = false;
    const handleNicheChange = (event: Event) => {
      const type = (event as CustomEvent<unknown>).detail;
      if (typeof type !== "string") return;
      editedNiche = true;
      const next = toCanonicalNiche(type);
      cachedNiche = { userId, type: next, expiresAt: Date.now() + LAYOUT_CACHE_TTL_MS };
      setNiche({ userId, type: next });
    };
    window.addEventListener("crm_niche_changed", handleNicheChange);

    const hasFreshNiche = Boolean(cachedNiche && cachedNiche.userId === userId && Date.now() < cachedNiche.expiresAt);
    if (!hasFreshNiche) {
      void apiFetch("/api/company/profile", options).then((response) => {
        if (!signal.aborted && !editedNiche && response?.success && response.data?.userId === userId && typeof response.data.type === "string") {
          const next = toCanonicalNiche(response.data.type);
          cachedNiche = { userId, type: next, expiresAt: Date.now() + LAYOUT_CACHE_TTL_MS };
          setNiche({ userId, type: next });
        }
      }).catch((error) => {
        if (!signal.aborted) console.warn("Não foi possível consultar o perfil da empresa.", error);
      });
    }

    const refreshSubscription = () => {
      cachedSubscription = null;
      void apiFetch("/api/ai/subscription", options).then((response) => {
        if (signal.aborted || !response?.success || response.data?.id !== userId) return;
        const { plan, subscription: details, role } = response.data;
        const rawPlan = plan || details?.plan;
        const nextSub = {
          userId,
          plan: typeof rawPlan === "string" ? rawPlan : "Free",
          isAdmin: role === "admin" || role === "superadmin"
        };
        cachedSubscription = { ...nextSub, expiresAt: Date.now() + LAYOUT_CACHE_TTL_MS };
        setSubscription(nextSub);
      }).catch((error) => {
        if (!signal.aborted) console.warn("Não foi possível consultar a subscrição.", error);
      });
    };

    const hasFreshSub = Boolean(cachedSubscription && cachedSubscription.userId === userId && Date.now() < cachedSubscription.expiresAt);
    if (!hasFreshSub) {
      refreshSubscription();
    }

    // Live sync: when admin changes plan/role/expiry in Supabase, refresh UI & menus immediately!
    const channel = supabase
      .channel(`plan-sync-${userId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "users", filter: `id=eq.${userId}` },
        () => {
          broadcastPlanUpdated();
          refreshSubscription();
        }
      )
      .subscribe();

    window.addEventListener("agentx_plan_updated", refreshSubscription);

    return () => {
      controller.abort();
      window.removeEventListener("crm_niche_changed", handleNicheChange);
      window.removeEventListener("agentx_plan_updated", refreshSubscription);
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    let active = true;
    const checkWaStatus = () => {
      if (document.visibilityState === "hidden") return;
      void apiFetch("/api/whatsapp/status", { accountId: userId, timeout: 6000 })
        .then((res) => {
          if (!active || !res?.success) return;
          const st = String(res.status || "").toLowerCase();
          const isDown = !res.connected && st !== "connecting";
          setWaDisconnected(isDown);
          setWaStatusLoaded(true);
          if (!isDown) setWaBannerDismissed(false);
        })
        .catch(() => {});
    };
    checkWaStatus();
    const timer = window.setInterval(checkWaStatus, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [userId]);

  // Close sidebar on route change (mobile)
  useEffect(() => {
    setIsSidebarOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    try {
      const rawQueue = localStorage.getItem("agentx_pos_offline_queue");
      if (rawQueue) {
        const queue = JSON.parse(rawQueue);
        if (Array.isArray(queue) && queue.length > 0) {
          const confirmed = window.confirm(
            `Tens ${queue.length} venda(s) offline por sincronizar no PDV. Se saíres agora, essas vendas serão apagadas. Queres sair mesmo assim?`,
          );
          if (!confirmed) return;
        }
      }
      cachedSubscription = null;
      cachedNiche = null;
      await supabase.auth.signOut();
      // Clear all local storage and session storage to prevent cache issues
      localStorage.clear();
      sessionStorage.clear();
      // Force reload to clear all React state and redirect
      window.location.href = "/login";
    } catch (err) {
      console.error("Logout failed:", err);
      window.location.href = "/login";
    }
  };

  const navLabels = NICHE_CONFIGS[activeNiche]?.navLabels;

  // Navigation items for the sidebar organized by clean product sections (labels adapt to active business mode)
  const sections = [
    {
      title: "Operação & Vendas",
      items: [
        { name: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
        { name: "Conversas", path: "/messages", icon: MessageCircle },
        { name: navLabels?.contacts || "Clientes", path: "/contacts", icon: Users },
        { name: navLabels?.orders || "Catálogo", path: "/orders", icon: ShoppingCart },
        { name: navLabels?.appointments || "Agendamentos", path: "/appointments", icon: CalendarCheck },
        { name: "PDV / Balcão", path: "/pos", icon: ShoppingBag },
        { name: navLabels?.subscriptions || "Cobranças a Clientes", path: "/subscriptions", icon: Repeat },
      ]
    },
    {
      title: "Automação, IA & Crescimento",
      items: [
        { name: "Campanhas", path: "/schedule", icon: Clock, premiumOnly: true },
        { name: "AgentX Pages", path: "/pages", icon: Globe },
        { name: "Automações", path: "/automations", icon: Zap },
        { name: "Agente IA", path: "/agent", icon: Bot, premiumOnly: true },
        { name: "Respostas Rápidas", path: "/quick-replies", icon: MessageSquareText },
        { name: "Grupos", path: "/groups", icon: Users2, premiumOnly: true },
      ]
    },
    {
      title: "Conta, Sistema & Admin",
      items: [
        { name: "Configurações", path: "/settings", icon: Settings },
        { name: "Planos", path: "/plans", icon: CreditCard },
        { name: "Equipa", path: "/team", icon: Users2 },
        { name: "Conectores", path: "/connectors", icon: Plug },
      ]
    }
  ];

  // Hide irrelevant navigation items for non-admin users based on business mode
  const NICHE_HIDDEN_PATHS: Partial<Record<CanonicalBusinessType, ReadonlySet<string>>> = {
    retail: new Set(["/appointments", "/groups"]),
    restaurant: new Set(["/appointments", "/groups"]),
    clinic: new Set(["/seller", "/orders", "/groups"]),
    services: new Set(["/seller", "/orders", "/groups"]),
   };
 const hiddenPaths: ReadonlySet<string> | undefined = undefined;
  
  // Filter sections based on plan
  const PLAN_PATH_FEATURES: Record<string, PlanFeature> = {
    "/pos": "pos",
    "/pages": "pages",
    "/appointments": "google_calendar",
    "/connectors": "google_calendar",
    "/groups": "groups",
    "/schedule": "schedule_posts",
    "/subscriptions": "billing_subscriptions",
    "/team": "team_inbox",
    "/seller-team": "team_inbox",
  };
  const { hasFeature: hasPlanFeature, isAdmin: isPlanAdmin, loading: planLoading } = usePlanAccess();
  const canSeePlanPath = (itemPath: string) => {
    const reqFeature = PLAN_PATH_FEATURES[itemPath];
    if (!reqFeature) return true;
    if (isPlanAdmin || isAdmin) return true;
    if (planLoading) return false;
    return hasPlanFeature(reqFeature);
  };
  // __BUSINESS_MODES_PHASE1__
  const baseVisibleSections = sections.map(section => ({
    ...section,
    items: section.items.filter(item => {
      if (!canSeePlanPath(item.path)) {
        return false;
      }
      // premiumOnly legado substituído por canSeePlanPath (fonte única: plan_catalog / billing_tier)
      if (hiddenPaths?.has(item.path)) {
        return false;
      }
      return true;
    })
  })).filter(section => section.items.length > 0);
  const visibleSections = (() => {
    const secondaryItems: typeof baseVisibleSections[number]['items'] = [];
    const primarySections = baseVisibleSections
      .map((section) => {
        const items: typeof section.items = [];
        for (const item of section.items) {
          if (!canSeePlanPath(item.path)) continue;
          const overrideLabel =
            item.path === "/orders" ? navLabels?.orders
              : item.path === "/appointments" ? navLabels?.appointments
                : item.path === "/contacts" ? navLabels?.contacts
                  : item.path === "/subscriptions" ? navLabels?.subscriptions
                    : undefined;
          const labeled = {
            ...item,
            name: overrideLabel || getModeLabel(activeNiche, item.path, item.name),
          };
          if (
            item.path !== '/orders' &&
            item.path !== '/subscriptions' &&
            isSecondaryModePath(activeNiche, item.path)
          ) {
            secondaryItems.push(labeled);
          } else {
            items.push(labeled);
          }
        }
        return { ...section, items };
      })
      .filter((section) => section.items.length > 0);

    if (secondaryItems.length === 0) {
      return primarySections;
    }

    const otherSection = {
      title: 'Outras ferramentas',
      items: secondaryItems,
    };
    const systemIdx = primarySections.findIndex(
      (section) =>
        typeof section.title === 'string' &&
        (section.title.toLowerCase() === 'conta e sistema' || section.title.toLowerCase() === 'sistema'),
    );
    if (systemIdx === -1) {
      return [...primarySections, otherSection];
    }
    return [
      ...primarySections.slice(0, systemIdx),
      otherSection,
      ...primarySections.slice(systemIdx),
    ];
  })();

  // Dedicated Admin section (visible only to admins)
  if (isAdmin || isPlanAdmin) {
    visibleSections.push({
      title: "Admin",
      items: [
        { name: "Planos Admin", path: "/admin/plans", icon: ShieldCheck },
        { name: "Saúde do Sistema", path: "/admin/health", icon: Activity },
        { name: "Gerir Packs", path: "/admin/packs", icon: Package },
        { name: "Atividade", path: "/activity", icon: Activity },
        { name: "Documentação", path: "/docs", icon: BookOpen },
      ]
    });
  }

  if (userPlan && ["free", "gratuito"].includes(userPlan.trim().toLowerCase())) {
    visibleSections.find(s => s.title === "Conta e Sistema")?.items.push({ name: "Upgrade", path: "/activate", icon: CreditCard });
  }

  const allNavItems = visibleSections.flatMap(s => s.items);
  const commandItems: CommandItem[] = visibleSections.flatMap((section) =>
    section.items.map((item) => ({
      name: item.name,
      path: item.path,
      section: section.title,
      icon: item.icon,
    }))
  );
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as { standalone?: boolean }).standalone === true
    );
  });

  useEffect(() => {
    const mq = window.matchMedia?.("(display-mode: standalone)");
    if (!mq?.addEventListener) return;
    const onChange = () => setIsStandalone(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Pre-cache POS chunk when online for accounts with POS access (instant offline opening)
  useEffect(() => {
    if (planLoading) return;
    if (!(isPlanAdmin || hasPlanFeature("pos"))) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const timer = window.setTimeout(() => {
      void import("../pages/Pos").catch(() => undefined);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [planLoading, isPlanAdmin, hasPlanFeature]);

  // Clear app badge cleanly when leaving Messages or on mount if browser supports Badging API
  useEffect(() => {
    if (location.pathname === "/messages") {
      void updateAppBadge(0);
    }
  }, [location.pathname]);

  // Optional custom start screen when launching installed PWA (once per session)
  useEffect(() => {
    if (!isStandalone || planLoading) return;
    if (location.pathname !== "/dashboard") return;
    try {
      const doneKey = "agentx_pwa_start_redirected";
      if (sessionStorage.getItem(doneKey) === "1") return;
      sessionStorage.setItem(doneKey, "1");
      const preferred = localStorage.getItem(PWA_START_ROUTE_KEY);
      if (!preferred || preferred === "/dashboard") return;
      if (preferred === "/pos" && !(isPlanAdmin || hasPlanFeature("pos"))) return;
      navigate(preferred, { replace: true });
    } catch {
      // ignore
    }
  }, [isStandalone, planLoading, location.pathname, isPlanAdmin, hasPlanFeature, navigate]);

  return (
    <div className="flex h-screen h-[100dvh] bg-slate-50 overflow-hidden relative font-sans text-slate-900 transition-colors duration-300">
      {/* Background Glows */}
      <div className="fixed top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-500/5 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-500/5 blur-[120px] rounded-full" />
      </div>

      {/* Mobile Overlay */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-200/80 bg-white flex flex-col transition-all duration-300 lg:relative lg:translate-x-0 shadow-2xl lg:shadow-none",
        isStandalone && "pwa-safe-top pwa-safe-bottom",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className={cn("flex items-center justify-between border-b border-slate-100/80", isStandalone ? "px-5 py-4 lg:py-3.5" : "px-5 py-5")}>
          <div className="cursor-pointer" onClick={() => navigate("/dashboard")}>
            <AgentXLogo size="md" />
          </div>
          <Button 
            variant="ghost" 
            size="icon" 
            className="lg:hidden text-slate-400 hover:bg-slate-50 rounded-xl" 
            onClick={() => setIsSidebarOpen(false)}
          >
            <X size={20} />
          </Button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-6 overflow-y-auto custom-scrollbar">
          {visibleSections.map((section) => (
            <div key={section.title} className="space-y-1">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{section.title}</div>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const isActive =
                    location.pathname === item.path ||
                    (item.path === "/automations" &&
                      (location.pathname === "/menu-builder" || location.pathname === "/models"));
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className={cn(
                        "flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] transition-colors duration-150 group relative",
                        isActive
                          ? "bg-emerald-50 text-emerald-700 font-semibold"
                          : "text-slate-600 font-medium hover:text-slate-900 hover:bg-slate-50"
                      )}
                    >
                      <item.icon size={18} strokeWidth={isActive ? 2.2 : 1.8} className={cn("transition-colors shrink-0", isActive ? "text-emerald-600" : "text-slate-400 group-hover:text-slate-600")} />
                      <span className="truncate">{item.name}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-100 bg-white">
          {!isAdmin && (
            <Link
              to="/settings?tab=niche"
              className="flex items-center justify-between px-4 py-2 mb-2 rounded-xl text-[11px] font-medium text-slate-500 hover:text-emerald-700 hover:bg-emerald-50/70 transition-colors"
            >
              <span className="text-[11px] leading-tight min-w-0">
                Modo: {NICHE_CONFIGS[activeNiche]?.label || "Geral"}
              </span>
              <span className="text-[10px] font-semibold text-emerald-600 shrink-0 ml-2">
                Alterar
              </span>
            </Link>
          )}
          <PwaInstallButton />
          <Button
            variant="ghost"
            className="w-full justify-start gap-3 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all font-medium text-sm"
            onClick={handleLogout}
          >
            <LogOut size={18} />
            Sair da Conta
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden relative h-[100dvh]">
        <header className={cn(
          "border-b-2 border-slate-50 bg-white/80 backdrop-blur-xl sticky top-0 z-30 flex items-center justify-between shrink-0",
          isStandalone
            ? "h-14 lg:h-14 px-4 sm:px-6 lg:px-8 border-b border-slate-200/80 pwa-safe-top pwa-drag"
            : "h-16 sm:h-20 px-3 sm:px-8 lg:px-12"
        )}>
          <div className="flex items-center gap-3 sm:gap-6 min-w-0 pwa-no-drag">
            <Button 
              variant="ghost" 
              size="icon" 
              className={cn(
                "text-slate-500 hover:bg-slate-50 rounded-xl shrink-0",
                isStandalone ? "hidden" : "lg:hidden"
              )}
              onClick={() => setIsSidebarOpen(true)}
            >
              <Menu size={22} />
            </Button>
            <div className="flex flex-col min-w-0">
              <h1 className="text-base sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                {pageTitle ?? (allNavItems.find(item => item.path === location.pathname)?.name || "Dashboard")}
              </h1>
              <div className="flex items-center gap-1.5 sm:gap-2 mt-0.5">
                {isAdmin && (
                  <Badge variant="success" className="text-[8px] sm:text-[9px] px-1.5 sm:px-2 py-0.5 font-bold uppercase tracking-widest">
                    Administrador
                  </Badge>
                )}
                {userPlan && userPlan.toLowerCase() !== "admin" && (
                  <Badge 
                    variant="info"
                    className="text-[8px] sm:text-[9px] px-1.5 sm:px-2 py-0.5 font-bold uppercase tracking-widest"
                  >
                    {userPlan}
                  </Badge>
                )}
                <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
                  {NICHE_CONFIGS[activeNiche]?.icon && React.createElement(NICHE_CONFIGS[activeNiche].icon, { size: 10, className: "text-emerald-600" })}
                  {NICHE_CONFIGS[activeNiche]?.label || "Geral"}
                </span>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 pwa-no-drag">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              title="Pesquisa rápida (Ctrl+K)"
              aria-label="Pesquisa rápida"
              className="inline-flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-white text-slate-500 hover:text-slate-900 text-xs font-medium transition-colors"
            >
              <Search size={14} className="shrink-0" />
              <span className="hidden lg:inline">Ir para…</span>
              <kbd className="hidden lg:inline rounded bg-white border border-slate-200 px-1 py-0.5 text-[9px] font-bold text-slate-400">
                ⌘K
              </kbd>
            </button>
            {waStatusLoaded && (
              <Link
                to="/dashboard#ligar-whatsapp"
                title={waDisconnected ? "WhatsApp desconectado — clica para ligar" : "WhatsApp conectado"}
                className={cn(
                  "hidden sm:inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[11px] font-semibold transition-colors whitespace-nowrap",
                  waDisconnected
                    ? "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                    : "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", waDisconnected ? "bg-amber-500 animate-pulse" : "bg-emerald-500")} />
                <span>{waDisconnected ? "WhatsApp Desconectado" : "WhatsApp Conectado"}</span>
              </Link>
            )}
            <div className="text-right hidden md:block">
              <p className="text-sm font-bold text-slate-900 leading-none mb-1">{userName}</p>
              <p className="text-[10px] text-slate-400 font-medium">{userEmail}</p>
            </div>
            <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-slate-900 flex items-center justify-center text-emerald-500 font-bold text-base sm:text-lg shadow-lg group cursor-pointer hover:scale-105 transition-all">
              {typeof userName === "string" && userName.length > 0 ? userName.charAt(0).toUpperCase() : "U"}
            </div>
          </div>
        </header>
        
        <NetworkStatusBanner hasPosAccess={isPlanAdmin || hasPlanFeature("pos")} />

        {/* Global WhatsApp Disconnected Banner */}
        {waDisconnected && !waBannerDismissed && !location.pathname.startsWith("/settings") && (
          <div className="bg-amber-50 border-b border-amber-200 px-3 sm:px-8 py-2 flex items-center justify-between gap-3 text-xs text-amber-900 shrink-0 z-20">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle size={15} className="text-amber-600 shrink-0" />
              <span className="truncate font-medium">
                O teu WhatsApp está desconectado — o atendimento automático está em pausa.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/settings"
                className="font-bold text-amber-900 underline underline-offset-2 hover:text-amber-700"
              >
                Reconectar
              </Link>
              <button
                type="button"
                onClick={() => setWaBannerDismissed(true)}
                className="text-amber-600 hover:text-amber-900 p-0.5"
                aria-label="Dispensar aviso"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Responsive Content Body */}
        <div className={cn(
          "flex-1 overflow-y-auto custom-scrollbar",
          location.pathname.startsWith("/messages")
            ? "min-h-0 p-1 sm:p-3 lg:p-6 overflow-hidden flex flex-col"
            : "p-3 sm:p-6 lg:p-10"
        )}>
          <div className={cn(
            "max-w-7xl mx-auto w-full",
            location.pathname.startsWith("/messages")
              ? cn("flex-1 flex flex-col min-h-0 min-w-0", isStandalone && "pb-16 lg:pb-0")
              : cn(isStandalone ? "pb-28 lg:pb-24" : "pb-24 sm:pb-28")
          )}>
            <OperatorPinGate>{children}</OperatorPinGate>
          </div>
        </div>
      </main>

      <PwaUpdateToast />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        items={commandItems}
      />

      {/* Native-style mobile bottom navigation when installed as PWA */}
      {isStandalone && (
        <MobileAppNav
          hasPosAccess={isPlanAdmin || hasPlanFeature("pos")}
          onOpenMenu={() => setIsSidebarOpen(true)}
        />
      )}

      {/* Agentex Copilot Slide-over and Floating Trigger */}
      <AgentexCopilot />
    </div>
  );
}
