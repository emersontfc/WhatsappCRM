import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "./api";

export type PlanFeature =
  | "google_calendar"
  | "groups"
  | "schedule_posts"
  | "billing_subscriptions"
  | "team_inbox"
  | "multi_whatsapp"
  | "pos"
  | "pages";

export const FEATURE_REQUIRED_PLAN: Record<PlanFeature, { tier: string; name: string }> = {
  google_calendar: { tier: "essential", name: "Essencial" },
  groups: { tier: "growth", name: "Crescimento" },
  schedule_posts: { tier: "growth", name: "Crescimento" },
  billing_subscriptions: { tier: "growth", name: "Crescimento" },
  team_inbox: { tier: "team", name: "Pacote Coletivo" },
  multi_whatsapp: { tier: "enterprise", name: "Enterprise" },
  pos: { tier: "enterprise", name: "Add-on PDV (390 MT/mês) ou Enterprise" },
  pages: { tier: "enterprise", name: "Add-on AgentX Pages (390 MT/mês) ou Enterprise" },
};

interface PlanAccessState {
  tier: string;
  planName: string;
  features: Partial<Record<PlanFeature, boolean>>;
  isAdmin: boolean;
  failOpen: boolean;
}

const CACHE_TTL_MS = 60_000;
let cached: { data: PlanAccessState; expiresAt: number } | null = null;
let inFlight: Promise<PlanAccessState> | null = null;

export function invalidatePlanAccessCache() {
  cached = null;
}

export function broadcastPlanUpdated() {
  cached = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("agentx_plan_updated"));
  }
}

async function fetchPlanAccess(): Promise<PlanAccessState> {
  if (cached && Date.now() < cached.expiresAt) return cached.data;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const res = await apiFetch("/api/plans/me", { timeout: 10_000 });
      if (!res?.success || !res?.data) throw new Error("Invalid /api/plans/me payload");
      const d = res.data;
      const data: PlanAccessState = {
        tier: String(d.tier || d.plan?.id || "free"),
        planName: String(d.plan?.name || "Gratuito"),
        features: (d.limits?.features || {}) as Partial<Record<PlanFeature, boolean>>,
        isAdmin: Boolean(d.isAdmin),
        failOpen: false,
      };
      cached = { data, expiresAt: Date.now() + CACHE_TTL_MS };
      return data;
    } catch (err) {
      console.warn("[usePlanAccess] Fail-closed on /api/plans/me error:", err);
      return {
        tier: "free",
        planName: "Gratuito",
        features: {},
        isAdmin: false,
        failOpen: false,
      };
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

export function usePlanAccess() {
  const [state, setState] = useState<PlanAccessState | null>(() =>
    cached && Date.now() < cached.expiresAt ? cached.data : null,
  );
  const [loading, setLoading] = useState<boolean>(() => !state);

  const load = useCallback(async (force = false) => {
    if (force) cached = null;
    if (!cached) setLoading(true);
    try {
      const data = await fetchPlanAccess();
      setState(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchPlanAccess()
      .then((data) => {
        if (active) setState(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const handlePlanUpdated = () => {
      cached = null;
      // Background refresh: do NOT flip loading back to true when state already exists
      void fetchPlanAccess()
        .then((data) => {
          if (active) setState(data);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (cached && Date.now() < cached.expiresAt - 40_000) return;
      handlePlanUpdated();
    };

    window.addEventListener("agentx_plan_updated", handlePlanUpdated);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      active = false;
      window.removeEventListener("agentx_plan_updated", handlePlanUpdated);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const hasFeature = useCallback(
    (feature: PlanFeature): boolean => {
      if (!state) return false;
      if (state.isAdmin) return true;
      return Boolean(state.features[feature]);
    },
    [state],
  );

  return {
    tier: state?.tier ?? "free",
    planName: state?.planName ?? "Gratuito",
    isAdmin: state?.isAdmin ?? false,
    hasFeature,
    loading,
    refresh: () => load(true),
  };
}
