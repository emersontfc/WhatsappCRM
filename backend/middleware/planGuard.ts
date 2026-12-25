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
import { supabaseAdmin } from "../supabaseAdmin.ts";

export function requireFeature(feature: PlanFeature) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          error: "Sessão inválida. Inicia sessão novamente.",
        });
      }

      // Admins always bypass feature locks
      if (supabaseAdmin) {
        const { data: userRow } = await supabaseAdmin
          .from("users")
          .select("role")
          .eq("id", req.user.id)
          .maybeSingle();
        if (userRow?.role === "admin" || userRow?.role === "superadmin") {
          return next();
        }
      }

      const ctx = await resolveWorkspaceContext(req.user.id, req.user.email);
      const org = ctx.organization as typeof ctx.organization & OrgPlanInput;

      let allowed = hasFeature(org, feature);
      if (!allowed && ctx.organization?.id) {
        const baseLimits = resolvePlanLimits(org);
        const { limits } = await applyActiveOrgAddons(ctx.organization.id, baseLimits);
        allowed = Boolean(limits.features[feature]);
      }

      if (!allowed) {
        const requiredTier = getRequiredTierForFeature(feature);
        const requiredPlanName = PLAN_DEFINITIONS[requiredTier].name;

        return res.status(403).json({
          success: false,
          code: "PLAN_FEATURE_LOCKED",
          feature,
          requiredTier,
          error:
            feature === "pos"
              ? "O PDV / Balcão requer o Add-on PDV (390 MT/mês) ou o plano Enterprise."
              : `Este recurso está disponível a partir do plano ${requiredPlanName}.`,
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
