import { supabaseAdmin } from "../supabaseAdmin.ts";
import { resolveEffectiveSubscription } from "../services/subscriptionResolver.ts";
import { getTierContactLimits, PLAN_DEFINITIONS } from "../config/plans.ts";

export interface PlanConfig {
  id: string;
  name: string;
  max_connections: number;
  max_contacts: number;
  max_messages_per_day: number;
  ai_enabled: boolean;
  automation_level: string;
  price: number;
}

export const getPlan = async (userId: string): Promise<PlanConfig | null> => {
  try {
    // Check if user is admin
    const { data: profile } = await supabaseAdmin
      .from("users")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (profile?.role === "admin" || profile?.role === "superadmin") {
      return {
        id: "admin-plan",
        name: "Admin",
        max_connections: 999,
        max_contacts: 999999,
        max_messages_per_day: 999999,
        ai_enabled: true,
        automation_level: "advanced",
        price: 0
      };
    }

    // 1. Get active subscription safely
    const { data: subs } = await supabaseAdmin
      .from("subscriptions")
      .select("plan_id, status, end_date")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(1);

    const sub = subs?.[0];

    // 2. Resolve effective tier (accounts for org billing_tier, activation codes, and expirations)
    const effective = await resolveEffectiveSubscription(userId);
    const tierDef = PLAN_DEFINITIONS[effective.tier] ?? PLAN_DEFINITIONS.free;
    const tierLimits = getTierContactLimits(effective.tier);

    // 3. Load legacy plan row if present, and never downgrade limits below the effective tier
    let legacyPlan: PlanConfig | null = null;
    if (sub && sub.plan_id && (!sub.end_date || new Date(sub.end_date) > new Date())) {
      const { data: plan } = await supabaseAdmin
        .from("plans")
        .select("*")
        .eq("id", sub.plan_id)
        .maybeSingle();
      if (plan) legacyPlan = plan;
    }

    return {
      id: legacyPlan?.id || effective.tier,
      name: tierDef.name,
      max_connections: Math.max(Number(legacyPlan?.max_connections || 0), tierDef.maxWhatsappSessions),
      max_contacts: Math.max(Number(legacyPlan?.max_contacts || 0), tierLimits.maxContacts),
      max_messages_per_day: Math.max(Number(legacyPlan?.max_messages_per_day || 0), tierLimits.maxMessagesPerDay),
      ai_enabled: legacyPlan?.ai_enabled ?? true,
      automation_level: tierLimits.automationLevel,
      price: tierDef.monthlyPriceMt,
    };
  } catch (err) {
    console.error("Error fetching plan:", err);
    return null;
  }
};
