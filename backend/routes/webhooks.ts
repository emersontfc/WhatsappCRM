import crypto from "node:crypto";
import express from "express";
import { type AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { WEBHOOK_EVENTS, deliverWebhook, isAllowedWebhookUrl } from "../services/webhooks.ts";

const router = express.Router();

function sanitizeEvents(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...WEBHOOK_EVENTS];
  const valid = raw.filter((e): e is string => typeof e === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(e));
  return valid.length ? Array.from(new Set(valid)) : [...WEBHOOK_EVENTS];
}

router.get("/", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
  try {
    const { data, error } = await supabaseAdmin
      .from("user_webhooks")
      .select("id, url, secret, events, is_active, last_status, last_error, last_triggered_at, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        return res.status(503).json({ success: false, error: "Executa a migração 49_webhooks.sql no Supabase para ativar Webhooks." });
      }
      throw error;
    }
    return res.json({ success: true, data: data ?? [] });
  } catch (err) {
    console.error("[Webhooks] GET failed:", err);
    return res.status(503).json({ success: false, error: "Não foi possível carregar os webhooks." });
  }
});

router.post("/", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
  const url = String(req.body?.url || "").trim();
  if (!isAllowedWebhookUrl(url)) {
    return res.status(400).json({ success: false, error: "Indica uma URL pública válida (https://...)." });
  }
  const events = sanitizeEvents(req.body?.events);
  const secret = crypto.randomBytes(24).toString("hex");
  try {
    const { data, error } = await supabaseAdmin
      .from("user_webhooks")
      .insert({ user_id: userId, url, secret, events, is_active: true })
      .select("id, url, secret, events, is_active, last_status, last_error, last_triggered_at, created_at")
      .single();
    if (error) throw error;
    return res.json({ success: true, data });
  } catch (err) {
    console.error("[Webhooks] POST failed:", err);
    return res.status(503).json({ success: false, error: "Não foi possível criar o webhook." });
  }
});

router.put("/:id", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (req.body?.url !== undefined) {
    const url = String(req.body.url).trim();
    if (!isAllowedWebhookUrl(url)) return res.status(400).json({ success: false, error: "URL pública inválida." });
    patch.url = url;
  }
  if (req.body?.events !== undefined) patch.events = sanitizeEvents(req.body.events);
  if (typeof req.body?.is_active === "boolean") patch.is_active = req.body.is_active;

  try {
    const { data, error } = await supabaseAdmin
      .from("user_webhooks")
      .update(patch)
      .eq("id", req.params.id)
      .eq("user_id", userId)
      .select("id, url, secret, events, is_active, last_status, last_error, last_triggered_at, created_at")
      .single();
    if (error) throw error;
    return res.json({ success: true, data });
  } catch {
    return res.status(503).json({ success: false, error: "Não foi possível atualizar o webhook." });
  }
});

router.post("/:id/test", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
  try {
    const { data: hook, error } = await supabaseAdmin
      .from("user_webhooks")
      .select("id, user_id, url, secret")
      .eq("id", req.params.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !hook) return res.status(404).json({ success: false, error: "Webhook não encontrado." });
    const result = await deliverWebhook(hook, "webhook.test", {
      message: "Teste de ligação enviado pelo AgentX.",
    });
    return res.json({ success: result.ok, data: result });
  } catch {
    return res.status(503).json({ success: false, error: "Falha ao testar webhook." });
  }
});

router.delete("/:id", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Sessão inválida." });
  try {
    const { error } = await supabaseAdmin
      .from("user_webhooks")
      .delete()
      .eq("id", req.params.id)
      .eq("user_id", userId);
    if (error) throw error;
    return res.json({ success: true });
  } catch {
    return res.status(503).json({ success: false, error: "Não foi possível remover o webhook." });
  }
});

export default router;
