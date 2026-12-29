import express from "express";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { authenticate } from "../middleware/auth.ts";
import { createStandardProfile } from "../services/publicProfile.ts";
import { sendPasswordResetEmail, sendVerificationEmail } from "../services/emailService.ts";
import { grantDirectTrial } from "../services/trialCampaign.ts";

const router = express.Router();

function resolvePublicAppUrl(): string {
  return (process.env.APP_URL || "https://agentx.kazix.site").replace(/\/+$/, "");
}

router.get("/plans", async (req, res) => {
  console.log("[Auth Route] Fetching plans...");
  try {
    const { data, error } = await supabaseAdmin
      .from("plans")
      .select("*")
      .order("price", { ascending: true });
      
    if (error) {
      console.error("[Auth Route] Plans fetch error:", error);
      throw error;
    }
    
    console.log("[Auth Route] Plans fetched:", data);
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to fetch plans:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/register", async (req, res) => {
  const { email, password, name, trial } = req.body ?? {};
  if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password ||
      typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ error: "Preenche o e-mail, a palavra-passe e o nome." });
  }
  const address = email.trim().toLowerCase();
  const displayName = name.trim();
  const appUrl = resolvePublicAppUrl();

  try {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: address,
      password,
      email_confirm: false,
      user_metadata: { full_name: displayName }
    });
    if (error?.code === "email_exists" || error?.code === "user_already_exists") {
      return res.status(409).json({ error: "Já existe uma conta com este e-mail. Inicia sessão para continuar." });
    }
    if (error?.code === "weak_password" || error?.code === "email_address_invalid" || error?.code === "validation_failed") {
      return res.status(400).json({ error: "Verifica o formato do e-mail e escolhe uma palavra-passe válida." });
    }
    if (error || !data.user?.id) throw error ?? new Error("Authentication write not confirmed");

    try {
      await createStandardProfile(data.user.id, data.user.email ?? address, displayName);
      if (trial) {
        await grantDirectTrial(data.user.id, data.user.email ?? address);
      }
    } catch (profileError) {
      console.warn("[Auth] Account profile could not be saved", (profileError as { code?: string })?.code);
    }

    // Generate confirmation link and send branded AgentX email via Resend
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: "signup",
      email: address,
      password,
      options: { redirectTo: `${appUrl}/login?verified=1` },
    });

    if (linkErr || !linkData?.properties?.action_link) {
      console.warn("[Auth] Could not generate signup link:", linkErr?.message || "missing action_link");
      return res.status(503).json({
        error: "A conta foi criada, mas não conseguimos enviar o email de confirmação agora. Usa 'Reenviar confirmação' dentro de instantes."
      });
    }

    const hashedToken = linkData.properties.hashed_token;
    const confirmUrl = hashedToken
      ? `${appUrl}/login?token_hash=${encodeURIComponent(hashedToken)}&type=signup`
      : linkData.properties.action_link;

    const sent = await sendVerificationEmail({
      to: address,
      name: displayName,
      confirmUrl,
    });

    if (!sent) {
      return res.status(503).json({
        error: "A conta foi criada, mas o envio do email falhou temporariamente. Tenta reenviar a confirmação."
      });
    }

    return res.json({
      success: true,
      requiresEmailConfirmation: true,
      message: "Enviámos um email de confirmação para a tua caixa de entrada.",
    });
  } catch (error) {
    console.warn("[Auth] Registration unavailable", (error as { code?: string })?.code);
    return res.status(503).json({ error: "Não foi possível concluir o cadastro. Tenta novamente." });
  }
});

router.post("/resend-verification", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email) {
    return res.status(400).json({ error: "Indica o teu endereço de email." });
  }

  const appUrl = resolvePublicAppUrl();
  try {
    // Only send if password provided (signup link requires password) OR try magiclink/invite fallback
    if (password) {
      const { data: linkData } = await supabaseAdmin.auth.admin.generateLink({
        type: "signup",
        email,
        password,
        options: { redirectTo: `${appUrl}/login?verified=1` },
      });
      if (linkData?.properties?.action_link) {
        const displayName = String((linkData.user?.user_metadata as any)?.full_name || "");
        const hashedToken = linkData.properties.hashed_token;
        const confirmUrl = hashedToken
          ? `${appUrl}/login?token_hash=${encodeURIComponent(hashedToken)}&type=signup`
          : linkData.properties.action_link;
        await sendVerificationEmail({
          to: email,
          name: displayName,
          confirmUrl,
        });
      }
    }
  } catch (err) {
    console.warn("[Auth] resend-verification failed:", (err as Error)?.message || err);
  }
  return res.json({
    success: true,
    message: "Se a conta existir e ainda não estiver confirmada, enviámos um novo email.",
  });
});

router.post("/forgot-password", async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!email || !email.includes("@")) {
    return res.status(400).json({ error: "Indica um endereço de email válido." });
  }

  const appUrl = resolvePublicAppUrl();
  try {
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${appUrl}/reset-password` },
    });
    if (!linkErr && linkData?.properties?.action_link) {
      const displayName = String((linkData.user?.user_metadata as any)?.full_name || "");
      const hashedToken = linkData.properties.hashed_token;
      const resetUrl = hashedToken
        ? `${appUrl}/reset-password?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`
        : linkData.properties.action_link;
      await sendPasswordResetEmail({
        to: email,
        name: displayName,
        resetUrl,
      });
    }
  } catch (err) {
    console.warn("[Auth] forgot-password failed:", (err as Error)?.message || err);
  }

  // Always return generic success to prevent email enumeration
  return res.json({
    success: true,
    message: "Se este email estiver registado, enviámos um link para redefinir a palavra-passe.",
  });
});

router.post("/activate-license", authenticate, async (req, res) => {
  const { code } = req.body;
  const userId = (req as any).user?.id;

  if (!code || !userId) {
    return res.status(400).json({ success: false, error: "Code and User ID are required" });
  }

  try {
    // 1. Find the license key
    const { data: keyData, error: keyFetchError } = await supabaseAdmin
      .from("license_keys")
      .select("id, code, duration_days, plan, is_used, plan_id")
      .eq("code", code.trim())
      .eq("is_used", false)
      .single();

    if (keyFetchError || !keyData) {
      return res.status(400).json({ success: false, error: "Senha inválida ou já utilizada." });
    }

    // 2. Mark key as used (Transactional-ish)
    const { error: keyUpdateError } = await supabaseAdmin
      .from("license_keys")
      .update({
        is_used: true,
        used_by: userId,
        used_at: new Date().toISOString()
      })
      .eq("id", keyData.id);

    if (keyUpdateError) throw keyUpdateError;

    // 3. Create or update subscription
    const durationDays = keyData.duration_days;
    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setDate(startDate.getDate() + durationDays);

    const { error: subError } = await supabaseAdmin
      .from("subscriptions")
      .upsert({
        user_id: userId,
        plan: keyData.plan,
        plan_id: keyData.plan_id,
        start_date: startDate.toISOString(),
        end_date: endDate.toISOString(),
        status: "active"
      }, { onConflict: 'user_id' });

    if (subError) throw subError;
      
    // Also update user document
    const { error: userUpdateError } = await supabaseAdmin
      .from("users")
      .update({
        expires_at: endDate.toISOString(),
        plan: keyData.plan
      })
      .eq("id", userId);

    // Sync AgentX 2.0 organization billing_tier and limits from plan_catalog
    const AGENTX_LICENSE_TIER_MAP: Record<string, string> = {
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
    const rawPlan = String(keyData.plan || "growth").trim().toLowerCase();
    const resolvedTier = AGENTX_LICENSE_TIER_MAP[rawPlan] || "growth";
    const FALLBACK_LIMITS: Record<string, { max_agents: number; max_whatsapp_sessions: number; monthly_ai_limit: number | null }> = {
      free: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 100 },
      essential: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 1000 },
      growth: { max_agents: 1, max_whatsapp_sessions: 1, monthly_ai_limit: 3000 },
      team: { max_agents: 4, max_whatsapp_sessions: 1, monthly_ai_limit: 6000 },
      enterprise: { max_agents: 10, max_whatsapp_sessions: 2, monthly_ai_limit: null },
    };
    let tierLimits = FALLBACK_LIMITS[resolvedTier] || FALLBACK_LIMITS.growth;
    try {
      const { data: catRow } = await supabaseAdmin
        .from("plan_catalog")
        .select("max_agents, max_whatsapp_sessions, monthly_ai_limit")
        .eq("id", resolvedTier)
        .maybeSingle();
      if (catRow) {
        tierLimits = {
          max_agents: Number(catRow.max_agents ?? tierLimits.max_agents),
          max_whatsapp_sessions: Number(catRow.max_whatsapp_sessions ?? tierLimits.max_whatsapp_sessions),
          monthly_ai_limit: catRow.monthly_ai_limit === null || catRow.monthly_ai_limit === undefined ? null : Number(catRow.monthly_ai_limit),
        };
      }
    } catch { /* fallback to defaults */ }

    const { error: orgSyncError } = await supabaseAdmin
      .from("organizations")
      .update({
        billing_tier: resolvedTier,
        plan: resolvedTier,
        max_agents: tierLimits.max_agents,
        max_whatsapp_sessions: tierLimits.max_whatsapp_sessions,
        monthly_ai_limit: tierLimits.monthly_ai_limit,
        updated_at: new Date().toISOString(),
      })
      .eq("owner_user_id", userId);
    if (orgSyncError) {
      console.warn("[Activate License] Could not sync organization tier:", orgSyncError.message);
    }

    if (userUpdateError) throw userUpdateError;

    res.json({ 
      success: true, 
      message: `Plano ${keyData.plan} ativado com sucesso por ${durationDays} dias!`,
      plan: keyData.plan,
      endDate: endDate.toISOString()
    });
  } catch (err: any) {
    console.error("Activation error:", err);
    res.status(500).json({ success: false, error: err.message || "Erro ao ativar senha." });
  }
});

export default router;
