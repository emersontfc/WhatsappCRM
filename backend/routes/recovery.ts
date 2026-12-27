import express from "express";
import type { AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import {
  DEFAULT_RECOVERY_TEMPLATE,
  runAbandonedRecoveryForUser,
  type RecoverySettings,
} from "../services/abandonedRecovery.ts";
import { DEFAULT_VIP_THRESHOLD } from "../services/vipAutoTag.ts";

const router = express.Router();

const isMissingTable = (err: unknown) => {
  const code = String((err as { code?: string })?.code || "");
  return code === "42P01" || code === "PGRST205";
};

router.get("/settings", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });
  try {
    const { data, error } = await supabaseAdmin
      .from("abandoned_recovery_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      if (isMissingTable(error)) {
        return res.json({
          success: true,
          migrationPending: true,
          data: {
            user_id: userId,
            enabled: false,
            delay_hours: 2,
            vip_threshold: DEFAULT_VIP_THRESHOLD,
            message_template: DEFAULT_RECOVERY_TEMPLATE,
          },
        });
      }
      throw error;
    }

    return res.json({
      success: true,
      migrationPending: false,
      data: data ?? {
        user_id: userId,
        enabled: false,
        delay_hours: 2,
        vip_threshold: DEFAULT_VIP_THRESHOLD,
        message_template: DEFAULT_RECOVERY_TEMPLATE,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Erro ao carregar definições." });
  }
});

router.put("/settings", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });
  const body = req.body ?? {};
  const enabled = Boolean(body.enabled);
  const delayHours = Math.min(72, Math.max(1, Math.round(Number(body.delay_hours ?? 2))));
  const vipThreshold = Math.min(50, Math.max(2, Math.round(Number(body.vip_threshold ?? DEFAULT_VIP_THRESHOLD))));
  const messageTemplate =
    typeof body.message_template === "string" && body.message_template.trim()
      ? body.message_template.trim().slice(0, 1000)
      : DEFAULT_RECOVERY_TEMPLATE;

  try {
    const { data, error } = await supabaseAdmin
      .from("abandoned_recovery_settings")
      .upsert(
        {
          user_id: userId,
          enabled,
          delay_hours: delayHours,
          vip_threshold: vipThreshold,
          message_template: messageTemplate,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
      .select("*")
      .single();

    if (error) {
      if (isMissingTable(error)) {
        return res.status(503).json({
          success: false,
          error: "Aplica a migração 66 no Supabase para guardar estas definições.",
        });
      }
      throw error;
    }

    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Erro ao guardar definições." });
  }
});

router.post("/run-now", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });
  try {
    const { data, error } = await supabaseAdmin
      .from("abandoned_recovery_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      if (isMissingTable(error)) {
        return res.status(503).json({
          success: false,
          error: "Aplica a migração 66 no Supabase primeiro.",
        });
      }
      throw error;
    }

    const settings: RecoverySettings = data ?? {
      user_id: userId,
      enabled: true,
      delay_hours: 2,
      vip_threshold: DEFAULT_VIP_THRESHOLD,
      message_template: DEFAULT_RECOVERY_TEMPLATE,
    };
    const stats = await runAbandonedRecoveryForUser({ ...settings, enabled: true });
    return res.json({ success: true, data: stats });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Erro ao executar recuperação." });
  }
});

export default router;
