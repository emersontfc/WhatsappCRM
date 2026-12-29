import express from "express";
import { GoogleGenAI } from "@google/genai";
import { decrypt, runAI } from "../agentManager.ts";
import { AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { createStandardProfile } from "../services/publicProfile.ts";

const router = express.Router();

router.post("/chat", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

  const { message, agentId } = req.body;
  if (!message) return res.status(400).json({ success: false, error: "Message is required" });

  try {
    let agent;
    if (agentId) {
      const { data } = await supabaseAdmin
        .from("agents")
        .select("*")
        .eq("id", agentId)
        .eq("user_id", userId)
        .single();
      agent = data;
    } else {
      const { data } = await supabaseAdmin
        .from("agents")
        .select("*")
        .eq("user_id", userId)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      agent = data;
    }

    if (!agent) {
      console.log("Agent not found, using default fallback");
      agent = {
        provider: "gemini",
        model: "gemini-3-flash-preview",
        instructions: "Você é um assistente útil."
      };
    }

    const responseText = await runAI(agent, message, []);
    
    // Handle JSON response if AI returns it
    let reply = responseText;
    try {
      // Try to find JSON block if it's wrapped in markdown or other text
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      const jsonStr = jsonMatch ? jsonMatch[0] : responseText;
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object') {
        reply = parsed.reply || "";
      }
    } catch (e) {
      // Not JSON or parsing failed, use original text
    }

    res.json({ reply });
  } catch {
    console.warn("[AI Chat] Unable to generate a reply");
    res.status(503).json({ error: "Não foi possível gerar uma sugestão. Podes escrever a resposta manualmente." });
  }
});

router.post("/suggest", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

  const { messages, context } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ success: false, error: "messages array is required" });
  }

  try {
    // Fetch user's agent config to see if they have their own API key
    const { data: agent } = await supabaseAdmin
      .from("agents")
      .select("*")
      .eq("user_id", userId)
      .eq("provider", "gemini")
      .maybeSingle();

    let apiKey = process.env.GEMINI_API_KEY!;
    if (agent && agent.api_key) {
      apiKey = decrypt(agent.api_key);
    }

    if (!apiKey) {
      return res.status(500).json({ success: false, error: "Gemini API Key missing" });
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = agent?.model || "gemini-3-flash-preview";

    const prompt = `
      Você é um assistente de CRM para WhatsApp do AgentX.
      Analise o histórico de mensagens abaixo e sugira uma resposta curta, profissional e amigável em português de Moçambique.
      
      Contexto do Cliente: ${JSON.stringify(context || {})}
      
      Histórico:
      ${messages.map((m: any) => `${m.type === 'inbound' ? 'Cliente' : 'Você'}: ${m.text}`).join('\n')}
      
      Sugira apenas o texto da resposta, sem comentários adicionais.
    `;

    const result = await ai.models.generateContent({
      model,
      contents: prompt,
    });

    res.json({ success: true, data: { suggestion: result.text } });
  } catch (err: any) {
    console.error("AI suggestion error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

async function readSubscription(userId: string) {
  const { data, error } = await supabaseAdmin.from("subscriptions").select("*, plans(*)")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0] ?? null;
}

async function initializeFreeSubscription(userId: string) {
  const { data: plans, error: planError } = await supabaseAdmin.from("plans").select("id")
    .eq("name", "Free").limit(1);
  if (planError) throw planError;
  const planId = plans?.[0]?.id;
  if (!planId) return null;

  const expiry = new Date();
  expiry.setFullYear(expiry.getFullYear() + 10);
  const { data, error } = await supabaseAdmin.from("subscriptions").upsert({
    user_id: userId,
    plan: "Free",
    plan_id: planId,
    status: "active",
    end_date: expiry.toISOString()
  }, { onConflict: "user_id", ignoreDuplicates: true }).select("*, plans(*)").maybeSingle();
  if (error) throw error;
  if (data?.user_id === userId) return data;
  const existing = await readSubscription(userId);
  if (existing) return existing;
  throw new Error("Subscription write not confirmed");
}

router.get("/subscription", async (req: AuthRequest, res) => {
  const identity = req.user;
  if (!identity?.id) return res.status(401).json({ success: false, error: "Unauthorized" });

  try {
    const [profileResult, currentSubscription, orgTierResult] = await Promise.all([
      supabaseAdmin.from("users").select("*").eq("id", identity.id).maybeSingle(),
      readSubscription(identity.id),
      supabaseAdmin.from("organizations").select("billing_tier").eq("owner_user_id", identity.id).order("updated_at", { ascending: false }).limit(1).maybeSingle()
    ]);
    if (profileResult.error) throw profileResult.error;

    let profile = profileResult.data;
    if (!profile) {
      const email = identity.email?.trim().toLowerCase();
      if (!email) throw new Error("Missing verified profile email");
      profile = await createStandardProfile(identity.id, email);
    }

    const role = profile.role || "user";
    const isAdmin = role === "admin" || role === "superadmin";
    const subscription = currentSubscription ?? (!isAdmin && (!profile.plan || profile.plan === "Free")
      ? await initializeFreeSubscription(identity.id) : null);
    const orgBillingTier = orgTierResult?.data?.billing_tier ? String(orgTierResult.data.billing_tier).trim() : "";
    const profilePlan = profile.plan ? String(profile.plan).trim() : "";
    const subPlan = subscription?.plan ? String(subscription.plan).trim() : "";
    const tierRank = (t: string): number => {
      const k = t.trim().toLowerCase();
      if (k === "enterprise") return 4;
      if (k === "team" || k === "premium") return 3;
      if (k === "growth" || k === "pro") return 2;
      if (k === "essential" || k === "starter") return 1;
      return 0;
    };
    const candidates = [orgBillingTier, profilePlan, subPlan].filter(Boolean);
    const bestPlan = candidates.sort((a, b) => tierRank(b) - tierRank(a))[0] || "free";
    const rawEffectivePlan = isAdmin ? "Admin" : bestPlan;
    const isFreeTier = !isAdmin && ["free", "gratuito"].includes(String(rawEffectivePlan).trim().toLowerCase());
    const rawExpiresAt = isAdmin || isFreeTier ? null : (subscription?.end_date || profile.expires_at || null);
    const isPaidExpired = Boolean(rawExpiresAt && !Number.isNaN(Date.parse(rawExpiresAt)) && Date.parse(rawExpiresAt) <= Date.now());
    const plan = isPaidExpired ? "free" : rawEffectivePlan;
    const effectiveExpiresAt = isAdmin || isFreeTier || isPaidExpired ? null : rawExpiresAt;
    const adminPlanDetails = {
      name: "Admin",
      max_connections: 999,
      max_contacts: 999999,
      max_messages_per_day: 999999,
      ai_enabled: true,
      automation_level: "advanced",
      price: 0
    };
    const planDetails = isAdmin ? adminPlanDetails : (subscription?.plans || {
      name: plan,
      max_connections: 1,
      max_contacts: 50,
      max_messages_per_day: 20,
      ai_enabled: true,
      automation_level: "basic",
      price: 0
    });

    res.set("Cache-Control", "no-store").json({
      success: true,
      data: {
        ...profile,
        plan,
        role,
        active: true,
        expires_at: effectiveExpiresAt,
        subscription,
        planDetails
      }
    });
  } catch (error) {
    console.warn("[AI API] Subscription unavailable", (error as { code?: string })?.code);
    res.status(503).json({ success: false, error: "Não foi possível consultar a subscrição. Tenta novamente." });
  }
});

router.post("/profile", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  const { name, phone, admin_phones } = req.body;

  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  try {
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (phone !== undefined) updateData.phone = phone;
    if (admin_phones !== undefined) updateData.admin_phones = admin_phones;

    const { data, error } = await supabaseAdmin
      .from("users")
      .update(updateData)
      .eq("id", userId)
      .select()
      .single();

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error: any) {
    console.error("[AI API] Error updating profile:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
