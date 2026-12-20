import { Router, Response } from "express";
import type { AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import {
  OrgError,
  countUsedSeats,
  resolveWorkspaceContext,
} from "../services/organizations.ts";
import { getMonthlyAiUsage } from "../services/aiUsage.ts";
import {
  ANNUAL_DISCOUNT_RATE,
  PLAN_ADD_ONS,
  PLAN_CATALOG,
  PLAN_DEFINITIONS,
  isBillingTier,
  resolvePlanLimits,
  type BillingTier,
  type OrgPlanInput,
} from "../config/plans.ts";

const router = Router();

function handleError(res: Response, err: unknown, fallback: string) {
  if (err instanceof OrgError) {
    return res.status(err.status).json({ success: false, error: err.message });
  }
  console.error("[Plans Route]", err);
  return res.status(500).json({ success: false, error: fallback });
}

function getUser(req: AuthRequest) {
  if (!req.user?.id) {
    throw new OrgError(401, "Sessão inválida. Inicia sessão novamente.");
  }
  return req.user;
}

async function safeCount(
  table: string,
  column: string,
  value: string,
): Promise<number | null> {
  if (!supabaseAdmin) return null;
  try {
    const { count, error } = await supabaseAdmin
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq(column, value);
    if (error) return null;
    return count ?? 0;
  } catch {
    return null;
  }
}

// GET /api/plans/current
router.get("/current", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);
    const orgWithTier = ctx.organization as typeof ctx.organization & OrgPlanInput;
    const limits = resolvePlanLimits(orgWithTier);

    const [seatsUsed, catalogItems, whatsappSessions, aiRepliesUsed] = await Promise.all([
      countUsedSeats(ctx.organization.id),
      safeCount("products", "user_id", ctx.ownerUserId),
      safeCount("whatsapp_sessions", "user_id", ctx.ownerUserId),
      getMonthlyAiUsage(ctx.organization.id),
    ]);

    return res.json({
      success: true,
      data: {
        organization: {
          id: ctx.organization.id,
          name: ctx.organization.name,
          plan: ctx.organization.plan,
          billing_tier: limits.tier,
          max_agents: limits.maxAgents,
          max_whatsapp_sessions: limits.maxWhatsappSessions,
          monthly_ai_limit: limits.monthlyAiLimit,
        },
        memberRole: ctx.memberRole,
        billing_tier: limits.tier,
        limits,
        features: limits.features,
        usage: {
          seatsUsed,
          seatsMax: limits.maxAgents,
          whatsappSessionsUsed: whatsappSessions ?? 1,
          whatsappSessionsMax: limits.maxWhatsappSessions,
          catalogItemsUsed: catalogItems,
          catalogItemsMax: limits.maxCatalogItems,
          aiRepliesUsed,
          aiRepliesMax: limits.monthlyAiLimit,
        },
        annualDiscountRate: ANNUAL_DISCOUNT_RATE,
        plans: PLAN_CATALOG,
        addOns: PLAN_ADD_ONS,
        canSelfSwitch:
          req.user?.role === "admin" ||
          req.user?.role === "superadmin" ||
          process.env.NODE_ENV !== "production" ||
          process.env.ALLOW_SELF_SERVE_PLAN_SWITCH === "true",
      },
    });
  } catch (err) {
    return handleError(res, err, "Não foi possível carregar os planos e limites.");
  }
});

// PATCH /api/plans/organization
router.patch("/organization", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);

    if (ctx.memberRole !== "owner") {
      return res.status(403).json({
        success: false,
        error: "Só o proprietário pode pedir ou alterar o plano da organização.",
      });
    }

    const { billing_tier, note } = (req.body ?? {}) as {
      billing_tier?: unknown;
      note?: unknown;
    };

    if (!isBillingTier(billing_tier)) {
      return res.status(400).json({
        success: false,
        error: "Plano inválido. Escolhe um dos 5 planos disponíveis.",
      });
    }

    const targetTier: BillingTier = billing_tier;
    const def = PLAN_DEFINITIONS[targetTier];
    const isAdmin = req.user?.role === "admin" || req.user?.role === "superadmin";
    const allowDirectSwitch =
      isAdmin ||
      process.env.NODE_ENV !== "production" ||
      process.env.ALLOW_SELF_SERVE_PLAN_SWITCH === "true";

    if (!allowDirectSwitch) {
      console.info("[Plans Upgrade Request]", {
        organizationId: ctx.organization.id,
        userId: user.id,
        email: user.email,
        requestedTier: targetTier,
        note: typeof note === "string" ? note.slice(0, 300) : undefined,
      });

      return res.status(202).json({
        success: true,
        mode: "request",
        requested_tier: targetTier,
        message: `Pedido para o plano ${def.name} registado. A nossa equipa vai confirmar contigo brevemente.`,
      });
    }

    if (!supabaseAdmin) {
      throw new OrgError(503, "Base de dados indisponível neste momento.");
    }

    const now = new Date().toISOString();
    const { data, error } = await supabaseAdmin
      .from("organizations")
      .update({
        plan: def.legacyPlan,
        billing_tier: targetTier,
        max_agents: def.maxAgents,
        max_whatsapp_sessions: def.maxWhatsappSessions,
        monthly_ai_limit: def.monthlyAiLimit,
        updated_at: now,
      })
      .eq("id", ctx.organization.id)
      .select("*")
      .single();

    if (error || !data) {
      console.error("[Plans Update Error]", error);
      throw new OrgError(
        500,
        "Não foi possível atualizar o plano. Confirma se a migração 51_billing_tiers.sql já foi aplicada.",
      );
    }

    const limits = resolvePlanLimits(data as OrgPlanInput);
    return res.json({
      success: true,
      mode: "updated",
      message: `Plano atualizado para ${def.name}.`,
      data: {
        organization: data,
        limits,
        features: limits.features,
      },
    });
  } catch (err) {
    return handleError(res, err, "Não foi possível atualizar o plano da organização.");
  }
});

export default router;
