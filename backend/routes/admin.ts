import express from "express";
import { statfs } from "node:fs/promises";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { authorizeAdmin, AuthRequest } from "../middleware/auth.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { encrypt, decrypt } from "../agentManager.ts";

function maskApiKey(raw?: string | null): string | null {
  const k = String(raw || "").trim();
  if (!k) return null;
  if (k.length <= 10) return `${k.slice(0, 2)}••••${k.slice(-2)}`;
  return `${k.slice(0, 6)}••••••${k.slice(-4)}`;
}

async function readStoredGlobalGeminiKey(): Promise<{ key: string | null; updatedAt: string | null }> {
  try {
    const { data } = await supabaseAdmin
      .from("logs")
      .select("metadata, created_at")
      .eq("category", "platform_ai_config")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const enc = (data?.metadata as any)?.encryptedKey;
    if (!enc || typeof enc !== "string") return { key: null, updatedAt: data?.created_at ? String(data.created_at) : null };
    const plain = decrypt(enc).trim();
    return { key: plain || null, updatedAt: data?.created_at ? String(data.created_at) : null };
  } catch {
    return { key: null, updatedAt: null };
  }
}

// Hydrate process.env.GEMINI_API_KEY from panel setting on startup (non-blocking)
void readStoredGlobalGeminiKey().then(({ key }) => {
  if (key) {
    process.env.GEMINI_API_KEY = key;
    console.log("[AdminAI] Loaded global Gemini API key from panel config.");
  }
});

const router = express.Router();

// Apply authorizeAdmin middleware to all routes in this router
router.use(authorizeAdmin);

router.get("/keys", async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("license_keys")
      .select("id, code, duration_days, plan, is_used, created_at")
      .order("created_at", { ascending: false });
      
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to fetch keys:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/keys", async (req, res) => {
  const { code, duration_days, plan } = req.body;
  
  if (!code) {
    return res.status(400).json({ success: false, error: "O código da licença é obrigatório." });
  }

  const duration = parseInt(String(duration_days));
  if (isNaN(duration) || duration <= 0) {
    return res.status(400).json({ success: false, error: "A duração em dias deve ser um número positivo." });
  }

  try {
    // Validate against AgentX 2.0 plan_catalog (accepts legacy Starter/Pro/Premium too)
    const AGENTX_VALID_KEY_TIERS = new Set(["free", "essential", "growth", "team", "enterprise"]);
    const LEGACY_MAP: Record<string, string> = {
      starter: "essential",
      pro: "growth",
      premium: "team",
      gratuito: "free",
      essencial: "essential",
      crescimento: "growth",
      coletivo: "team",
      "pacote coletivo": "team",
    };
    const rawKeyPlan = String(plan || "growth").trim().toLowerCase();
    const resolvedKeyPlan = AGENTX_VALID_KEY_TIERS.has(rawKeyPlan)
      ? rawKeyPlan
      : (LEGACY_MAP[rawKeyPlan] || "");

    if (!resolvedKeyPlan) {
      return res.status(400).json({ success: false, error: "Plano inválido." });
    }

    // Optional legacy plan_id lookup (only for backwards compatibility if table/row exists)
    let legacyPlanId: string | null = null;
    try {
      const { data: legacyRow } = await supabaseAdmin
        .from("plans")
        .select("id")
        .eq("name", plan || "Premium")
        .maybeSingle();
      legacyPlanId = legacyRow?.id ?? null;
    } catch { /* ignore */ }
    const planData = { id: legacyPlanId };

    const { data, error } = await supabaseAdmin.from("license_keys").insert({
      code,
      duration_days: duration,
      plan: resolvedKeyPlan,
      is_used: false,
      created_at: new Date().toISOString(),
    }).select("id, code, duration_days, plan, is_used, created_at").single();

    if (error) {
      if (error.code === "23505") {
        return res.status(400).json({ success: false, error: "Este código de licença já existe." });
      }
      throw error;
    }
    
    if (!data) {
      throw new Error("Não foi possível recuperar os dados da senha gerada.");
    }

    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to generate key:", err);
    res.status(500).json({ success: false, error: err.message || "Erro interno ao gerar senha." });
  }
});

router.delete("/keys/:id", async (req, res) => {
  const { id } = req.params;
  
  try {
    const { error } = await supabaseAdmin
      .from("license_keys")
      .delete()
      .eq("id", id);
      
    if (error) throw error;
    
    res.json({ success: true });
  } catch (err: any) {
    console.error("Failed to delete key:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Plan Management Routes
router.get("/plans", async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("plans")
      .select("*")
      .order("price", { ascending: true });
      
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to fetch plans:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/plans/:id", async (req, res) => {
  const { id } = req.params;
    const { max_connections, max_contacts, max_messages_per_day, ai_enabled, automation_level, price } = req.body;
    
    // Ensure we only update the fields we expect, using the correct database column names
    const updateData = {
      max_connections: Number(max_connections),
      max_contacts: Number(max_contacts),
      max_messages_per_day: Number(max_messages_per_day),
      ai_enabled: Boolean(ai_enabled),
      automation_level: automation_level,
      price: Number(price)
    };
  
  try {
    const { data, error } = await supabaseAdmin
      .from("plans")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();
      
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to update plan:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/plans", async (req, res) => {
  const { name, max_connections, max_contacts, max_messages_per_day, ai_enabled, automation_level, price } = req.body;
  if (!name) {
    return res.status(400).json({ success: false, error: "Nome do plano é obrigatório" });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("plans")
      .insert({
        name,
        max_connections: Number(max_connections) || 1,
        max_contacts: Number(max_contacts) || 500,
        max_messages_per_day: Number(max_messages_per_day) || 150,
        ai_enabled: Boolean(ai_enabled),
        automation_level: automation_level || "basic",
        price: Number(price) || 0
      })
      .select()
      .single();

    if (error) throw error;
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to create plan:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// User Management Routes
router.get("/users", async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("users")
      .select("*")
      .order("created_at", { ascending: false });
      
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to fetch users:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

const normalizePackNiche = (raw: unknown): string | null => {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s || s === "null" || s === "none") return null;
  return s.slice(0, 40);
};
const isMissingNicheCol = (err: unknown) => {
  const code = String((err as { code?: string })?.code || "");
  const msg = String((err as { message?: string })?.message || "");
  return code === "42703" || code === "PGRST204" || /niche/i.test(msg);
};

// Pack Management Routes
router.post("/packs", async (req, res) => {
  const { name, description, is_public, niche } = req.body;
  
  if (!name) {
    return res.status(400).json({ success: false, error: "Nome do pack é obrigatório." });
  }

  try {
    const baseRow = {
      name,
      description: description || "",
      is_public: is_public !== undefined ? is_public : true,
      created_at: new Date().toISOString()
    };
    const packNiche = normalizePackNiche(niche);
    let { data, error } = await supabaseAdmin
      .from("model_packs")
      .insert(packNiche ? { ...baseRow, niche: packNiche } : baseRow)
      .select()
      .single();
    if (error && isMissingNicheCol(error)) {
      const legacy = await supabaseAdmin.from("model_packs").insert(baseRow).select().single();
      data = legacy.data;
      error = legacy.error;
    }
      
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to create pack:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.patch("/packs/:id", async (req, res) => {
  const { id } = req.params;
  const { name, description, is_public, niche } = req.body;
  const patch: Record<string, unknown> = {};
  if (name !== undefined) patch.name = String(name).trim();
  if (description !== undefined) patch.description = String(description);
  if (typeof is_public === "boolean") patch.is_public = is_public;
  if (niche !== undefined) patch.niche = normalizePackNiche(niche);
  try {
    let { data, error } = await supabaseAdmin
      .from("model_packs")
      .update(patch)
      .eq("id", id)
      .select()
      .single();
    if (error && isMissingNicheCol(error)) {
      const { niche: _ignore, ...legacyPatch } = patch;
      if (!Object.keys(legacyPatch).length) {
        return res.status(503).json({ success: false, error: "Executa a migração 51_model_packs_niche.sql no Supabase para guardar o modo do pack." });
      }
      const legacy = await supabaseAdmin.from("model_packs").update(legacyPatch).eq("id", id).select().single();
      data = legacy.data;
      error = legacy.error;
    }
    if (error) throw error;
    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to update pack:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/packs/:packId/items", async (req, res) => {
  const { packId } = req.params;
  try {
    const { data, error } = await supabaseAdmin
      .from("model_items")
      .select("id, pack_id, trigger, response_text, match_type, response_type, audio_url")
      .eq("pack_id", packId)
      .order("id", { ascending: true });
    if (error) throw error;
    return res.json({ success: true, data: data ?? [] });
  } catch (err: any) {
    console.error("Failed to fetch pack items:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.put("/packs/:packId/items/:itemId", async (req, res) => {
  const { packId, itemId } = req.params;
  const { trigger, response, response_text, match_type } = req.body;
  const nextResponse = response !== undefined ? response : response_text;
  const patch: Record<string, unknown> = {};
  if (trigger !== undefined) patch.trigger = String(trigger).trim();
  if (nextResponse !== undefined) patch.response_text = String(nextResponse);
  if (match_type !== undefined) patch.match_type = String(match_type);
  try {
    const { data, error } = await supabaseAdmin
      .from("model_items")
      .update(patch)
      .eq("id", itemId)
      .eq("pack_id", packId)
      .select("id, pack_id, trigger, response_text, match_type, response_type, audio_url")
      .single();
    if (error) throw error;
    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to update pack item:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.delete("/packs/:packId/items/:itemId", async (req, res) => {
  const { packId, itemId } = req.params;
  try {
    const { error } = await supabaseAdmin
      .from("model_items")
      .delete()
      .eq("id", itemId)
      .eq("pack_id", packId);
    if (error) throw error;
    return res.json({ success: true });
  } catch (err: any) {
    console.error("Failed to delete pack item:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

router.delete("/packs/:id", async (req, res) => {
  const { id } = req.params;
  
  try {
    const { error } = await supabaseAdmin
      .from("model_packs")
      .delete()
      .eq("id", id);
      
    if (error) throw error;
    
    res.json({ success: true });
  } catch (err: any) {
    console.error("Failed to delete pack:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete("/users/:id", async (req, res) => {
  const { id } = req.params;
  
  try {
    // Delete from auth.users as well? 
    // Usually we just delete from public.users or mark as inactive.
    // But user asked for "apagar usuário".
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(id);
    if (authError) console.warn("Failed to delete user from auth:", authError);

    const { error } = await supabaseAdmin
      .from("users")
      .delete()
      .eq("id", id);
      
    if (error) throw error;
    
    res.json({ success: true });
  } catch (err: any) {
    console.error("Failed to delete user:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.patch("/users/:id/role", async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;
  
  try {
    const { error } = await supabaseAdmin
      .from("users")
      .update({ role })
      .eq("id", id);
      
    if (error) throw error;
    
    res.json({ success: true });
  } catch (err: any) {
    console.error("Failed to update user role:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.patch("/users/:id/subscription", async (req, res) => {
  const { id } = req.params;
  const { plan, expires_at } = req.body;
  
  try {
    const AGENTX_SUB_VALID_TIERS = new Set(["free", "essential", "growth", "team", "enterprise"]);
    const SUB_LEGACY_MAP: Record<string, string> = {
      free: "free", gratuito: "free", starter: "essential", essential: "essential", essencial: "essential",
      pro: "growth", growth: "growth", crescimento: "growth", premium: "team", team: "team",
      coletivo: "team", "pacote coletivo": "team", enterprise: "enterprise",
    };
    const rawSubPlan = String(plan || "free").trim().toLowerCase();
    const resolvedSubTier = AGENTX_SUB_VALID_TIERS.has(rawSubPlan) ? rawSubPlan : (SUB_LEGACY_MAP[rawSubPlan] || "");
    let legacySubPlanId: string | null = null;
    try {
      const { data: legacyRow } = await supabaseAdmin.from("plans").select("id").eq("name", plan || "Starter").maybeSingle();
      legacySubPlanId = legacyRow?.id ?? null;
    } catch {}
    const planData = { id: legacySubPlanId };
    if (!resolvedSubTier) {
      return res.status(400).json({ success: false, error: "Plano inválido." });
    }
    const resolvedExpiresAt = resolvedSubTier === "free" ? null : (expires_at || null);
    const { error } = await supabaseAdmin
      .from("users")
      .update({ plan: resolvedSubTier, expires_at: resolvedExpiresAt })
      .eq("id", id);
    if (error) throw error;
    const FALLBACK: Record<string, { max_agents: number; max_whatsapp_sessions: number; monthly_ai_limit: number | null }> = {
      free: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 100 },
      essential: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 1000 },
      growth: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 3000 },
      team: { max_agents: 4, max_whatsapp_sessions: 1, monthly_ai_limit: 6000 },
      enterprise: { max_agents: 10, max_whatsapp_sessions: 2, monthly_ai_limit: null },
    };
    let subLimits = FALLBACK[resolvedSubTier] || FALLBACK.free;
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
          monthly_ai_limit: catRow.monthly_ai_limit == null ? null : Number(catRow.monthly_ai_limit),
        };
      }
    } catch {}
    const { error: orgError } = await supabaseAdmin
      .from("organizations")
      .update({
        billing_tier: resolvedSubTier,
        plan: resolvedSubTier === "team" ? "team" : resolvedSubTier === "enterprise" ? "enterprise" : "individual",
        max_agents: subLimits.max_agents,
        max_whatsapp_sessions: subLimits.max_whatsapp_sessions,
        monthly_ai_limit: subLimits.monthly_ai_limit,
        ...(resolvedSubTier === "free" ? { feature_overrides: {} } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("owner_user_id", id);

    if (orgError) throw orgError;
    
    // Also update subscriptions table for consistency
    const { error: subError } = await supabaseAdmin
      .from("subscriptions")
      .update({
        plan: resolvedSubTier,
        plan_id: planData.id,
        end_date: resolvedExpiresAt,
        status: "active",
      })
      .eq("user_id", id);

    if (subError) console.warn("Failed to update subscriptions table:", subError);
    
    res.json({ success: true });
  } catch (err: any) {
    console.error("Failed to update user subscription:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ... existing routes ...

router.post("/packs/import", async (req: AuthRequest, res) => {
  const { name, description, is_public, niche, items } = req.body;

  if (!name || !items || !Array.isArray(items)) {
    return res.status(400).json({ success: false, error: "Nome e lista de itens são obrigatórios." });
  }

  try {
    // 1. Create the pack
    const baseRow = {
      name,
      description: description || "",
      is_public: is_public !== undefined ? is_public : true,
      created_at: new Date().toISOString()
    };
    const packNiche = normalizePackNiche(niche);
    let { data: pack, error: packError } = await supabaseAdmin
      .from("model_packs")
      .insert(packNiche ? { ...baseRow, niche: packNiche } : baseRow)
      .select()
      .single();
    if (packError && isMissingNicheCol(packError)) {
      const legacy = await supabaseAdmin.from("model_packs").insert(baseRow).select().single();
      pack = legacy.data;
      packError = legacy.error;
    }

    if (packError) throw packError;

    // 2. Insert items
    const itemsToInsert = items.map((item: any) => ({
      pack_id: pack.id,
      trigger: item.trigger,
      response_text: item.response || item.response_text,
      match_type: item.match_type || 'exact',
      response_type: item.response_type || 'text',
      audio_url: item.audio_url || null
    }));

    const { error: itemsError } = await supabaseAdmin.from("model_items").insert(itemsToInsert);
    if (itemsError) throw itemsError;

    res.json({ success: true, data: pack });
  } catch (err: any) {
    console.error("Error importing pack:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/packs/:packId/items", async (req: AuthRequest, res) => {
  console.log("Admin pack items route hit for pack:", req.params.packId);
  const { packId } = req.params;
  const items = req.body; // Array of { trigger, response, match_type }

  try {
    const itemsToInsert = items.map((item: any) => ({
      pack_id: packId,
      trigger: item.trigger,
      response_text: item.response, // Mapping 'response' to 'response_text'
      match_type: item.match_type || 'exact',
      response_type: 'text' // Defaulting to text
    }));

    const { error } = await supabaseAdmin.from("model_items").insert(itemsToInsert);
    if (error) throw error;
    
    res.json({ success: true });
  } catch (err: any) {
    console.error("Error adding items to pack:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/settings", async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("global_settings")
      .select("*")
      .single();
      
    if (error && error.code !== "PGRST116" && error.code !== "42P01" && !error.message?.includes("schema cache") && !error.message?.includes("does not exist")) throw error;
    
    res.json({ success: true, data: data || {} });
  } catch (err: any) {
    if (err?.code === '42P01' || err?.message?.includes('does not exist') || err?.message?.includes('schema cache')) {
      return res.json({ success: true, data: {} });
    }
    console.error("Failed to fetch settings:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/settings", async (req, res) => {
  const settings = req.body;
  
  try {
    const { data: existing, error: checkError } = await supabaseAdmin
      .from("global_settings")
      .select("id")
      .maybeSingle();

    if (checkError && checkError.code !== "42P01" && !checkError.message?.includes("schema cache") && !checkError.message?.includes("does not exist")) throw checkError;

    if (checkError?.code === "42P01" || checkError?.message?.includes('does not exist') || checkError?.message?.includes('schema cache')) {
       return res.status(400).json({ success: false, error: "A tabela global_settings não existe no banco de dados. Execute o script SQL no Supabase." });
    }

    let result;
    if (existing) {
      result = await supabaseAdmin
        .from("global_settings")
        .update(settings)
        .eq("id", existing.id)
        .select()
        .single();
    } else {
      result = await supabaseAdmin
        .from("global_settings")
        .insert(settings)
        .select()
        .single();
    }

    if (result.error) throw result.error;
    
    res.json({ success: true, data: result.data });
  } catch (err: any) {
    console.error("Failed to update settings:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/health — System health & queues overview (Admin only)
router.get("/health", async (_req, res) => {
  const mem = process.memoryUsage();
  const toMb = (bytes: number) => Math.round((bytes / 1024 / 1024) * 10) / 10;

  let supabaseOk = false;
  let supabaseLatencyMs: number | null = null;
  let supabaseError: string | undefined;
  let totalSessions = 0;
  let connected = 0;
  let scheduledPending = 0;
  let scheduledFailed = 0;
  let reportsFailedToday = 0;
  let recentErrors: Array<{ id: string; category: string; message: string; created_at: string }> = [];
  let revenue = {
    estimatedMrrMt: 0,
    activePaidUsers: 0,
    pendingUpgrades: 0,
    byTier: { free: 0, essential: 0, growth: 0, team: 0, enterprise: 0 } as Record<string, number>,
  };
  let retention = {
    expiringSoon: [] as Array<{ id: string; name: string; email: string; plan: string; expires_at: string; daysLeft: number }>,
    recentlyExpired: [] as Array<{ id: string; name: string; email: string; plan: string; expires_at: string; daysAgo: number }>,
  };
  let disk: { totalGb: number; usedGb: number; freeGb: number; usedPct: number; alert: boolean } | null = null;

  try {
    const fsStats = await statfs(process.platform === "win32" ? process.cwd() : "/");
    const totalBytes = Number(fsStats.blocks) * Number(fsStats.bsize);
    const freeBytes = Number(fsStats.bavail) * Number(fsStats.bsize);
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const toGb = (b: number) => Number((b / (1024 ** 3)).toFixed(1));
    const usedPct = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;
    disk = {
      totalGb: toGb(totalBytes),
      usedGb: toGb(usedBytes),
      freeGb: toGb(freeBytes),
      usedPct,
      alert: usedPct >= 80,
    };
  } catch {
    disk = null;
  }

  try {
    const start = Date.now();
    const { error: pingErr } = await supabaseAdmin.from("users").select("id").limit(1);
    supabaseLatencyMs = Date.now() - start;
    supabaseOk = !pingErr;
    if (pingErr) supabaseError = pingErr.message;

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const [
      sessionsRes,
      pendingMsgRes,
      pendingStatusRes,
      failedMsgRes,
      failedStatusRes,
      reportsFailRes,
      errorsRes,
      usersPlanRes,
      pendingUpgradesRes,
    ] = await Promise.all([
      supabaseAdmin.from("whatsapp_sessions").select("user_id"),
      supabaseAdmin.from("scheduled_messages").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabaseAdmin.from("scheduled_status").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabaseAdmin.from("scheduled_messages").select("id", { count: "exact", head: true }).eq("status", "failed"),
      supabaseAdmin.from("scheduled_status").select("id", { count: "exact", head: true }).eq("status", "failed"),
      supabaseAdmin.from("niche_report_logs").select("id", { count: "exact", head: true }).eq("status", "failed").gte("sent_at", todayStart.toISOString()),
      supabaseAdmin.from("logs").select("id, category, message, created_at").eq("level", "error").order("created_at", { ascending: false }).limit(15),
      supabaseAdmin.from("users").select("id, email, name, role, plan, expires_at"),
      supabaseAdmin.from("plan_upgrade_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);

    const TIER_PRICES: Record<string, number> = {
      essential: 790,
      starter: 790,
      growth: 1490,
      pro: 1490,
      team: 2990,
      premium: 2990,
      enterprise: 0,
    };
    const nowMs = Date.now();
    const DAY_MS = 24 * 60 * 60 * 1000;
    for (const u of (usersPlanRes.data ?? []) as Array<{
      id?: string;
      email?: string;
      name?: string;
      role?: string;
      plan?: string;
      expires_at?: string | null;
    }>) {
      if (u.role === "admin" || u.role === "superadmin") continue;
      const raw = String(u.plan || "free").trim().toLowerCase();
      const expMs = u.expires_at ? new Date(String(u.expires_at)).getTime() : NaN;
      const isPaidTier = raw !== "free" && raw !== "gratuito";
      const expired = Boolean(isPaidTier && Number.isFinite(expMs) && expMs < nowMs);

      if (isPaidTier && Number.isFinite(expMs) && u.id) {
        const displayName = (u.name && u.name.trim()) || (u.email || "").split("@")[0] || "Cliente";
        if (expired && nowMs - expMs <= 30 * DAY_MS) {
          retention.recentlyExpired.push({
            id: String(u.id),
            name: displayName,
            email: String(u.email || ""),
            plan: raw,
            expires_at: String(u.expires_at),
            daysAgo: Math.max(0, Math.floor((nowMs - expMs) / DAY_MS)),
          });
        } else if (!expired && expMs - nowMs <= 7 * DAY_MS) {
          retention.expiringSoon.push({
            id: String(u.id),
            name: displayName,
            email: String(u.email || ""),
            plan: raw,
            expires_at: String(u.expires_at),
            daysLeft: Math.max(0, Math.ceil((expMs - nowMs) / DAY_MS)),
          });
        }
      }

      if (!isPaidTier || expired) {
        revenue.byTier.free++;
      } else if (raw === "essential" || raw === "starter") {
        revenue.byTier.essential++;
        revenue.activePaidUsers++;
        revenue.estimatedMrrMt += TIER_PRICES[raw] || 0;
      } else if (raw === "growth" || raw === "pro") {
        revenue.byTier.growth++;
        revenue.activePaidUsers++;
        revenue.estimatedMrrMt += TIER_PRICES[raw] || 0;
      } else if (raw === "team" || raw === "premium") {
        revenue.byTier.team++;
        revenue.activePaidUsers++;
        revenue.estimatedMrrMt += TIER_PRICES[raw] || 0;
      } else if (raw === "enterprise") {
        revenue.byTier.enterprise++;
        revenue.activePaidUsers++;
      }
    }
    retention.expiringSoon.sort((a, b) => a.daysLeft - b.daysLeft);
    retention.recentlyExpired.sort((a, b) => a.daysAgo - b.daysAgo);
    retention.expiringSoon = retention.expiringSoon.slice(0, 20);
    retention.recentlyExpired = retention.recentlyExpired.slice(0, 20);
    revenue.pendingUpgrades = pendingUpgradesRes.count ?? 0;

    const sessions = (sessionsRes.data ?? []) as Array<{ user_id?: string }>;
    totalSessions = sessions.length;
    connected = whatsappManager.getTotalConnectedSessionsCount();
    scheduledPending = (pendingMsgRes.count ?? 0) + (pendingStatusRes.count ?? 0);
    scheduledFailed = (failedMsgRes.count ?? 0) + (failedStatusRes.count ?? 0);
    reportsFailedToday = reportsFailRes.count ?? 0;
    recentErrors = (errorsRes.data ?? []) as typeof recentErrors;
  } catch (err: any) {
    supabaseError = err?.message || "Erro ao consultar Supabase";
  }

  return res.json({
    success: true,
    data: {
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      memoryMb: {
        rss: toMb(mem.rss),
        heapUsed: toMb(mem.heapUsed),
        heapTotal: toMb(mem.heapTotal),
      },
      services: {
        supabase: { ok: supabaseOk, latencyMs: supabaseLatencyMs, ...(supabaseError ? { error: supabaseError } : {}) },
        resend: {
          configured: Boolean(process.env.RESEND_API_KEY?.trim()),
          from: process.env.ALERT_EMAIL_FROM?.trim() || "AgentX <alertas@agentx.kazix.site>",
        },
        geminiEnv: {
          configured: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()),
        },
      },
      whatsapp: {
        totalSessions,
        connected,
        disconnected: Math.max(0, totalSessions - connected),
      },
      queues: {
        scheduledPending,
        scheduledFailed,
        reportsFailedToday,
      },
      revenue,
      retention,
      disk,
      recentErrors,
    },
  });
});

router.get("/ai-key", async (_req, res) => {
  const stored = await readStoredGlobalGeminiKey();
  const envKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || "";
  const activeKey = stored.key || envKey;
  return res.json({
    success: true,
    data: {
      configured: Boolean(activeKey),
      source: stored.key ? "panel" : envKey ? "env" : "none",
      masked: maskApiKey(activeKey),
      updatedAt: stored.updatedAt,
    },
  });
});

router.put("/ai-key", async (req: AuthRequest, res) => {
  const rawKey = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
  if (!rawKey || rawKey.length < 15) {
    return res.status(400).json({ success: false, error: "Indica uma chave de API Gemini válida." });
  }
  try {
    const encryptedKey = encrypt(rawKey);
    const { error } = await supabaseAdmin.from("logs").insert({
      user_id: req.user?.id ?? null,
      level: "info",
      category: "platform_ai_config",
      message: `Chave global Gemini atualizada pelo admin (${maskApiKey(rawKey)}).`,
      metadata: { encryptedKey },
    });
    if (error) throw error;
    process.env.GEMINI_API_KEY = rawKey;
    return res.json({
      success: true,
      message: "Chave global Gemini guardada e ativa imediatamente!",
      data: {
        configured: true,
        source: "panel",
        masked: maskApiKey(rawKey),
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    console.error("[AdminAI] Failed to save global key:", err?.message || err);
    return res.status(500).json({ success: false, error: "Não foi possível guardar a chave global." });
  }
});

router.delete("/ai-key", async (req: AuthRequest, res) => {
  try {
    await supabaseAdmin.from("logs").insert({
      user_id: req.user?.id ?? null,
      level: "info",
      category: "platform_ai_config",
      message: "Chave global Gemini removida do painel pelo admin.",
      metadata: { encryptedKey: null },
    });
    delete process.env.GEMINI_API_KEY;
    return res.json({
      success: true,
      message: "Chave global removida.",
      data: { configured: false, source: "none", masked: null, updatedAt: null },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Não foi possível remover a chave." });
  }
});

export default router;
