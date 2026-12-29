import crypto from "node:crypto";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { ensureOwnerOrganization } from "./organizations.ts";
import { PLAN_DEFINITIONS, type BillingTier } from "../config/plans.ts";

export type TrialPlan = "essential" | "growth" | "team";

export interface TrialCampaignConfig {
  linkEnabled: boolean;
  botEnabled: boolean;
  trialPlan: TrialPlan;
  durationDays: number;
  maxClaims: number | null;
  claimsUsed: number;
  updatedAt: string | null;
}

const DEFAULT_CONFIG: Omit<TrialCampaignConfig, "claimsUsed" | "updatedAt"> = {
  linkEnabled: false,
  botEnabled: false,
  trialPlan: "growth",
  durationDays: 7,
  maxClaims: null,
};

const VALID_TRIAL_PLANS = new Set<TrialPlan>(["essential", "growth", "team"]);

function normalizeTrialPlan(raw: unknown): TrialPlan {
  const val = String(raw || "growth").trim().toLowerCase() as TrialPlan;
  return VALID_TRIAL_PLANS.has(val) ? val : "growth";
}

function generateTrialCode(): string {
  const chunk = () => crypto.randomBytes(2).toString("hex").toUpperCase();
  return `AGX7-${chunk()}-${chunk()}`;
}

export async function getTrialCampaignConfig(): Promise<TrialCampaignConfig> {
  if (!supabaseAdmin) {
    return { ...DEFAULT_CONFIG, claimsUsed: 0, updatedAt: null };
  }

  try {
    const [{ data: cfgRow }, { count: linkCount }, { count: botCount }] = await Promise.all([
      supabaseAdmin
        .from("logs")
        .select("metadata, created_at")
        .eq("category", "trial_campaign_config")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("logs")
        .select("id", { count: "exact", head: true })
        .eq("category", "trial_claim_link"),
      supabaseAdmin
        .from("logs")
        .select("id", { count: "exact", head: true })
        .eq("category", "trial_claim_bot"),
    ]);

    const m = (cfgRow?.metadata && typeof cfgRow.metadata === "object" ? cfgRow.metadata : {}) as Record<string, any>;
    const rawMax = m.maxClaims;
    const maxClaims = rawMax === null || rawMax === undefined || rawMax === "" ? null : Math.max(1, Math.floor(Number(rawMax)));
    const durationDays = Math.min(30, Math.max(1, Math.floor(Number(m.durationDays ?? DEFAULT_CONFIG.durationDays)) || 7));

    return {
      linkEnabled: Boolean(m.linkEnabled),
      botEnabled: Boolean(m.botEnabled),
      trialPlan: normalizeTrialPlan(m.trialPlan),
      durationDays,
      maxClaims: Number.isFinite(maxClaims as number) ? maxClaims : null,
      claimsUsed: (linkCount ?? 0) + (botCount ?? 0),
      updatedAt: cfgRow?.created_at ? String(cfgRow.created_at) : null,
    };
  } catch (err) {
    console.warn("[TrialCampaign] Failed to load config:", (err as Error)?.message || err);
    return { ...DEFAULT_CONFIG, claimsUsed: 0, updatedAt: null };
  }
}

export async function saveTrialCampaignConfig(
  adminUserId: string,
  input: Record<string, unknown>
): Promise<TrialCampaignConfig> {
  if (!supabaseAdmin) throw new Error("Base de dados indisponível.");
  const current = await getTrialCampaignConfig();

  const rawMax = input.maxClaims;
  const maxClaims =
    rawMax === null || rawMax === "" || rawMax === undefined
      ? null
      : Math.max(1, Math.floor(Number(rawMax)) || 1);

  const next = {
    linkEnabled: input.linkEnabled !== undefined ? Boolean(input.linkEnabled) : current.linkEnabled,
    botEnabled: input.botEnabled !== undefined ? Boolean(input.botEnabled) : current.botEnabled,
    trialPlan: input.trialPlan !== undefined ? normalizeTrialPlan(input.trialPlan) : current.trialPlan,
    durationDays:
      input.durationDays !== undefined
        ? Math.min(30, Math.max(1, Math.floor(Number(input.durationDays)) || 7))
        : current.durationDays,
    maxClaims,
  };

  const { error } = await supabaseAdmin.from("logs").insert({
    user_id: adminUserId,
    level: "info",
    category: "trial_campaign_config",
    message: `Campanha de teste atualizada: link=${next.linkEnabled ? "ON" : "OFF"}, bot=${next.botEnabled ? "ON" : "OFF"}, plano=${next.trialPlan}, dias=${next.durationDays}.`,
    metadata: next,
  });
  if (error) throw error;

  return getTrialCampaignConfig();
}

export async function grantDirectTrial(userId: string, email: string): Promise<{ granted: boolean; reason?: string; plan?: BillingTier; expiresAt?: string }> {
  if (!supabaseAdmin) return { granted: false, reason: "db_unavailable" };

  const cfg = await getTrialCampaignConfig();
  if (!cfg.linkEnabled) return { granted: false, reason: "disabled" };
  if (cfg.maxClaims !== null && cfg.claimsUsed >= cfg.maxClaims) {
    return { granted: false, reason: "limit_reached" };
  }

  // Prevent duplicate trial claims per user
  const { count: existing } = await supabaseAdmin
    .from("logs")
    .select("id", { count: "exact", head: true })
    .eq("category", "trial_claim_link")
    .eq("user_id", userId);
  if ((existing ?? 0) > 0) return { granted: false, reason: "already_claimed" };

  const expiresAt = new Date(Date.now() + cfg.durationDays * 24 * 60 * 60 * 1000).toISOString();
  const def = PLAN_DEFINITIONS[cfg.trialPlan];

  await Promise.all([
    supabaseAdmin
      .from("users")
      .update({ plan: cfg.trialPlan, expires_at: expiresAt })
      .eq("id", userId),
    supabaseAdmin
      .from("subscriptions")
      .update({ plan: cfg.trialPlan, end_date: expiresAt, status: "active" })
      .eq("user_id", userId),
  ]);

  try {
    const { organization } = await ensureOwnerOrganization(userId, email);
    await supabaseAdmin
      .from("organizations")
      .update({
        plan: def.legacyPlan,
        billing_tier: cfg.trialPlan,
        max_agents: def.maxAgents,
        max_whatsapp_sessions: def.maxWhatsappSessions,
        monthly_ai_limit: def.monthlyAiLimit,
        updated_at: new Date().toISOString(),
      })
      .eq("id", organization.id);
  } catch (err) {
    console.warn("[TrialCampaign] Could not sync org during direct trial:", (err as Error)?.message || err);
  }

  await supabaseAdmin.from("logs").insert({
    user_id: userId,
    level: "info",
    category: "trial_claim_link",
    message: `Trial direto ativado (${cfg.trialPlan}, ${cfg.durationDays} dias).`,
    metadata: { plan: cfg.trialPlan, durationDays: cfg.durationDays, expiresAt, email },
  });

  return { granted: true, plan: cfg.trialPlan, expiresAt };
}

export async function handleBotTrialRequest(adminUserId: string, contactPhone: string): Promise<string> {
  if (!supabaseAdmin) {
    return "Não foi possível gerar o código de teste agora. Tenta novamente dentro de instantes.";
  }

  const cfg = await getTrialCampaignConfig();
  const appUrl = (process.env.APP_URL || "https://agentx.kazix.site").replace(/\/+$/, "");

  if (!cfg.botEnabled) {
    return `A campanha de teste grátis já encerrou. Podes criar a tua conta gratuita ou ver os planos em: ${appUrl}/plans`;
  }

  const cleanPhone = String(contactPhone || "").replace(/\D/g, "");
  if (!cleanPhone) {
    return `Não consegui validar o teu número agora. Abre ${appUrl}/plans para começar.`;
  }

  // Check if this phone already received a code
  const { data: prevRows } = await supabaseAdmin
    .from("logs")
    .select("metadata")
    .eq("category", "trial_claim_bot")
    .order("created_at", { ascending: false })
    .limit(500);

  const existing = (prevRows ?? []).find(
    (r: any) => String(r?.metadata?.phone || "") === cleanPhone
  );
  if (existing?.metadata?.code) {
    return (
      `Já tinhas pedido um código de teste grátis!\n\n` +
      `🔑 *Código:* \`${existing.metadata.code}\`\n` +
      `Ativa na tua conta em: ${appUrl}/activate`
    );
  }

  if (cfg.maxClaims !== null && cfg.claimsUsed >= cfg.maxClaims) {
    return `As vagas para o teste grátis desta campanha esgotaram! Podes criar a tua conta gratuita em: ${appUrl}/login`;
  }

  const code = generateTrialCode();
  const planName = PLAN_DEFINITIONS[cfg.trialPlan]?.name || cfg.trialPlan;

  const { error: keyErr } = await supabaseAdmin.from("license_keys").insert({
    code,
    plan: cfg.trialPlan,
    duration_days: cfg.durationDays,
    is_used: false,
  });

  if (keyErr) {
    console.error("[TrialCampaign] Failed to insert license_key:", keyErr.message);
    return "Não foi possível gerar o teu código agora. Tenta novamente dentro de instantes.";
  }

  await supabaseAdmin.from("logs").insert({
    user_id: adminUserId,
    level: "info",
    category: "trial_claim_bot",
    message: `Código de teste (${cfg.trialPlan}, ${cfg.durationDays}d) gerado via WhatsApp para ${cleanPhone}.`,
    metadata: { phone: cleanPhone, code, plan: cfg.trialPlan, durationDays: cfg.durationDays },
  });

  return (
    `🎁 *Teste Grátis AgentX 2.0 (${cfg.durationDays} dias — ${planName})*\n\n` +
    `Aqui está o teu código exclusivo:\n` +
    `🔑 *${code}*\n\n` +
    `1. Cria ou entra na tua conta em ${appUrl}/login\n` +
    `2. Abre ${appUrl}/activate e cola o código acima\n\n` +
    `Boas vendas! Qualquer dúvida, responde aqui.`
  );
}
