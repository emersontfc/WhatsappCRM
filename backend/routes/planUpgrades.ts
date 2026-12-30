import { Router, type Response } from "express";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { authenticate, type AuthRequest } from "../middleware/auth.ts";
import { isPlatformAdmin, invalidateCurrentPlanCache } from "./plans.ts";
import { invalidateSubscriptionCache } from "../services/subscriptionResolver.ts";
import { PLAN_DEFINITIONS, isBillingTier } from "../config/plans.ts";

const router = Router();
const VALID_TIERS = new Set(["essential", "growth", "team", "enterprise"]);
const VALID_CYCLES = new Set(["monthly", "annual"]);
const ANNUAL_FALLBACK_DISCOUNT = 0.18;
type Provider = "mpesa" | "emola" | "bank_transfer" | "other";

function parsePaymentSms(raw: string): { provider: Provider; reference: string | null; amount: number | null } {
  const text = raw.replace(/\s+/g, " ").trim();
  const lower = text.toLowerCase();
  let provider: Provider = "other";
  if (/m-?pesa|vodacom/.test(lower)) provider = "mpesa";
  else if (/e-?mola|movitel/.test(lower)) provider = "emola";
  else if (/nib|iban|bim|millennium|bci|standard bank|transfer/.test(lower)) provider = "bank_transfer";

  const refPatterns = [
    /(?:id(?:\s+da\s+transa[cç][aã]o)?|ref(?:er[eê]ncia)?|transa[cç][aã]o|txn|cod(?:igo)?)[\s.:#-]*([A-Z0-9][A-Z0-9._-]{5,24})/i,
    /\bconfirmado\.?\s+([A-Z]{2,4}[0-9][A-Z0-9._-]{4,20})\b/i,
    /\b([A-Z]{2}\d{6}\.\d{4}\.[A-Z0-9]+)\b/i,
    /\b([A-Z]{2,3}\d{7,12}[A-Z0-9]?)\b/,
  ];
  let reference: string | null = null;
  for (const re of refPatterns) {
    const cand = text.match(re)?.[1]?.replace(/[.,;]+$/, "").toUpperCase();
    if (cand && /\d/.test(cand)) {
      reference = cand;
      break;
    }
  }

  let amount: number | null = null;
  const amtNum = "((?:\\d{1,3}(?:[.,]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?)";
  const m =
    text.match(new RegExp(amtNum + "\\s*(?:mt|mzn)\\b", "i")) ||
    text.match(new RegExp("\\b(?:mt|mzn)\\s*" + amtNum, "i"));
  if (m?.[1]) {
    const s = m[1];
    const norm =
      s.includes(",") && s.includes(".")
        ? s.lastIndexOf(",") > s.lastIndexOf(".")
          ? s.replace(/\./g, "").replace(",", ".")
          : s.replace(/,/g, "")
        : s.includes(",")
          ? s.split(",")[1]?.length === 2
            ? s.replace(",", ".")
            : s.replace(/,/g, "")
          : s;
    const n = Number(norm);
    if (Number.isFinite(n) && n > 0) amount = Math.round(n * 100) / 100;
  }
  return { provider, reference, amount };
}


async function handleCreateUpgradeOrAddonRequest(req: AuthRequest, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const requestKind = String(req.body?.request_kind || "plan").trim().toLowerCase() === "addon" ? "addon" : "plan";
    const billingCycle = String(req.body?.billing_cycle || "monthly").trim().toLowerCase();
    const smsText = String(req.body?.sms_text || "").trim();

    if (!VALID_CYCLES.has(billingCycle)) return res.status(400).json({ success: false, error: "Ciclo inválido." });
    if (smsText.length < 15) {
      return res.status(400).json({ success: false, error: "Cola o SMS oficial completo do M-Pesa ou e-Mola." });
    }

    const parsed = parsePaymentSms(smsText);
    if (!parsed.reference) {
      return res.status(400).json({
        success: false,
        error: "Não encontrámos a referência da transação no SMS. Verifica o texto colado.",
      });
    }

    const { data: existing } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .select("id, status")
      .eq("payment_reference", parsed.reference)
      .in("status", ["pending", "approved"])
      .limit(1)
      .maybeSingle();

    if (existing) {
      return res.status(409).json({
        success: false,
        error:
          existing.status === "approved"
            ? `A referência ${parsed.reference} já foi aprovada anteriormente.`
            : `A referência ${parsed.reference} já está em validação. Aguarda a aprovação.`,
      });
    }

    const { data: orgRow } = await supabaseAdmin
      .from("organizations")
      .select("id, billing_tier")
      .eq("owner_user_id", userId)
      .limit(1)
      .maybeSingle();

    const durationDays = billingCycle === "annual" ? 365 : 30;
    let requestedTier: string;
    let addonId: string | null = null;
    let addonQuantity = 1;
    let expectedAmountMt: number | null = null;

    if (requestKind === "addon") {
      addonId = String(req.body?.addon_id || "").trim();
      addonQuantity = Math.max(1, Math.min(20, Math.floor(Number(req.body?.addon_quantity || 1))));
      if (!addonId) return res.status(400).json({ success: false, error: "Add-on inválido." });

      const { data: addonRow } = await supabaseAdmin
        .from("addon_catalog")
        .select("id, monthly_price_mt, is_active")
        .eq("id", addonId)
        .eq("is_active", true)
        .maybeSingle();
      if (!addonRow) return res.status(404).json({ success: false, error: "Add-on não encontrado ou inativo." });

      const unitPrice = Number(addonRow.monthly_price_mt ?? 0);
      expectedAmountMt =
        billingCycle === "annual"
          ? Math.round(unitPrice * addonQuantity * 12 * (1 - 0.18))
          : Math.round(unitPrice * addonQuantity);
      requestedTier = String(orgRow?.billing_tier || "essential");
    } else {
      const tier = String(req.body?.tier || "").trim().toLowerCase();
      if (!VALID_TIERS.has(tier)) return res.status(400).json({ success: false, error: "Plano inválido." });
      requestedTier = tier;

      const { data: cat } = await supabaseAdmin
        .from("plan_catalog")
        .select("id, name, monthly_price_mt, annual_discount_rate")
        .eq("id", tier)
        .eq("is_active", true)
        .maybeSingle();
      const monthlyPrice = cat?.monthly_price_mt == null ? null : Number(cat.monthly_price_mt);
      const disc = typeof cat?.annual_discount_rate === "number" ? cat.annual_discount_rate : 0.18;
      expectedAmountMt =
        monthlyPrice === null
          ? null
          : billingCycle === "annual"
            ? Math.round(monthlyPrice * 12 * (1 - disc))
            : Math.round(monthlyPrice);
    }

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .insert({
        user_id: userId,
        organization_id: orgRow?.id ?? null,
        request_kind: requestKind,
        addon_id: addonId,
        addon_quantity: addonQuantity,
        requested_tier: requestedTier,
        billing_cycle: billingCycle,
        duration_days: durationDays,
        expected_amount_mt: expectedAmountMt,
        paid_amount_mt: parsed.amount,
        provider: parsed.provider,
        payment_reference: parsed.reference,
        proof_text: smsText.slice(0, 4000),
        status: "pending",
      })
      .select("*")
      .single();

    if (insertErr) {
      if (insertErr.code === "23505") {
        return res.status(409).json({ success: false, error: `A referência ${parsed.reference} já foi submetida.` });
      }
      throw insertErr;
    }

    return res.json({
      success: true,
      message: requestKind === "addon"
        ? "Comprovativo do add-on recebido! Vamos validar e ativar em breve."
        : "Comprovativo recebido! Vamos validar o pagamento e ativar o teu plano em breve.",
      data: inserted,
    });
  } catch (err) {
    console.error("[PlanUpgrades] create error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível submeter o comprovativo." });
  }
}

router.post("/api/plans/upgrade-request", authenticate, handleCreateUpgradeOrAddonRequest);
router.post("/api/plans/upgrade-requests", authenticate, handleCreateUpgradeOrAddonRequest);

router.get("/api/plans/my-requests", authenticate, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
  try {
    const { data, error } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .select("id, request_kind, addon_id, addon_quantity, requested_tier, billing_cycle, duration_days, expected_amount_mt, paid_amount_mt, provider, payment_reference, status, admin_note, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    return res.json({ success: true, data: data ?? [] });
  } catch (err: any) {
    console.error("[PlanUpgrades] my-requests error:", err);
    return res.status(503).json({ success: false, error: "Não foi possível consultar os teus pedidos." });
  }
});

router.delete("/api/admin/upgrade-requests/:id", authenticate, async (req: AuthRequest, res: Response) => {
  if (!isPlatformAdmin(req.user)) {
    return res.status(403).json({ success: false, error: "Acesso reservado à administração." });
  }
  try {
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .select("id, status")
      .eq("id", req.params.id)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!existing) return res.status(404).json({ success: false, error: "Pedido não encontrado." });
    if (existing.status === "pending") {
      return res.status(400).json({ success: false, error: "Aprova ou rejeita o pedido antes de o apagar." });
    }
    const { error } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .delete()
      .eq("id", req.params.id);
    if (error) throw error;
    return res.json({ success: true });
  } catch (err: any) {
    console.error("[PlanUpgrades] delete error:", err);
    return res.status(500).json({ success: false, error: err?.message || "Erro ao apagar pedido." });
  }
});

router.get("/api/admin/upgrade-requests", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Admin." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const { data: rows, error } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;

    const userIds = Array.from(new Set((rows || []).map((r: any) => String(r.user_id)).filter(Boolean)));
    const userMap = new Map<string, { email: string; name: string }>();
    if (userIds.length > 0) {
      const { data: users } = await supabaseAdmin.from("users").select("id, email, name").in("id", userIds);
      for (const u of users || []) userMap.set(String(u.id), { email: u.email || "", name: u.name || "" });
    }

    const enriched = (rows || []).map((r: any) => ({
      ...r,
      user_email: userMap.get(String(r.user_id))?.email || null,
      user_name: userMap.get(String(r.user_id))?.name || null,
    }));
    return res.json({ success: true, data: enriched });
  } catch (err) {
    console.error("[PlanUpgrades] list error:", err);
    return res.status(500).json({ success: false, error: "Erro ao listar pedidos de upgrade." });
  }
});


async function handleUpgradeDecision(req: AuthRequest, res: Response, forced?: "approve" | "reject") {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Admin." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const id = String(req.params.id || "").trim();
    const decision = forced || String(req.body?.decision || "").trim().toLowerCase();
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 300) : null;
    if (decision !== "approve" && decision !== "reject") {
      return res.status(400).json({ success: false, error: "Decisão inválida (approve ou reject)." });
    }

    const { data: reqRow, error: fetchErr } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!reqRow) return res.status(404).json({ success: false, error: "Pedido não encontrado." });
    if (reqRow.status !== "pending") {
      return res.status(409).json({ success: false, error: "Este pedido já foi analisado." });
    }

    const now = new Date();
    const nextStatus = decision === "approve" ? "approved" : "rejected";
    const { error: updErr } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .update({
        status: nextStatus,
        reviewed_at: now.toISOString(),
        reviewed_by: req.user?.id ?? null,
        review_note: note,
        updated_at: now.toISOString(),
      })
      .eq("id", id);
    if (updErr) throw updErr;

    if (decision === "approve") {
      const days = Number(reqRow.duration_days || (reqRow.billing_cycle === "annual" ? 365 : 30));
      const endDate = new Date(now);
      endDate.setDate(endDate.getDate() + days);

      if (reqRow.request_kind === "addon" && reqRow.addon_id) {
        let orgId = reqRow.organization_id;
        if (!orgId) {
          const { data: o } = await supabaseAdmin
            .from("organizations")
            .select("id")
            .eq("owner_user_id", reqRow.user_id)
            .limit(1)
            .maybeSingle();
          orgId = o?.id ?? null;
        }
        if (!orgId) throw new Error("Organização do utilizador não encontrada.");

        const { error: addonErr } = await supabaseAdmin
          .from("organization_addons")
          .insert({
            organization_id: orgId,
            addon_id: reqRow.addon_id,
            quantity: Math.max(1, Math.floor(Number(reqRow.addon_quantity || 1))),
            status: "active",
            starts_at: now.toISOString(),
            expires_at: endDate.toISOString(),
            source_request_id: reqRow.id,
          });
        if (addonErr) throw addonErr;
        invalidateSubscriptionCache(reqRow.user_id);
        invalidateCurrentPlanCache(reqRow.user_id);
      } else {
        const targetTier = String(reqRow.requested_tier || "").trim().toLowerCase();
        const { error: userErr } = await supabaseAdmin
          .from("users")
          .update({ plan: targetTier, expires_at: endDate.toISOString() })
          .eq("id", reqRow.user_id);
        if (userErr) throw userErr;

        // Keep organizations aligned with the approved plan
        if (isBillingTier(targetTier)) {
          const def = PLAN_DEFINITIONS[targetTier];
          const orgPatch = {
            plan: def.legacyPlan,
            billing_tier: targetTier,
            max_agents: def.maxAgents,
            max_whatsapp_sessions: def.maxWhatsappSessions,
            monthly_ai_limit: def.monthlyAiLimit,
            updated_at: now.toISOString(),
          };
          if (reqRow.organization_id) {
            await supabaseAdmin.from("organizations").update(orgPatch).eq("id", reqRow.organization_id);
          } else {
            await supabaseAdmin.from("organizations").update(orgPatch).eq("owner_user_id", reqRow.user_id);
          }
        }

        // Keep subscriptions table aligned with the approved plan
        const { data: existingSub } = await supabaseAdmin
          .from("subscriptions")
          .select("id")
          .eq("user_id", reqRow.user_id)
          .limit(1)
          .maybeSingle();
        if (existingSub?.id) {
          await supabaseAdmin
            .from("subscriptions")
            .update({ plan: targetTier, status: "active", end_date: endDate.toISOString() })
            .eq("id", existingSub.id);
        } else {
          await supabaseAdmin.from("subscriptions").insert({
            user_id: reqRow.user_id,
            plan: targetTier,
            status: "active",
            start_date: now.toISOString(),
            end_date: endDate.toISOString(),
          });
        }

        invalidateSubscriptionCache(reqRow.user_id);
        invalidateCurrentPlanCache(reqRow.user_id);
      }
    }

    return res.json({
      success: true,
      message:
        decision === "approve"
          ? reqRow.request_kind === "addon"
            ? "Add-on aprovado e ativado!"
            : "Upgrade aprovado e plano ativado!"
          : "Pedido recusado.",
    });
  } catch (err) {
    console.error("[PlanUpgrades] decision error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível concluir a decisão." });
  }
}

router.post("/api/admin/upgrade-requests/:id/decision", authenticate, (req: AuthRequest, res: Response) => handleUpgradeDecision(req, res));
router.post("/api/admin/upgrade-requests/:id/approve", authenticate, (req: AuthRequest, res: Response) => handleUpgradeDecision(req, res, "approve"));
router.post("/api/admin/upgrade-requests/:id/reject", authenticate, (req: AuthRequest, res: Response) => handleUpgradeDecision(req, res, "reject"));


router.get("/api/plans/upgrade-config", async (_req, res: Response) => {
  const fb = {
    mpesaNumber: (process.env.MPESA_NUMBER || process.env.PLATFORM_MPESA_NUMBER || "").trim(),
    emolaNumber: (process.env.EMOLA_NUMBER || process.env.PLATFORM_EMOLA_NUMBER || "").trim(),
    paymentHolder: (process.env.PAYMENT_HOLDER || process.env.PLATFORM_PAYMENT_HOLDER || "").trim(),
    mpesaHolder: (process.env.MPESA_HOLDER || process.env.PAYMENT_HOLDER || process.env.PLATFORM_PAYMENT_HOLDER || "").trim(),
    emolaHolder: (process.env.EMOLA_HOLDER || process.env.PAYMENT_HOLDER || process.env.PLATFORM_PAYMENT_HOLDER || "").trim(),
  };
  try {
    let { data, error } = await supabaseAdmin
      .from("platform_payment_config")
      .select("mpesa_number, emola_number, payment_holder, mpesa_holder, emola_holder, updated_at")
      .eq("id", "default")
      .maybeSingle();
    if (error && /mpesa_holder|emola_holder/i.test(String(error.message || ""))) {
      const legacy = await supabaseAdmin
        .from("platform_payment_config")
        .select("mpesa_number, emola_number, payment_holder, updated_at")
        .eq("id", "default")
        .maybeSingle();
      data = legacy.data as typeof data;
      error = legacy.error;
    }
    if (!data) return res.json({ success: true, data: fb });
    const legacyHolder = String(data.payment_holder || "").trim() || fb.paymentHolder;
    return res.json({
      success: true,
      data: {
        mpesaNumber: String(data.mpesa_number || "").trim() || fb.mpesaNumber,
        emolaNumber: String(data.emola_number || "").trim() || fb.emolaNumber,
        paymentHolder: legacyHolder,
        mpesaHolder: String((data as any).mpesa_holder || "").trim() || legacyHolder || fb.mpesaHolder,
        emolaHolder: String((data as any).emola_holder || "").trim() || legacyHolder || fb.emolaHolder,
        updatedAt: data.updated_at || null,
      },
    });
  } catch {
    return res.json({ success: true, data: fb });
  }
});

router.put("/api/admin/upgrade-config", authenticate, async (req: AuthRequest, res: Response) => {
  if (!isPlatformAdmin(req.user)) {
    return res.status(403).json({ success: false, error: "Acesso reservado à administração." });
  }
  try {
    const b = req.body ?? {};
    const mpesa_number = String(b.mpesa_number ?? b.mpesaNumber ?? "").trim().slice(0, 40);
    const emola_number = String(b.emola_number ?? b.emolaNumber ?? "").trim().slice(0, 40);
    const mpesa_holder = String(b.mpesa_holder ?? b.mpesaHolder ?? b.payment_holder ?? b.paymentHolder ?? "").trim().slice(0, 120);
    const emola_holder = String(b.emola_holder ?? b.emolaHolder ?? b.payment_holder ?? b.paymentHolder ?? "").trim().slice(0, 120);
    const payment_holder = mpesa_holder || emola_holder;
    const baseRow = {
      id: "default",
      mpesa_number,
      emola_number,
      payment_holder,
      updated_by: req.user?.id || null,
      updated_at: new Date().toISOString(),
    };
    let { data, error } = await supabaseAdmin
      .from("platform_payment_config")
      .upsert({ ...baseRow, mpesa_holder, emola_holder }, { onConflict: "id" })
      .select("mpesa_number, emola_number, payment_holder, mpesa_holder, emola_holder, updated_at")
      .single();
    if (error && /mpesa_holder|emola_holder/i.test(String(error.message || ""))) {
      const legacy = await supabaseAdmin
        .from("platform_payment_config")
        .upsert(baseRow, { onConflict: "id" })
        .select("mpesa_number, emola_number, payment_holder, updated_at")
        .single();
      data = legacy.data as typeof data;
      error = legacy.error;
    }
    if (error) throw error;
    return res.json({
      success: true,
      message: "Dados de pagamento guardados!",
      data: {
        mpesaNumber: data.mpesa_number || "",
        emolaNumber: data.emola_number || "",
        paymentHolder: data.payment_holder || "",
        mpesaHolder: (data as any).mpesa_holder || mpesa_holder || data.payment_holder || "",
        emolaHolder: (data as any).emola_holder || emola_holder || data.payment_holder || "",
        updatedAt: data.updated_at,
      },
    });
  } catch (err: any) {
    console.error("[PlanUpgrades] config error:", err);
    return res.status(500).json({ success: false, error: err?.message || "Erro ao guardar dados de pagamento." });
  }
});

export default router;
