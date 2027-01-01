import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom";

function CanonicalUpdater() {
  const { pathname } = useLocation();
  useEffect(() => {
    const origin = window.location.origin;
    const cleanPath = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
    const href = `${origin}${cleanPath}`;
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.appendChild(link);
    }
    link.href = href;
  }, [pathname]);
  return null;
}
import { lazy, Suspense, useState, useEffect } from "react";
import { Toaster } from "sonner";
import { supabase, supabaseConfigured } from "./supabase";
import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";

import Login from "./pages/Login";
import Layout from "./components/Layout";
import { ConfirmDialogHost } from "./components/ConfirmDialog";
import { IdleSessionGuard } from "./components/IdleSessionGuard";

const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Landing = lazy(() => import("./pages/Landing"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Activate = lazy(() => import("./pages/Activate"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Contacts = lazy(() => import("./pages/Contacts"));
const Messages = lazy(() => import("./pages/Messages"));
const ShareTarget = lazy(() => import("./pages/ShareTarget"));
const Settings = lazy(() => import("./pages/Settings"));
const Connectors = lazy(() => import("./pages/Connectors"));
const Automations = lazy(() => import("./pages/Automations"));
const Schedule = lazy(() => import("./pages/Schedule"));
const Agent = lazy(() => import("./pages/Agent"));
const AdminPacks = lazy(() => import("./pages/AdminPacks"));
const AdminPlans = lazy(() => import("./pages/AdminPlans"));
const AdminHealth = lazy(() => import("./pages/AdminHealth"));
const UserModels = lazy(() => import("./pages/UserModels"));
const QuickReplies = lazy(() => import("./pages/QuickReplies"));
const Groups = lazy(() => import("./pages/Groups"));
const MenuBuilderPage = lazy(() => import("./pages/MenuBuilderPage"));
const Leads = lazy(() => import("./pages/Leads"));
const ActivityLog = lazy(() => import("./pages/ActivityLog"));
const Appointments = lazy(() => import("./pages/Appointments"));
const Orders = lazy(() => import("./pages/Orders"));
const Pos = lazy(() => import("./pages/Pos"));
const PagesManager = lazy(() => import("./pages/PagesManager"));
const PublicStorePage = lazy(() => import("./pages/PublicStorePage"));
const Seller = lazy(() => import("./pages/Seller"));
const SellerTeam = lazy(() => import("./pages/SellerTeam"));
const Team = lazy(() => import("./pages/Team"));
const Plans = lazy(() => import("./pages/Plans"));
const DigitalOrders = lazy(() => import("./pages/DigitalOrders"));
const BillingSubscriptions = lazy(() => import("./pages/BillingSubscriptions"));
const PublicBooking = lazy(() => import("./pages/PublicBooking"));
const Docs = lazy(() => import("./pages/Docs"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));

function PageLoading({ label }: { label: string }) { const isLanding = window.location.pathname === "/";
  return (
    <div className={`flex h-screen flex-col items-center justify-center gap-3 ${isLanding ? "bg-[#030712] text-slate-300" : "bg-slate-50 text-slate-600"}`} role="status">
      <div aria-hidden="true" className={`h-8 w-8 animate-spin rounded-full border-4 border-t-transparent ${isLanding ? "border-emerald-400" : "border-emerald-600"}`} />
      <span>{label}</span>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(supabaseConfigured);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let hasAuthChange = false;
    const deadline = window.setTimeout(() => setCheckingSession(false), 4_000);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      // An initial lookup can finish after an explicit sign-in or sign-out.
      if (event === "INITIAL_SESSION" && hasAuthChange) return;
      if (event !== "INITIAL_SESSION") hasAuthChange = true;
      window.clearTimeout(deadline);
      setUser(session?.user ?? null);
      setCheckingSession(false);
    });

    return () => {
      window.clearTimeout(deadline);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const prefetch = () => {
      void import("./pages/Dashboard");
      void import("./pages/Messages");
      void import("./pages/Contacts");
      void import("./pages/Orders");
      void import("./pages/Plans");
      void import("./pages/Settings");
      void import("./pages/Agent");
      void import("./pages/Groups");
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(prefetch, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 1200);
    return () => window.clearTimeout(timer);
  }, [user]);

  if (checkingSession) return <PageLoading label="A verificar a sessão…" />;

  return (
    <Router>
      <CanonicalUpdater />
      <Toaster position="top-right" richColors />
      <ConfirmDialogHost />
      <IdleSessionGuard user={user} />
      <Suspense fallback={<PageLoading label="A carregar a página…" />}>
        <Routes>
          {/* Públicas */}
          <Route path="/" element={user ? <Navigate to="/dashboard" replace /> : <Landing />} />
          <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/book/:userId" element={<PublicBooking />} />
          <Route path="/loja/:slug" element={<PublicStorePage />} />
          <Route path="/loja/:slug/:productSlug" element={<PublicStorePage />} />
          <Route
            path="/docs"
            element={user ? <Layout user={user} pageTitle="Documentação"><Docs /></Layout> : <Docs />}
          />
          <Route
            path="/documentacao"
            element={user ? <Layout user={user} pageTitle="Documentação"><Docs /></Layout> : <Docs />}
          />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />

          {/* Privadas */}
          <Route
            path="/onboarding"
            element={user ? <Layout user={user} pageTitle="Primeiro teste"><Onboarding key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/dashboard"
            element={user ? <Layout user={user}><Dashboard key={user.id} user={user} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/share"
            element={user ? <Layout user={user} pageTitle="Partilhado"><ShareTarget /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/appointments"
            element={user ? <Layout user={user}><Appointments key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/seller-team"
            element={user ? <Layout user={user} pageTitle="Equipa e tarefas"><SellerTeam key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/seller"
            element={user ? <Layout user={user}><Seller key={user.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/team"
            element={user ? <Layout user={user} pageTitle="Equipa"><Team key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/plans"
            element={user ? <Layout user={user} pageTitle="Planos e limites"><Plans key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/orders"
            element={user ? <Layout user={user}><Orders key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/pos"
            element={user ? <Layout user={user} pageTitle="PDV / Balcão"><Pos key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/pages"
            element={user ? <Layout user={user} pageTitle="AgentX Pages"><PagesManager key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/pages/preview"
            element={user ? <PublicStorePage preview /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/subscriptions"
            element={user ? <Layout user={user} pageTitle="Cobranças a Clientes"><BillingSubscriptions key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/digital-orders"
            element={user ? <Layout user={user}><DigitalOrders key={user.id} accountId={user.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/activate"
            element={user ? <Layout user={user}><Activate key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/upgrade"
            element={user ? <Layout user={user}><Activate key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/contacts"
            element={user ? <Layout user={user}><Contacts key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/messages"
            element={user ? <Layout user={user}><Messages key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/leads"
            element={user ? <Layout user={user} pageTitle="Leads"><Leads key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/agent"
            element={user ? <Layout user={user}><Agent key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/activity"
            element={user ? <Layout user={user}><ActivityLog key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/connectors"
            element={user ? <Layout user={user}><Connectors key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/settings"
            element={user ? <Layout user={user}><Settings key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/automations"
            element={user ? <Layout user={user}><Automations key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/models"
            element={user ? <Layout user={user} pageTitle="Modelos"><UserModels key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/quick-replies"
            element={user ? <Layout user={user}><QuickReplies key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/groups"
            element={user ? <Layout user={user}><Groups key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/menu-builder"
            element={user ? <Layout user={user} pageTitle="Menu Inteligente"><MenuBuilderPage key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/admin/packs"
            element={user ? <Layout user={user} pageTitle="Packs (Admin)"><AdminPacks key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/admin/plans"
            element={user ? <Layout user={user} pageTitle="Gestão de Planos"><AdminPlans key={user.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/admin/health"
            element={user ? <Layout user={user} pageTitle="Saúde do Sistema"><AdminHealth key={user.id} /></Layout> : <Navigate to="/login" replace />}
          />
          <Route
            path="/schedule"
            element={user ? <Layout user={user}><Schedule key={user?.id} /></Layout> : <Navigate to="/login" replace />}
          />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Router>
  );
}
