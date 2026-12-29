import type { NextFunction, Response } from "express";
import type { AuthRequest } from "./auth.ts";
import { OrgError, resolveWorkspaceContext } from "../services/organizations.ts";
import {
  PLAN_DEFINITIONS,
  getRequiredTierForFeature,
  hasFeature,
  resolvePlanLimits,
  type OrgPlanInput,
  type PlanFeature,
} from "../config/plans.ts";
import { applyActiveOrgAddons } from "../routes/plans.ts";
import { applyEffectiveTierToOrg, resolveEffectiveSubscription } from "../services/subscriptionResolver.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";

export interface PlanFeatureCheckResult {
  allowed: boolean;
  expired: boolean;
  isAdmin: boolean;
  requiredTier: ReturnType<typeof getRequiredTierForFeature>;
}

/**
 * Single centralized check used by both Express routes (`requireFeature`)
 * and background schedulers. Checks:
 * 1. Admin / superadmin always bypass
 * 2. users.expires_at < now() blocks paid features until renewed
 * 3. Organization plan features + active organization_addons
 */
export async function canUsePlanFeature(
  userId: string,
  feature: PlanFeature,
  email?: string | null
): Promise<PlanFeatureCheckResult> {
  const requiredTier = getRequiredTierForFeature(feature);

  let isAdmin = false;
  let expired = false;
  if (supabaseAdmin) {
    const { data: userRow } = await supabaseAdmin
      .from("users")
      .select("role, plan, expires_at")
      .eq("id", userId)
      .maybeSingle();
    isAdmin = userRow?.role === "admin" || userRow?.role === "superadmin";
    if (isAdmin) {
      return { allowed: true, expired: false, isAdmin: true, requiredTier };
    }
    const planKey = String(userRow?.plan || "free").trim().toLowerCase();
    if (
      userRow?.expires_at &&
      planKey !== "free" &&
      planKey !== "gratuito" &&
      new Date(String(userRow.expires_at)).getTime() < Date.now()
    ) {
      expired = true;
    }
  }

  if (expired) {
    return { allowed: false, expired: true, isAdmin: false, requiredTier };
  }

  const ctx = await resolveWorkspaceContext(userId, email ?? undefined);
  const orgRaw = ctx.organization as typeof ctx.organization & OrgPlanInput;
  const effective = await resolveEffectiveSubscription(ctx.ownerUserId, orgRaw);
  const org = applyEffectiveTierToOrg(orgRaw, effective);

  let allowed = hasFeature(org, feature);
  if (!allowed && ctx.organization?.id) {
    const baseLimits = resolvePlanLimits(org);
    const { limits } = await applyActiveOrgAddons(ctx.organization.id, baseLimits);
    allowed = Boolean(limits.features[feature]);
  }

  return { allowed, expired: effective.isExpired, isAdmin: effective.isAdmin, requiredTier };
}

export async function isUserPlanActive(userId: string): Promise<boolean> {
  if (!supabaseAdmin) return true;
  const { data: userRow } = await supabaseAdmin
    .from("users")
    .select("role, plan, expires_at")
    .eq("id", userId)
    .maybeSingle();
  if (userRow?.role === "admin" || userRow?.role === "superadmin") return true;
  const planKey = String(userRow?.plan || "free").trim().toLowerCase();
  if (planKey === "free" || planKey === "gratuito" || !userRow?.expires_at) return true;
  return new Date(String(userRow.expires_at)).getTime() >= Date.now();
}

export function requireFeature(feature: PlanFeature) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          error: "Sessão inválida. Inicia sessão novamente.",
        });
      }

      const check = await canUsePlanFeature(req.user.id, feature, req.user.email);

      if (!check.allowed) {
        const requiredPlanName = PLAN_DEFINITIONS[check.requiredTier].name;
        const message = check.expired
          ? "O teu plano expirou. Renova em Planos para voltar a aceder a este recurso."
          : feature === "pos"
            ? "O PDV / Balcão requer o Add-on PDV (390 MT/mês) ou o plano Enterprise."
            : feature === "pages"
              ? "O AgentX Pages requer o Add-on AgentX Pages (390 MT/mês) ou o plano Enterprise."
              : `Este recurso está disponível a partir do plano ${requiredPlanName}.`;

        return res.status(403).json({
          success: false,
          code: check.expired ? "PLAN_EXPIRED" : "PLAN_FEATURE_LOCKED",
          feature,
          requiredTier: check.requiredTier,
          error: message,
        });
      }

      return next();
    } catch (err) {
      if (err instanceof OrgError) {
        return res.status(err.status).json({
          success: false,
          error: err.message,
        });
      }

      console.error("[PlanGuard] Error checking feature access:", { feature, err });
      return res.status(500).json({
        success: false,
        error: "Não foi possível verificar as permissões do teu plano.",
      });
    }
  };
}
