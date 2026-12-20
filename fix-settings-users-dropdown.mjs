import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function patchOnce(rel, { marker, target, replacement, label }) {
  const full = path.join(root, rel);
  const src = fs.readFileSync(full, "utf8");
  if (src.includes(marker)) {
    console.log(`[SKIP] ${rel} — ${label}`);
    return;
  }
  const idx = src.indexOf(target);
  if (idx === -1) throw new Error(`[FAIL] ${rel} — anchor not found: ${label}`);
  if (src.indexOf(target, idx + 1) !== -1) throw new Error(`[FAIL] ${rel} — multiple matches: ${label}`);
  fs.writeFileSync(full, src.slice(0, idx) + replacement + src.slice(idx + target.length), "utf8");
  console.log(`[OK]   ${rel} — ${label}`);
}

// 1. src/pages/Settings.tsx — default newKey plan to growth
patchOnce("src/pages/Settings.tsx", {
  marker: 'useState({ duration: "30", plan: "growth" })',
  label: "default newKey plan to growth",
  target: `const [newKey, setNewKey] = useState({ duration: "30", plan: "Premium" });`,
  replacement: `const [newKey, setNewKey] = useState({ duration: "30", plan: "growth" });`,
});

// 2. src/pages/Settings.tsx — replace Users table plan dropdown with AgentX 2.0 tiers
patchOnce("src/pages/Settings.tsx", {
  marker: "const normalizedPlanValue",
  label: "replace Users table dropdown with AgentX 2.0 tiers",
  target: `                          {(user.role === "admin" || user.role === "superadmin") ? (<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold uppercase bg-emerald-100 text-emerald-700">Admin</span>) : (<select
                            className="bg-transparent border-none text-xs font-bold uppercase focus:ring-0 cursor-pointer text-slate-700"
                            value={user.plan || "Free"}
                            onChange={(e) => updateUserSubscription(user.id, e.target.value, user.expires_at)}
                          >
                            {plans.map(plan => (
                              <option key={plan.id} value={plan.name}>{plan.name}</option>
                            ))}
                          </select>)}`,
  replacement: `                          {(user.role === "admin" || user.role === "superadmin") ? (<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold uppercase bg-emerald-100 text-emerald-700">Admin</span>) : (() => {
                            const legacyMap: Record<string, string> = {
                              free: "free",
                              gratuito: "free",
                              starter: "essential",
                              essential: "essential",
                              essencial: "essential",
                              pro: "growth",
                              growth: "growth",
                              crescimento: "growth",
                              premium: "team",
                              team: "team",
                              coletivo: "team",
                              "pacote coletivo": "team",
                              enterprise: "enterprise",
                            };
                            const normalizedPlanValue = legacyMap[String(user.plan || "free").trim().toLowerCase()] || "free";
                            return (
                              <select
                                className="bg-transparent border-none text-xs font-bold uppercase focus:ring-0 cursor-pointer text-slate-700"
                                value={normalizedPlanValue}
                                onChange={(e) => updateUserSubscription(user.id, e.target.value, user.expires_at)}
                              >
                                <option value="free">Gratuito</option>
                                <option value="essential">Essencial</option>
                                <option value="growth">Crescimento</option>
                                <option value="team">Pacote Coletivo</option>
                                <option value="enterprise">Enterprise</option>
                              </select>
                            );
                          })()}`,
});

// 3. backend/routes/admin.ts — PATCH /users/:id/subscription accepts AgentX 2.0 tiers and syncs organizations
patchOnce("backend/routes/admin.ts", {
  marker: "AGENTX_SUB_VALID_TIERS",
  label: "validate subscription plan against AgentX 2.0 tiers and sync org",
  target: `    // Fetch plan_id
    const { data: planData, error: planError } = await supabaseAdmin
      .from("plans")
      .select("id")
      .eq("name", plan || "Starter")
      .single();

    if (planError || !planData) {
      return res.status(400).json({ success: false, error: "Plano inválido." });
    }

    const { error } = await supabaseAdmin
      .from("users")
      .update({
        plan,
        expires_at
      })
      .eq("id", id);`,
  replacement: `    // Validate against AgentX 2.0 tiers (accepts legacy names too)
    const AGENTX_SUB_VALID_TIERS = new Set(["free", "essential", "growth", "team", "enterprise"]);
    const SUB_LEGACY_MAP: Record<string, string> = {
      free: "free",
      gratuito: "free",
      starter: "essential",
      essential: "essential",
      essencial: "essential",
      pro: "growth",
      growth: "growth",
      crescimento: "growth",
      premium: "team",
      team: "team",
      coletivo: "team",
      "pacote coletivo": "team",
      enterprise: "enterprise",
    };
    const rawSubPlan = String(plan || "free").trim().toLowerCase();
    const resolvedSubTier = AGENTX_SUB_VALID_TIERS.has(rawSubPlan)
      ? rawSubPlan
      : (SUB_LEGACY_MAP[rawSubPlan] || "");

    if (!resolvedSubTier) {
      return res.status(400).json({ success: false, error: "Plano inválido." });
    }

    let legacySubPlanId: string | null = null;
    try {
      const { data: legacySubRow } = await supabaseAdmin
        .from("plans")
        .select("id")
        .eq("name", plan || "Starter")
        .maybeSingle();
      legacySubPlanId = legacySubRow?.id ?? null;
    } catch { /* ignore */ }
    const planData = { id: legacySubPlanId };

    const { error } = await supabaseAdmin
      .from("users")
      .update({
        plan: resolvedSubTier,
        expires_at
      })
      .eq("id", id);

    // Sync organization billing_tier and limits from plan_catalog
    const SUB_FALLBACK_LIMITS: Record<string, { max_agents: number; max_whatsapp_sessions: number; monthly_ai_limit: number | null }> = {
      free: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 100 },
      essential: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 1000 },
      growth: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 3000 },
      team: { max_agents: 4, max_whatsapp_sessions: 1, monthly_ai_limit: 6000 },
      enterprise: { max_agents: 10, max_whatsapp_sessions: 2, monthly_ai_limit: null },
    };
    let subLimits = SUB_FALLBACK_LIMITS[resolvedSubTier] || SUB_FALLBACK_LIMITS.free;
    try {
      const { data: catRow } = await supabaseAdmin
        .from("plan_catalog")
        .select("max_agents, max_whatsapp_sessions, monthly_ai_limit")
        .eq("id", resolvedSubTier)
        .maybeSingle();
      if (catRow) {
        subLimits = {
          max_agents: Number(catRow.max_agents ?? subLimits.max_agents),
          max_whatsapp_sessions: Number(catRow.max_whatsapp_sessions ?? subLimits.max_whatsapp_sessions),
          monthly_ai_limit: catRow.monthly_ai_limit === null || catRow.monthly_ai_limit === undefined ? null : Number(catRow.monthly_ai_limit),
        };
      }
    } catch { /* fallback */ }

    const { error: orgSubSyncError } = await supabaseAdmin
      .from("organizations")
      .update({
        billing_tier: resolvedSubTier,
        plan: resolvedSubTier,
        max_agents: subLimits.max_agents,
        max_whatsapp_sessions: subLimits.max_whatsapp_sessions,
        monthly_ai_limit: subLimits.monthly_ai_limit,
        updated_at: new Date().toISOString(),
      })
      .eq("owner_user_id", id);
    if (orgSubSyncError) {
      console.warn("[Admin Subscription] Could not sync organization tier:", orgSubSyncError.message);
    }`,
});

console.log("[DONE] fix-settings-users-dropdown.mjs completed.");
