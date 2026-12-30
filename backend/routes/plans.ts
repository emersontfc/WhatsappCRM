import { Router, Response } from "express";
import type { AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import {
  OrgError,
  countUsedSeats,
  resolveWorkspaceContext,
} from "../services/organizations.ts";
import { getCurrentMonthKey, getMonthlyAiUsage } from "../services/aiUsage.ts";
import { applyEffectiveTierToOrg, invalidateSubscriptionCache, resolveEffectiveSubscription } from "../services/subscriptionResolver.ts";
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

// 30s per-user cache for GET /api/plans/current so opening /plans is instant (<5ms)
const CURRENT_PLAN_CACHE_TTL_MS = 30_000;
const currentPlanCache = new Map<string, { data: any; expiresAt: number }>();

export function invalidateCurrentPlanCache(userId?: string) {
  if (userId) currentPlanCache.delete(userId);
  else currentPlanCache.clear();
}

// GET /api/plans/current
router.get("/current", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const cachedHit = currentPlanCache.get(user.id);
    if (cachedHit && Date.now() < cachedHit.expiresAt) {
      return res.json({ success: true, data: cachedHit.data });
    }

    const ctx = await resolveWorkspaceContext(user.id, user.email);
    const orgWithTier = ctx.organization as typeof ctx.organization & OrgPlanInput;
    const effective = await resolveEffectiveSubscription(ctx.ownerUserId, orgWithTier);
    const syncedOrg = applyEffectiveTierToOrg(orgWithTier, effective);
    const baseLimits = resolvePlanLimits(syncedOrg);
    const { limits, activeAddons } = await applyActiveOrgAddons(ctx.organization.id, baseLimits);

    const [seatsUsed, catalogItems, whatsappSessions, aiRepliesUsed] = await Promise.all([
      countUsedSeats(ctx.organization.id),
      safeCount("products", "user_id", ctx.ownerUserId),
      safeCount("whatsapp_sessions", "user_id", ctx.ownerUserId),
      getMonthlyAiUsage(ctx.organization.id),
    ]);

    const payload = {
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
      expiresAt: effective.expiresAt,
      isExpired: effective.isExpired,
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
      activeAddons,
      canSelfSwitch:
        req.user?.role === "admin" ||
        req.user?.role === "superadmin" ||
        process.env.NODE_ENV !== "production" ||
        process.env.ALLOW_SELF_SERVE_PLAN_SWITCH === "true",
    };

    currentPlanCache.set(user.id, { data: payload, expiresAt: Date.now() + CURRENT_PLAN_CACHE_TTL_MS });
    return res.json({ success: true, data: payload });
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
        ...(targetTier === "free" ? { feature_overrides: {} } : {}),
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

    // SYNC_AFTER_ORG_SWITCH: keep users and subscriptions aligned with organizations
    if (data.owner_user_id) {
      await supabaseAdmin
        .from("users")
        .update({
          plan: targetTier,
          ...(targetTier === "free" ? { expires_at: null } : {}),
        })
        .eq("id", data.owner_user_id);
      await supabaseAdmin
        .from("subscriptions")
        .update({
          plan: targetTier,
          ...(targetTier === "free" ? { end_date: null } : {}),
          status: "active",
        })
        .eq("user_id", data.owner_user_id);
      invalidateSubscriptionCache(String(data.owner_user_id));
      invalidateCurrentPlanCache(String(data.owner_user_id));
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

// ---------------------------------------------------------------------------
// AgentX 2.0 plan_catalog helpers (public catalog + Super-Admin edit API)
// ---------------------------------------------------------------------------
export interface PlanCatalogRow {
  id: string;
  name: string;
  tagline: string;
  monthly_price_mt: number | null;
  annual_discount_rate: number;
  is_price_ref: boolean;
  badge: string | null;
  is_highlighted: boolean;
  sort_order: number;
  max_agents: number;
  max_whatsapp_sessions: number;
  monthly_ai_limit: number | null;
  max_catalog_items: number | null;
  features: string[];
  cta_label: string;
  is_active: boolean;
  updated_at: string;
}

const DEFAULT_CTA_LABELS: Record<BillingTier, string> = {
  free: "Começar grátis",
  essential: "Escolher Essencial",
  growth: "Escolher Crescimento",
  team: "Escolher Coletivo",
  enterprise: "Falar connosco",
};

const DEFAULT_ADMIN_EMAIL = "emersontorres42@gmail.com";

export function isPlatformAdmin(user?: AuthRequest["user"]): boolean {
  if (!user) return false;
  if (user.role === "admin" || user.role === "superadmin") return true;
  const email = (user.email || "").trim().toLowerCase();
  const configured = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  return Boolean(email && (email === configured || email === DEFAULT_ADMIN_EMAIL));
}

function buildFallbackCatalog(): PlanCatalogRow[] {
  const now = new Date().toISOString();
  return PLAN_CATALOG.map((def, idx) => ({
    id: def.id,
    name: def.name,
    tagline: def.tagline,
    monthly_price_mt: def.monthlyPriceMt,
    annual_discount_rate: ANNUAL_DISCOUNT_RATE,
    is_price_ref: def.monthlyPriceMt !== null && def.monthlyPriceMt > 0,
    badge: def.highlighted ? "Mais popular" : null,
    is_highlighted: Boolean(def.highlighted),
    sort_order: idx + 1,
    max_agents: def.maxAgents,
    max_whatsapp_sessions: def.maxWhatsappSessions,
    monthly_ai_limit: def.monthlyAiLimit,
    max_catalog_items: def.maxCatalogItems,
    features: def.highlights,
    cta_label: DEFAULT_CTA_LABELS[def.id],
    is_active: true,
    updated_at: now,
  }));
}

// 5-minute in-memory cache to relieve Supabase FREE/NANO Postgres load
const CATALOG_CACHE_TTL_MS = 5 * 60_000;
const planCatalogCache = new Map<string, { data: PlanCatalogRow[]; expiresAt: number }>();
const addonCatalogCache = new Map<string, { data: AddonCatalogRow[]; expiresAt: number }>();

export function invalidatePlanCatalogCache() {
  planCatalogCache.clear();
}

export function invalidateAddonCatalogCache() {
  addonCatalogCache.clear();
}

export async function fetchPlanCatalog(activeOnly = true): Promise<PlanCatalogRow[]> {
  const cacheKey = activeOnly ? "active" : "all";
  const hit = planCatalogCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    return hit.data;
  }

  if (!supabaseAdmin) return buildFallbackCatalog();
  try {
    let query = supabaseAdmin
      .from("plan_catalog")
      .select(
        "id, name, tagline, monthly_price_mt, annual_discount_rate, is_price_ref, badge, is_highlighted, sort_order, max_agents, max_whatsapp_sessions, monthly_ai_limit, max_catalog_items, features, cta_label, is_active, updated_at",
      )
      .order("sort_order", { ascending: true });
    if (activeOnly) query = query.eq("is_active", true);
    const { data, error } = await query;
    if (error || !Array.isArray(data) || data.length === 0) {
      return hit?.data ?? buildFallbackCatalog();
    }
    const mapped = data.map((row: Record<string, unknown>, idx: number) => ({
      id: String(row.id ?? ""),
      name: String(row.name ?? ""),
      tagline: String(row.tagline ?? ""),
      monthly_price_mt:
        row.monthly_price_mt === null || row.monthly_price_mt === undefined
          ? null
          : Number(row.monthly_price_mt),
      annual_discount_rate:
        typeof row.annual_discount_rate === "number" && Number.isFinite(row.annual_discount_rate)
          ? row.annual_discount_rate
          : ANNUAL_DISCOUNT_RATE,
      is_price_ref: Boolean(row.is_price_ref),
      badge: row.badge ? String(row.badge) : null,
      is_highlighted: Boolean(row.is_highlighted),
      sort_order: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : idx + 1,
      max_agents: Number.isFinite(Number(row.max_agents)) ? Number(row.max_agents) : 1,
      max_whatsapp_sessions: Number.isFinite(Number(row.max_whatsapp_sessions))
        ? Number(row.max_whatsapp_sessions)
        : 1,
      monthly_ai_limit:
        row.monthly_ai_limit === null || row.monthly_ai_limit === undefined
          ? null
          : Number(row.monthly_ai_limit),
      max_catalog_items:
        row.max_catalog_items === null || row.max_catalog_items === undefined
          ? null
          : Number(row.max_catalog_items),
      features: Array.isArray(row.features) ? row.features.map(String) : [],
      cta_label: String(row.cta_label ?? "Escolher plano"),
      is_active: row.is_active !== false,
      updated_at: String(row.updated_at ?? new Date().toISOString()),
    }));
    planCatalogCache.set(cacheKey, { data: mapped, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS });
    return mapped;
  } catch {
    return hit?.data ?? buildFallbackCatalog();
  }
}

export async function handleGetPlanCatalog(_req: AuthRequest, res: Response) {
  try {
    const rows = await fetchPlanCatalog(true);
    return res.json({ success: true, data: rows });
  } catch (err) {
    return handleError(res, err, "Não foi possível carregar o catálogo de planos.");
  }
}

export async function handleAdminUpdatePlan(req: AuthRequest, res: Response) {
  try {
    const user = getUser(req);
    if (!isPlatformAdmin(user)) {
      return res.status(403).json({
        success: false,
        error: "Apenas o administrador da plataforma pode editar planos.",
      });
    }
    if (!supabaseAdmin) {
      throw new OrgError(503, "Base de dados indisponível neste momento.");
    }

    const id = String(req.params.id || "").trim();
    if (!isBillingTier(id)) {
      return res.status(400).json({
        success: false,
        error: "ID de plano inválido.",
      });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (typeof body.name === "string" && body.name.trim()) {
      payload.name = body.name.trim().slice(0, 80);
    }
    if (typeof body.tagline === "string") {
      payload.tagline = body.tagline.trim().slice(0, 240);
    }
    if (body.monthly_price_mt === null) {
      payload.monthly_price_mt = null;
    } else if (body.monthly_price_mt !== undefined) {
      const price = Number(body.monthly_price_mt);
      if (!Number.isFinite(price) || price < 0) {
        return res.status(400).json({ success: false, error: "Preço mensal inválido." });
      }
      payload.monthly_price_mt = Math.round(price);
    }
    if (body.annual_discount_rate !== undefined) {
      const rate = Number(body.annual_discount_rate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 0.9) {
        return res.status(400).json({ success: false, error: "Desconto anual inválido (0 a 0.9)." });
      }
      payload.annual_discount_rate = Number(rate.toFixed(4));
    }
    if (typeof body.is_price_ref === "boolean") {
      payload.is_price_ref = body.is_price_ref;
    }
    if (body.badge === null) {
      payload.badge = null;
    } else if (typeof body.badge === "string") {
      const trimmed = body.badge.trim();
      payload.badge = trimmed ? trimmed.slice(0, 40) : null;
    }
    if (typeof body.is_highlighted === "boolean") {
      payload.is_highlighted = body.is_highlighted;
    }
    if (typeof body.is_active === "boolean") {
      payload.is_active = body.is_active;
    }
    if (body.sort_order !== undefined) {
      const sortOrder = Number(body.sort_order);
      if (Number.isFinite(sortOrder)) payload.sort_order = Math.round(sortOrder);
    }
    if (body.max_agents !== undefined) {
      const val = Number(body.max_agents);
      if (!Number.isFinite(val) || val < 1) {
        return res.status(400).json({ success: false, error: "Lugares de equipa inválidos." });
      }
      payload.max_agents = Math.floor(val);
    }
    if (body.max_whatsapp_sessions !== undefined) {
      const val = Number(body.max_whatsapp_sessions);
      if (!Number.isFinite(val) || val < 1) {
        return res.status(400).json({ success: false, error: "Sessões WhatsApp inválidas." });
      }
      payload.max_whatsapp_sessions = Math.floor(val);
    }
    if (body.monthly_ai_limit === null) {
      payload.monthly_ai_limit = null;
    } else if (body.monthly_ai_limit !== undefined) {
      const val = Number(body.monthly_ai_limit);
      if (!Number.isFinite(val) || val < 0) {
        return res.status(400).json({ success: false, error: "Limite mensal de IA inválido." });
      }
      payload.monthly_ai_limit = Math.floor(val);
    }
    if (body.max_catalog_items === null) {
      payload.max_catalog_items = null;
    } else if (body.max_catalog_items !== undefined) {
      const val = Number(body.max_catalog_items);
      if (!Number.isFinite(val) || val < 0) {
        return res.status(400).json({ success: false, error: "Limite de catálogo inválido." });
      }
      payload.max_catalog_items = Math.floor(val);
    }
    if (Array.isArray(body.features)) {
      payload.features = body.features
        .map((item) => String(item).trim())
        .filter(Boolean)
        .slice(0, 20);
    }
    if (typeof body.cta_label === "string" && body.cta_label.trim()) {
      payload.cta_label = body.cta_label.trim().slice(0, 60);
    }

    const { data, error } = await supabaseAdmin
      .from("plan_catalog")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();

    if (error || !data) {
      console.error("[Admin Plan Catalog Update Error]", error);
      return res.status(500).json({
        success: false,
        error: "Não foi possível guardar alterações em plan_catalog.",
      });
    }

    return res.json({
      success: true,
      message: `Plano ${data.name || id} atualizado.`,
      data,
    });
  } catch (err) {
    return handleError(res, err, "Erro ao atualizar plano no catálogo.");
  }
}

// GET /api/plans/me — resumo do plano atual sincronizado com public.plan_catalog
router.get("/me", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);
    const orgWithTier = ctx.organization as typeof ctx.organization & OrgPlanInput;
    const effective = await resolveEffectiveSubscription(ctx.ownerUserId, orgWithTier);
    const syncedOrg = applyEffectiveTierToOrg(orgWithTier, effective);
    const baseLimits = resolvePlanLimits(syncedOrg);
    const { limits, activeAddons } = await applyActiveOrgAddons(ctx.organization.id, baseLimits);
    const catalog = await fetchPlanCatalog(true);
    const matched = catalog.find((p) => p.id === limits.tier) || null;

    return res.json({
      success: true,
      data: {
        tier: limits.tier,
        plan: {
          id: limits.tier,
          name: matched?.name || limits.planName,
          tagline: matched?.tagline || "",
          monthly_price_mt: matched?.monthly_price_mt ?? null,
          max_agents: matched?.max_agents ?? limits.maxAgents,
          max_whatsapp_sessions: matched?.max_whatsapp_sessions ?? limits.maxWhatsappSessions,
          monthly_ai_limit: matched?.monthly_ai_limit ?? limits.monthlyAiLimit,
          max_catalog_items: matched?.max_catalog_items ?? limits.maxCatalogItems,
        },
        limits: {
          ...limits,
          planName: matched?.name || limits.planName,
        },
        activeAddons,
        isAdmin: isPlatformAdmin(user),
      },
    });
  } catch (err) {
    return handleError(res, err, "Não foi possível obter o teu plano atual.");
  }
});


export interface AddonCatalogRow {
  id: string;
  name: string;
  description: string | null;
  addon_type: string;
  metric_key: string | null;
  increment_value: number;
  feature_key: string | null;
  monthly_price_mt: number;
  is_active: boolean;
  sort_order: number;
}

export async function fetchAddonCatalog(activeOnly = true): Promise<AddonCatalogRow[]> {
  const cacheKey = activeOnly ? "active" : "all";
  const hit = addonCatalogCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    return hit.data;
  }
  if (!supabaseAdmin) return [];
  let q = supabaseAdmin
    .from("addon_catalog")
    .select("*")
    .order("sort_order", { ascending: true });
  if (activeOnly) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error || !Array.isArray(data)) return hit?.data ?? [];
  const mapped = data.map((r: any, idx: number) => ({
    id: String(r.id),
    name: String(r.name || r.id),
    description: r.description ? String(r.description) : null,
    addon_type: String(r.addon_type || "capacity"),
    metric_key: r.metric_key ? String(r.metric_key) : null,
    increment_value: Number(r.increment_value ?? 1),
    feature_key: r.feature_key ? String(r.feature_key) : null,
    monthly_price_mt: Number(r.monthly_price_mt ?? 0),
    is_active: r.is_active !== false,
    sort_order: Number.isFinite(Number(r.sort_order)) ? Number(r.sort_order) : idx + 1,
  }));
  addonCatalogCache.set(cacheKey, { data: mapped, expiresAt: Date.now() + CATALOG_CACHE_TTL_MS });
  return mapped;
}

export async function handleGetAddonCatalog(_req: AuthRequest, res: Response) {
  try {
    const data = await fetchAddonCatalog(true);
    return res.json({ success: true, data });
  } catch (err) {
    return handleError(res, err, "Não foi possível carregar os add-ons.");
  }
}

export async function applyActiveOrgAddons(
  orgId: string,
  baseLimits: ReturnType<typeof resolvePlanLimits>,
) {
  if (!supabaseAdmin || !orgId) return { limits: baseLimits, activeAddons: [] as any[] };
  try {
    const nowIso = new Date().toISOString();
    const { data: rows, error } = await supabaseAdmin
      .from("organization_addons")
      .select("id, addon_id, quantity, status, starts_at, expires_at, source_request_id")
      .eq("organization_id", orgId)
      .eq("status", "active");
    if (error || !Array.isArray(rows) || rows.length === 0) {
      return { limits: baseLimits, activeAddons: [] as any[] };
    }
    const active = rows.filter((r: any) => !r.expires_at || String(r.expires_at) > nowIso);
    if (active.length === 0) return { limits: baseLimits, activeAddons: [] as any[] };

    const catalog = await fetchAddonCatalog(false);
    const byId = new Map(catalog.map((c) => [c.id, c]));

    const next = {
      ...baseLimits,
      features: { ...baseLimits.features },
    };
    const activeAddons: any[] = [];

    for (const row of active) {
      const cat = byId.get(String(row.addon_id));
      if (!cat) continue;
      const qty = Math.max(1, Math.floor(Number(row.quantity || 1)));
      const inc = Number(cat.increment_value || 0) * qty;
      if (cat.addon_type === "feature" && cat.feature_key) {
        (next.features as Record<string, boolean>)[cat.feature_key] = true;
      } else if (cat.metric_key === "max_whatsapp_sessions") {
        next.maxWhatsappSessions += inc;
      } else if (cat.metric_key === "max_agents") {
        next.maxAgents += inc;
      } else if (cat.metric_key === "monthly_ai_limit" && next.monthlyAiLimit !== null) {
        next.monthlyAiLimit += inc;
      }
      activeAddons.push({ ...row, quantity: qty, catalog: cat });
    }
    return { limits: next, activeAddons };
  } catch {
    return { limits: baseLimits, activeAddons: [] as any[] };
  }
}

export default router;

const VALID_TIERS = new Set(["free", "essential", "growth", "team", "enterprise"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeMonthKey(tz = "Africa/Maputo"): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit" }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? String(new Date().getUTCFullYear());
  const m = parts.find((p) => p.type === "month")?.value ?? String(new Date().getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export async function adminListOrganizationsHandler(req: AuthRequest, res: Response) {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Super-Admin." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const { data: orgs, error: orgErr } = await supabaseAdmin
      .from("organizations")
      .select("id, name, slug, owner_user_id, plan, billing_tier, max_agents, max_whatsapp_sessions, monthly_ai_limit, feature_overrides, updated_at")
      .order("name", { ascending: true });
    if (orgErr) throw orgErr;

    const { data: owners } = await supabaseAdmin
      .from("organization_members")
      .select("organization_id, email, display_name")
      .eq("role", "owner");
    const ownerByOrg = new Map<string, { email: string | null; display_name: string | null }>();
    for (const r of owners || []) {
      if (r?.organization_id && !ownerByOrg.has(r.organization_id)) {
        ownerByOrg.set(r.organization_id, { email: r.email || null, display_name: r.display_name || null });
      }
    }

    const missingIds = (orgs || [])
      .filter((o: any) => o.owner_user_id && !ownerByOrg.get(o.id)?.email)
      .map((o: any) => String(o.owner_user_id));
    const userById = new Map<string, { email: string | null; name: string | null }>();
    if (missingIds.length > 0) {
      try {
        const { data: users } = await supabaseAdmin.from("users").select("id, email, name").in("id", missingIds);
        for (const u of users || []) userById.set(String(u.id), { email: u.email || null, name: u.name || null });
      } catch { /* ignore if public.users differs */ }
    }

    const monthKey = typeof getCurrentMonthKey === "function" ? getCurrentMonthKey() : safeMonthKey();
    const usageByOrg = new Map<string, number>();
    try {
      const { data: usage } = await supabaseAdmin
        .from("organization_ai_usage")
        .select("organization_id, ai_replies_used")
        .eq("month_key", monthKey);
      for (const u of usage || []) usageByOrg.set(String(u.organization_id), Number(u.ai_replies_used || 0));
    } catch { /* soft-fail */ }

    const data = (orgs || []).map((o: any) => {
      const m = ownerByOrg.get(o.id);
      const u = o.owner_user_id ? userById.get(String(o.owner_user_id)) : undefined;
      return { ...o, owner_email: m?.email ?? u?.email ?? null, owner_name: m?.display_name ?? u?.name ?? null, ai_replies_used: usageByOrg.get(o.id) ?? 0 };
    });
    return res.json({ success: true, monthKey, data });
  } catch (err) {
    console.error("[AdminPlans] list orgs error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível carregar as organizações." });
  }
}

export async function adminUpdateOrganizationPlanHandler(req: AuthRequest, res: Response) {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Super-Admin." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const orgId = String(req.params.id || "").trim();
    if (!UUID_RE.test(orgId)) return res.status(400).json({ success: false, error: "ID de organização inválido." });

    const billing_tier = String(req.body?.billing_tier || "").trim().toLowerCase();
    if (!VALID_TIERS.has(billing_tier)) return res.status(400).json({ success: false, error: "Plano inválido." });

    const max_agents = Number(req.body?.max_agents);
    const max_whatsapp_sessions = Number(req.body?.max_whatsapp_sessions);
    const rawAi = req.body?.monthly_ai_limit;
    const monthly_ai_limit = rawAi === null || rawAi === "" || rawAi === undefined ? null : Number(rawAi);

    if (!Number.isInteger(max_agents) || max_agents < 1) return res.status(400).json({ success: false, error: "Lugares tem de ser >= 1." });
    if (!Number.isInteger(max_whatsapp_sessions) || max_whatsapp_sessions < 1) return res.status(400).json({ success: false, error: "Sessões WhatsApp tem de ser >= 1." });
    if (monthly_ai_limit !== null && (!Number.isInteger(monthly_ai_limit) || monthly_ai_limit < 0)) {
      return res.status(400).json({ success: false, error: "Limite IA/mês inválido." });
    }

    const legacyPlan = billing_tier === "team" ? "team" : billing_tier === "enterprise" ? "enterprise" : "individual";
    const allowedOverrideKeys = new Set([
      "google_calendar",
      "schedule_posts",
      "groups",
      "billing_subscriptions",
      "team_inbox",
      "multi_whatsapp",
      "pos",
      "pages",
    ]);
    let nextOverrides: Record<string, boolean> | undefined;
    if (req.body?.feature_overrides && typeof req.body.feature_overrides === "object") {
      nextOverrides = {};
      for (const [k, v] of Object.entries(req.body.feature_overrides as Record<string, unknown>)) {
        if (allowedOverrideKeys.has(k) && typeof v === "boolean") {
          nextOverrides[k] = v;
        }
      }
    }

    const { data, error } = await supabaseAdmin
      .from("organizations")
      .update({
        billing_tier,
        plan: legacyPlan,
        max_agents,
        max_whatsapp_sessions,
        monthly_ai_limit,
        ...(nextOverrides !== undefined
          ? { feature_overrides: nextOverrides }
          : billing_tier === "free"
            ? { feature_overrides: {} }
            : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", orgId)
      .select("id, name, slug, owner_user_id, plan, billing_tier, max_agents, max_whatsapp_sessions, monthly_ai_limit, feature_overrides, updated_at")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Organização não encontrada." });

    // SYNC_AFTER_ADMIN_ORG_UPDATE: keep users and subscriptions aligned on admin org tier change
    if (data.owner_user_id) {
      await supabaseAdmin
        .from("users")
        .update({
          plan: billing_tier,
          ...(billing_tier === "free" ? { expires_at: null } : {}),
        })
        .eq("id", data.owner_user_id);
      const { error: subSyncErr } = await supabaseAdmin
        .from("subscriptions")
        .update({
          plan: billing_tier,
          ...(billing_tier === "free" ? { end_date: null, status: "inactive" } : { status: "active" }),
        })
        .eq("user_id", data.owner_user_id);
      if (subSyncErr) {
        console.warn("[AdminPlans] Could not sync subscriptions row:", subSyncErr.message);
      }
      invalidateSubscriptionCache(String(data.owner_user_id));
      invalidateCurrentPlanCache(String(data.owner_user_id));
    }

    return res.json({ success: true, message: `Plano de ${data.name || data.slug} atualizado!`, data });
  } catch (err) {
    console.error("[AdminPlans] update org error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível atualizar a organização." });
  }
}

export async function adminListAddonsHandler(req: AuthRequest, res: Response) {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Super-Admin." });
    const data = await fetchAddonCatalog(false);
    return res.json({ success: true, data });
  } catch (err) {
    console.error("[AdminPlans] list addons error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível carregar o catálogo de add-ons." });
  }
}

export async function adminUpdateAddonHandler(req: AuthRequest, res: Response) {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Super-Admin." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const id = String(req.params.id || "").trim();
    if (!id) return res.status(400).json({ success: false, error: "ID de add-on inválido." });

    const body = req.body ?? {};
    const name = String(body.name || "").trim().slice(0, 120);
    if (!name) return res.status(400).json({ success: false, error: "Indica o nome do add-on." });

    const monthly_price_mt = Math.max(0, Number(body.monthly_price_mt ?? 0));
    if (!Number.isFinite(monthly_price_mt)) {
      return res.status(400).json({ success: false, error: "Preço mensal inválido." });
    }

    const sort_order = Math.floor(Number(body.sort_order ?? 0)) || 0;
    const { data, error } = await supabaseAdmin
      .from("addon_catalog")
      .update({
        name,
        description: typeof body.description === "string" ? body.description.trim().slice(0, 400) : "",
        monthly_price_mt,
        is_active: body.is_active !== false,
        sort_order,
      })
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Add-on não encontrado." });

    invalidateAddonCatalogCache();
    return res.json({ success: true, message: `Add-on "${data.name}" atualizado!`, data });
  } catch (err) {
    console.error("[AdminPlans] update addon error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível atualizar o add-on." });
  }
}
