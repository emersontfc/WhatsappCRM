import { Router, type Response } from "express";
import { authenticate, type AuthRequest } from "../middleware/auth.ts";
import {
  buildGoogleCalendarAuthUrl,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  handleGoogleCalendarCallback,
  isGoogleCalendarConfigured,
} from "../services/googleCalendar.ts";

const router = Router();

function redirectWithError(res: Response, code: string) {
  return res.redirect(`/connectors?error=${encodeURIComponent(code)}`);
}

router.get("/google-calendar/status", authenticate, async (req: AuthRequest, res) => {
  try {
    const status = await getGoogleCalendarStatus(req.user!.id);
    return res.json({ success: true, ...status });
  } catch (err) {
    console.error("[Integrations] Failed to load Google Calendar status:", err instanceof Error ? err.message : err);
    return res.status(500).json({ success: false, error: "Não foi possível verificar o estado do Google Calendar." });
  }
});

router.get("/google-calendar/connect", authenticate, async (req: AuthRequest, res) => {
  if (!isGoogleCalendarConfigured()) {
    return res.status(400).json({
      success: false,
      error: "A integração Google Calendar ainda não está configurada no servidor.",
    });
  }
  try {
    const url = buildGoogleCalendarAuthUrl(req.user!.id);
    return res.json({ success: true, url });
  } catch (err) {
    console.error("[Integrations] Failed to generate Google OAuth URL:", err instanceof Error ? err.message : err);
    return res.status(500).json({ success: false, error: "Não foi possível iniciar a ligação com o Google." });
  }
});

router.get("/google-calendar/callback", async (req, res) => {
  const oauthError = typeof req.query.error === "string" ? req.query.error : null;
  if (oauthError) {
    return redirectWithError(res, oauthError === "access_denied" ? "cancelled" : oauthError);
  }

  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  if (!code || !state) {
    return redirectWithError(res, "missing_params");
  }

  try {
    await handleGoogleCalendarCallback(code, state);
    return res.redirect("/connectors?connected=google-calendar");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[Integrations] Google Calendar callback failed:", msg);
    if (msg === "invalid_state" || msg === "expired_state") {
      return redirectWithError(res, msg);
    }
    if (msg === "not_configured") {
      return redirectWithError(res, "not_configured");
    }
    return redirectWithError(res, "callback_failed");
  }
});

router.delete("/google-calendar", authenticate, async (req: AuthRequest, res) => {
  try {
    await disconnectGoogleCalendar(req.user!.id);
    return res.json({ success: true });
  } catch (err) {
    console.error("[Integrations] Failed to disconnect Google Calendar:", err instanceof Error ? err.message : err);
    return res.status(500).json({ success: false, error: "Não foi possível desligar o Google Calendar." });
  }
});

export default router;
