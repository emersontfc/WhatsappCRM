import type { NextFunction, Response } from "express";
import type { AuthRequest } from "./auth.ts";
import { OrgError, resolveWorkspaceContext } from "../services/organizations.ts";
import {
  PLAN_DEFINITIONS,
  getRequiredTierForFeature,
  hasFeature,
  type OrgPlanInput,
  type PlanFeature,
} from "../config/plans.ts";

export function requireFeature(feature: PlanFeature) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          error: "Sessão inválida. Inicia sessão novamente.",
        });
      }

      const ctx = await resolveWorkspaceContext(req.user.id, req.user.email);
      const org = ctx.organization as typeof ctx.organization & OrgPlanInput;

      if (!hasFeature(org, feature)) {
        const requiredTier = getRequiredTierForFeature(feature);
        const requiredPlanName = PLAN_DEFINITIONS[requiredTier].name;

        return res.status(403).json({
          success: false,
          code: "PLAN_FEATURE_LOCKED",
          feature,
          requiredTier,
          error: `Este recurso está disponível a partir do plano ${requiredPlanName}.`,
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
