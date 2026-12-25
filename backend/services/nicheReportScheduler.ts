import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { isUserPlanActive } from "../middleware/planGuard.ts";
import {
  generateNicheReport,
  getLocalParts,
  type NicheReportSettings,
  type ReportType,
} from "./nicheReports.ts";

function alreadySentInCurrentPeriod(
  lastSentIso: string | null | undefined,
  reportType: ReportType,
  nowLocal: ReturnType<typeof getLocalParts>,
  tz: string
): boolean {
  if (!lastSentIso) return false;
  const lastLocal = getLocalParts(new Date(lastSentIso), tz);
  if (reportType === "daily") {
    return lastLocal.dateKey === nowLocal.dateKey;
  }
  if (reportType === "weekly") {
    return Math.abs(Date.now() - new Date(lastSentIso).getTime()) < 6 * 24 * 60 * 60 * 1000;
  }
  return lastLocal.year === nowLocal.year && lastLocal.month === nowLocal.month;
}

export async function dispatchNicheReport(params: {
  settings: NicheReportSettings;
  reportType: ReportType;
}): Promise<{ ok: boolean; status: "sent" | "failed"; error?: string; message: string; metrics: Record<string, any> }> {
  const { settings, reportType } = params;
  const report = await generateNicheReport({
    userId: settings.user_id,
    reportType,
    niche: settings.niche,
    timezone: settings.timezone,
    includeStockAlerts: settings.include_stock_alerts,
    includeChannelSplit: settings.include_channel_split,
  });

  const phone = normalizeContactPhone(settings.recipient_phone || "");
  let status: "sent" | "failed" = "failed";
  let errorMsg: string | null = null;

  if (!phone) {
    errorMsg = "Número WhatsApp destinatário não configurado.";
  } else if (whatsappManager.getSession(settings.user_id)?.status !== "connected") {
    errorMsg = "Sessão WhatsApp desconectada no momento do envio.";
  } else {
    try {
      const jid = `${phone}@s.whatsapp.net`;
      await whatsappManager.sendMessage(settings.user_id, jid, report.message);
      status = "sent";
    } catch (err: any) {
      errorMsg = err?.message || "Falha ao enviar mensagem pelo WhatsApp.";
    }
  }

  const nowIso = new Date().toISOString();
  await supabaseAdmin.from("niche_report_logs").insert({
    user_id: settings.user_id,
    report_type: reportType,
    niche: settings.niche,
    period_start: report.periodStart,
    period_end: report.periodEnd,
    recipient_phone: phone || settings.recipient_phone || "",
    message_preview: report.message.slice(0, 4000),
    metrics_json: report.metrics,
    status,
    error: errorMsg,
    sent_at: nowIso,
  });

  if (status === "sent") {
    const col =
      reportType === "daily"
        ? "last_daily_sent_at"
        : reportType === "weekly"
          ? "last_weekly_sent_at"
          : "last_monthly_sent_at";
    await supabaseAdmin
      .from("niche_report_settings")
      .update({ [col]: nowIso, updated_at: nowIso })
      .eq("user_id", settings.user_id);
  }

  return {
    ok: status === "sent",
    status,
    ...(errorMsg ? { error: errorMsg } : {}),
    message: report.message,
    metrics: report.metrics,
  };
}

let runningTick = false;

async function tickNicheReports() {
  if (runningTick) return;
  runningTick = true;
  try {
    const { data: rows, error } = await supabaseAdmin
      .from("niche_report_settings")
      .select("*")
      .eq("enabled", true);

    if (error || !rows?.length) return;
    const now = new Date();

    for (const s of rows as NicheReportSettings[]) {
      const local = getLocalParts(now, s.timezone);
      if (local.hour !== Number(s.send_hour) || local.minute !== Number(s.send_minute)) {
        continue;
      }

      // Skip automated report sending while the user's paid plan is expired
      try {
        if (!(await isUserPlanActive(s.user_id))) continue;
      } catch {}

      if (s.daily_enabled && !alreadySentInCurrentPeriod(s.last_daily_sent_at, "daily", local, s.timezone)) {
        await dispatchNicheReport({ settings: s, reportType: "daily" });
      }
      if (
        s.weekly_enabled &&
        local.weekday === Number(s.weekly_day) &&
        !alreadySentInCurrentPeriod(s.last_weekly_sent_at, "weekly", local, s.timezone)
      ) {
        await dispatchNicheReport({ settings: s, reportType: "weekly" });
      }
      if (
        s.monthly_enabled &&
        local.day === Number(s.monthly_day) &&
        !alreadySentInCurrentPeriod(s.last_monthly_sent_at, "monthly", local, s.timezone)
      ) {
        await dispatchNicheReport({ settings: s, reportType: "monthly" });
      }
    }
  } catch (err) {
    console.warn("[NicheReports] Scheduler tick error:", (err as Error)?.message || err);
  } finally {
    runningTick = false;
  }
}

export function startNicheReportScheduler() {
  const timer = setInterval(() => {
    void tickNicheReports();
  }, 60_000);
  if (typeof timer.unref === "function") timer.unref();
  console.log("[NicheReports] Agendador de relatórios por nicho ativo (verificação a cada 60s).");
  return {
    stop() {
      clearInterval(timer);
    },
  };
}
