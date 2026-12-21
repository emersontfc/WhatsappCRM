import { Router, type Response } from "express";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { authenticate, type AuthRequest } from "../middleware/auth.ts";
import { isPlatformAdmin } from "./plans.ts";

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

router.post("/api/plans/upgrade-request", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const tier = String(req.body?.tier || "").trim().toLowerCase();
    const billingCycle = String(req.body?.billing_cycle || "monthly").trim().toLowerCase();
    const smsText = String(req.body?.sms_text || "").trim();

    if (!VALID_TIERS.has(tier)) return res.status(400).json({ success: false, error: "Plano inválido." });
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

    const { data: cat } = await supabaseAdmin
      .from("plan_catalog")
      .select("id, name, monthly_price_mt, annual_discount_rate")
      .eq("id", tier)
      .eq("is_active", true)
      .maybeSingle();

    const monthlyPrice = cat?.monthly_price_mt == null ? null : Number(cat.monthly_price_mt);
    const discountRate =
      typeof cat?.annual_discount_rate === "number" ? cat.annual_discount_rate : ANNUAL_FALLBACK_DISCOUNT;
    const durationDays = billingCycle === "annual" ? 365 : 30;
    const expectedAmountMt =
      monthlyPrice === null
        ? null
        : billingCycle === "annual"
          ? Math.round(monthlyPrice * 12 * (1 - discountRate))
          : Math.round(monthlyPrice);

    const { data: orgRow } = await supabaseAdmin
      .from("organizations")
      .select("id")
      .eq("owner_user_id", userId)
      .limit(1)
      .maybeSingle();

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .insert({
        user_id: userId,
        organization_id: orgRow?.id ?? null,
        requested_tier: tier,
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
      message: "Comprovativo recebido! Vamos validar o pagamento e ativar o teu plano em breve.",
      data: inserted,
    });
  } catch (err) {
    console.error("[PlanUpgrades] create error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível submeter o comprovativo." });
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

router.post("/api/admin/upgrade-requests/:id/decision", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Admin." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const id = String(req.params.id || "").trim();
    const decision = String(req.body?.decision || "").trim().toLowerCase();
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

    const nextStatus = decision === "approve" ? "approved" : "rejected";
    const { error: updErr } = await supabaseAdmin
      .from("plan_upgrade_requests")
      .update({
        status: nextStatus,
        reviewed_at: new Date().toISOString(),
        reviewed_by: req.user?.id ?? null,
        review_note: note,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (updErr) throw updErr;

    if (decision === "approve") {
      const endDate = new Date();
      endDate.setDate(endDate.getDate() + Number(reqRow.duration_days || 30));
      // Trigger trg_sync_user_plan_to_org atualiza organizations.billing_tier + limites automaticamente
      const { error: userErr } = await supabaseAdmin
        .from("users")
        .update({ plan: reqRow.requested_tier, expires_at: endDate.toISOString() })
        .eq("id", reqRow.user_id);
      if (userErr) throw userErr;
    }

    return res.json({
      success: true,
      message: decision === "approve" ? "Upgrade aprovado e plano ativado!" : "Pedido recusado.",
    });
  } catch (err) {
    console.error("[PlanUpgrades] decision error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível concluir a decisão." });
  }
});

export default router;
