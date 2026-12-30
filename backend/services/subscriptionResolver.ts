import { supabaseAdmin } from "../supabaseAdmin.ts";
import {
  PLAN_DEFINITIONS,
  type BillingTier,
  type OrgPlanInput,
} from "../config/plans.ts";

export interface ResolvedEffectiveSubscription {
  tier: BillingTier;
  planName: string;
  isAdmin: boolean;
  isExpired: boolean;
  expiresAt: string | null;
  sources: {
    orgTier: BillingTier | null;
    userTier: BillingTier | null;
    subTier: BillingTier | null;
  };
  healedOrg: boolean;
}

const TIER_RANK: Record<BillingTier, number> = {
  free: 0,
  essential: 1,
  growth: 2,
  team: 3,
  enterprise: 4,
};

export function normalizeAnyPlanTier(raw?: string | null): BillingTier | null {
  if (!raw || typeof raw !== "string") return null;
  const k = raw.trim().toLowerCase();
  if (!k) return null;
  if (k === "enterprise" || k === "admin" || k === "superadmin") return "enterprise";
  if (k === "team" || k === "premium" || k === "coletivo") return "team";
  if (k === "growth" || k === "pro" || k === "crescimento") return "growth";
  if (k === "essential" || k === "starter" || k === "essencial") return "essential";
  if (k === "free" || k === "gratuito" || k === "individual") return "free";
  return null;
}

const SUB_CACHE_TTL_MS = 60_000;
const subCache = new Map<string, { value: ResolvedEffectiveSubscription; expiresAt: number }>();
const subInFlight = new Map<string, Promise<ResolvedEffectiveSubscription>>();

export function invalidateSubscriptionCache(ownerUserId?: string) {
  if (ownerUserId) {
    subCache.delete(ownerUserId);
    subInFlight.delete(ownerUserId);
  } else {
    subCache.clear();
    subInFlight.clear();
  }
}

/**
 * Single Source of Truth for a user/organization's active subscription tier.
 *
 * Reads `users`, `subscriptions`, and `organizations` in parallel, respects
 * expiration dates, picks the highest active non-expired tier, and silently
 * heals `organizations` when its `billing_tier` drifted behind `users`/`subscriptions`.
 * Includes a 60s in-memory cache + in-flight deduplication so Canada<->eu-central-1
 * NANO Postgres isn't hammered on every page load.
 */
export async function resolveEffectiveSubscription(
  ownerUserId: string,
  org?: (OrgPlanInput & { id?: string | null }) | null
): Promise<ResolvedEffectiveSubscription> {
  if (!supabaseAdmin || !ownerUserId) {
    const fallback = normalizeAnyPlanTier(org?.billing_tier || org?.plan) || "free";
    return {
      tier: fallback,
      planName: PLAN_DEFINITIONS[fallback].name,
      isAdmin: false,
      isExpired: false,
      expiresAt: null,
      sources: { orgTier: fallback, userTier: null, subTier: null },
      healedOrg: false,
    };
  }

  const cached = subCache.get(ownerUserId);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  const inflight = subInFlight.get(ownerUserId);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    const [userRes, subRes] = await Promise.all([
      supabaseAdmin
        .from("users")
        .select("role, plan, expires_at")
        .eq("id", ownerUserId)
        .maybeSingle(),
      supabaseAdmin
        .from("subscriptions")
        .select("plan, status, end_date")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const role = String(userRes.data?.role || "").toLowerCase();
    const isAdmin = role === "admin" || role === "superadmin";
    if (isAdmin) {
      const adminVal: ResolvedEffectiveSubscription = {
        tier: "enterprise",
        planName: PLAN_DEFINITIONS.enterprise.name,
        isAdmin: true,
        isExpired: false,
        expiresAt: null,
        sources: { orgTier: "enterprise", userTier: "enterprise", subTier: null },
        healedOrg: false,
      };
      subCache.set(ownerUserId, { value: adminVal, expiresAt: Date.now() + SUB_CACHE_TTL_MS });
      return adminVal;
    }

    const nowMs = Date.now();
    const orgTier = normalizeAnyPlanTier(org?.billing_tier || org?.plan);
    const rawUserTier = normalizeAnyPlanTier(userRes.data?.plan);
    const rawSubTier = normalizeAnyPlanTier(subRes.data?.plan);

    const userExp = userRes.data?.expires_at ? String(userRes.data.expires_at) : null;
    const subExp = subRes.data?.end_date ? String(subRes.data.end_date) : null;
    const userExpMs = userExp ? Date.parse(userExp) : NaN;
    const subExpMs = subExp ? Date.parse(subExp) : NaN;

    const userExpired = Boolean(rawUserTier && rawUserTier !== "free" && Number.isFinite(userExpMs) && userExpMs < nowMs);
    const subExpired = Boolean(
      rawSubTier &&
        rawSubTier !== "free" &&
        (subRes.data?.status === "expired" || subRes.data?.status === "inactive" || (Number.isFinite(subExpMs) && subExpMs < nowMs))
    );

    const effectiveUserTier: BillingTier | null = userExpired ? "free" : rawUserTier;
    const effectiveSubTier: BillingTier | null = subExpired ? "free" : rawSubTier;
    const explicitlyExpired =
      (userExpired || subExpired) &&
      (!effectiveUserTier || effectiveUserTier === "free") &&
      (!effectiveSubTier || effectiveSubTier === "free");

    let bestTier: BillingTier = "free";
    const explicitlyDowngradedToFree =
      effectiveUserTier === "free" && (!orgTier || orgTier === "free");

    if (!explicitlyExpired && !explicitlyDowngradedToFree) {
      const candidates = [orgTier, effectiveUserTier, effectiveSubTier].filter(
        (t): t is BillingTier => t !== null
      );
      for (const c of candidates) {
        if (TIER_RANK[c] > TIER_RANK[bestTier]) {
          bestTier = c;
        }
      }
    }

    const expiresAt =
      bestTier === "free"
        ? null
        : (Number.isFinite(userExpMs) && userExpMs >= nowMs ? userExp : null) ||
          (Number.isFinite(subExpMs) && subExpMs >= nowMs ? subExp : null) ||
          null;

    // Auto-heal drifted organizations row in the background so all 3 tables stay aligned
    let healedOrg = false;
    if (org?.id && orgTier !== bestTier) {
      const def = PLAN_DEFINITIONS[bestTier];
      healedOrg = true;
      void Promise.resolve(
        supabaseAdmin
          .from("organizations")
          .update({
            billing_tier: bestTier,
            plan: def.legacyPlan,
            max_agents: bestTier === "free" ? 1 : Math.max(Number(org.max_agents || 1), def.maxAgents),
            max_whatsapp_sessions:
              bestTier === "free"
                ? 1
                : Math.max(Number(org.max_whatsapp_sessions || 1), def.maxWhatsappSessions),
            monthly_ai_limit:
              bestTier === "free"
                ? 100
                : def.monthlyAiLimit === null
                  ? null
                  : Math.max(Number(org.monthly_ai_limit ?? 0), def.monthlyAiLimit),
            ...(bestTier === "free" ? { feature_overrides: {} } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq("id", org.id)
      ).catch((err: unknown) => {
        console.warn("[SubscriptionResolver] Auto-heal org failed:", (err as Error)?.message || err);
      });
    }

    const result: ResolvedEffectiveSubscription = {
      tier: bestTier,
      planName: PLAN_DEFINITIONS[bestTier].name,
      isAdmin: false,
      isExpired: explicitlyExpired,
      expiresAt,
      sources: {
        orgTier,
        userTier: effectiveUserTier,
        subTier: effectiveSubTier,
      },
      healedOrg,
    };
    subCache.set(ownerUserId, { value: result, expiresAt: Date.now() + SUB_CACHE_TTL_MS });
    return result;
  })().finally(() => {
    subInFlight.delete(ownerUserId);
  });

  subInFlight.set(ownerUserId, promise);
  return promise;
}

/**
 * Applies the resolved effective tier onto an organization object before calling `resolvePlanLimits`.
 */
export function applyEffectiveTierToOrg<T extends OrgPlanInput>(
  org: T,
  resolved: ResolvedEffectiveSubscription
): T {
  const def = PLAN_DEFINITIONS[resolved.tier];
  return {
    ...org,
    billing_tier: resolved.tier,
    plan: def.legacyPlan,
    max_agents:
      resolved.tier === "free"
        ? 1
        : Math.max(Number(org.max_agents || 1), def.maxAgents),
    max_whatsapp_sessions:
      resolved.tier === "free"
        ? 1
        : Math.max(Number(org.max_whatsapp_sessions || 1), def.maxWhatsappSessions),
    monthly_ai_limit:
      resolved.tier === "free"
        ? 100
        : def.monthlyAiLimit === null
          ? null
          : Math.max(Number(org.monthly_ai_limit ?? 0), def.monthlyAiLimit),
  };
}
