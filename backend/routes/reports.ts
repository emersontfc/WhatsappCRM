import express from "express";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import type { AuthRequest } from "../middleware/auth.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import {
  DEFAULT_REPORT_SETTINGS,
  generateNicheReport,
  type NicheReportSettings,
  type ReportNiche,
  type ReportType,
} from "../services/nicheReports.ts";
import { dispatchNicheReport } from "../services/nicheReportScheduler.ts";

const router = express.Router();

const VALID_NICHES = new Set<ReportNiche>(["retail", "restaurant", "clinic", "services", "general"]);
const VALID_TYPES = new Set<ReportType>(["daily", "weekly", "monthly"]);

async function getOrDefaultSettings(userId: string): Promise<NicheReportSettings> {
  const { data } = await supabaseAdmin
    .from("niche_report_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as NicheReportSettings) || DEFAULT_REPORT_SETTINGS(userId);
}

router.get("/settings", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });
  try {
    const settings = await getOrDefaultSettings(userId);
    return res.json({ success: true, data: settings });
  } catch (err: any) {
    console.error("[Reports] GET /settings error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao carregar configuração de relatórios." });
  }
});

router.put("/settings", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  const body = req.body ?? {};
  const nicheRaw = String(body.niche || "retail") as ReportNiche;
  const niche: ReportNiche = VALID_NICHES.has(nicheRaw) ? nicheRaw : "retail";
  const sendHour = Math.min(23, Math.max(0, Number(body.send_hour ?? 20) || 0));
  const sendMinute = Math.min(59, Math.max(0, Number(body.send_minute ?? 0) || 0));
  const weeklyDay = Math.min(6, Math.max(0, Number(body.weekly_day ?? 0) || 0));
  const monthlyDay = Math.min(28, Math.max(1, Number(body.monthly_day ?? 1) || 1));
  const rawPhone = typeof body.recipient_phone === "string" ? body.recipient_phone.trim() : "";
  const recipientPhone = rawPhone ? normalizeContactPhone(rawPhone) || rawPhone : null;

  const payload = {
    user_id: userId,
    niche,
    enabled: Boolean(body.enabled),
    send_hour: sendHour,
    send_minute: sendMinute,
    timezone: typeof body.timezone === "string" && body.timezone.trim() ? body.timezone.trim() : "Africa/Maputo",
    daily_enabled: body.daily_enabled !== false,
    weekly_enabled: body.weekly_enabled !== false,
    weekly_day: weeklyDay,
    monthly_enabled: body.monthly_enabled !== false,
    monthly_day: monthlyDay,
    recipient_phone: recipientPhone,
    include_stock_alerts: body.include_stock_alerts !== false,
    include_channel_split: body.include_channel_split !== false,
    updated_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await supabaseAdmin
      .from("niche_report_settings")
      .upsert(payload, { onConflict: "user_id" })
      .select("*")
      .single();
    if (error) throw error;
    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("[Reports] PUT /settings error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao guardar configuração de relatórios." });
  }
});

router.get("/preview", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  const typeRaw = String(req.query.type || "daily") as ReportType;
  const reportType: ReportType = VALID_TYPES.has(typeRaw) ? typeRaw : "daily";

  try {
    const settings = await getOrDefaultSettings(userId);
    const report = await generateNicheReport({
      userId,
      reportType,
      niche: settings.niche,
      timezone: settings.timezone,
      includeStockAlerts: settings.include_stock_alerts,
      includeChannelSplit: settings.include_channel_split,
    });
    return res.json({ success: true, data: report });
  } catch (err: any) {
    console.error("[Reports] GET /preview error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao gerar pré-visualização." });
  }
});

router.post("/send-now", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  const typeRaw = String(req.body?.type || "daily") as ReportType;
  const reportType: ReportType = VALID_TYPES.has(typeRaw) ? typeRaw : "daily";

  try {
    const settings = await getOrDefaultSettings(userId);
    const result = await dispatchNicheReport({ settings, reportType });
    if (!result.ok) {
      return res.status(400).json({
        success: false,
        error: result.error || "Não foi possível enviar o relatório.",
        data: result,
      });
    }
    return res.json({ success: true, data: result });
  } catch (err: any) {
    console.error("[Reports] POST /send-now error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao enviar relatório." });
  }
});

router.get("/logs", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
  try {
    const { data, error } = await supabaseAdmin
      .from("niche_report_logs")
      .select("id, report_type, niche, period_start, period_end, recipient_phone, status, error, sent_at, message_preview")
      .eq("user_id", userId)
      .order("sent_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return res.json({ success: true, data: data ?? [] });
  } catch (err: any) {
    console.error("[Reports] GET /logs error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao consultar histórico de relatórios." });
  }
});

export default router;
