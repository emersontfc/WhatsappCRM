import { supabaseAdmin } from "../supabaseAdmin.ts";
import { resolvePlanLimits, type OrgPlanInput } from "../config/plans.ts";

export interface AiQuotaStatus {
  allowed: boolean;
  used: number;
  limit: number | null;
}

export function getCurrentMonthKey(tz = "Africa/Maputo"): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === "year")?.value ?? String(new Date().getUTCFullYear());
  const month = parts.find((p) => p.type === "month")?.value ?? String(new Date().getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export async function getMonthlyAiUsage(organizationId: string): Promise<number> {
  if (!supabaseAdmin || !organizationId) return 0;

  try {
    const monthKey = getCurrentMonthKey();
    const { data, error } = await supabaseAdmin
      .from("organization_ai_usage")
      .select("ai_replies_used")
      .eq("organization_id", organizationId)
      .eq("month_key", monthKey)
      .maybeSingle<{ ai_replies_used: number | null }>();

    if (error) {
      console.warn("[AiUsage] Failed to fetch monthly AI usage:", error.message);
      return 0;
    }

    return typeof data?.ai_replies_used === "number" && Number.isFinite(data.ai_replies_used)
      ? Math.max(0, Math.floor(data.ai_replies_used))
      : 0;
  } catch (err) {
    console.warn("[AiUsage] Unexpected error fetching monthly AI usage:", err);
    return 0;
  }
}

export async function checkAiQuota(org: OrgPlanInput & { id: string }): Promise<AiQuotaStatus> {
  const limits = resolvePlanLimits(org);
  const limit = limits.monthlyAiLimit;
  const used = await getMonthlyAiUsage(org.id);

  if (limit === null) {
    return { allowed: true, used, limit: null };
  }

  return {
    allowed: used < limit,
    used,
    limit,
  };
}

export async function incrementAiUsage(organizationId: string): Promise<number> {
  if (!supabaseAdmin || !organizationId) return 0;

  try {
    const targetMonth = getCurrentMonthKey();
    const { data, error } = await supabaseAdmin.rpc("agentx_increment_ai_usage", {
      target_org_id: organizationId,
      target_month: targetMonth,
    });

    if (error) {
      console.warn("[AiUsage] Failed to increment AI usage:", error.message);
      return 0;
    }

    return typeof data === "number" && Number.isFinite(data) ? Math.max(0, Math.floor(data)) : 0;
  } catch (err) {
    console.warn("[AiUsage] Unexpected error incrementing AI usage:", err);
    return 0;
  }
}
