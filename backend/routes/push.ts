import { Router, type Response } from "express";
import type { PushSubscription } from "web-push";
import { AuthRequest } from "../middleware/auth.ts";
import {
  getWebPushConfig,
  removePushSubscription,
  savePushSubscription,
  sendPushToUser,
} from "../services/pushStore.ts";

const router = Router();

router.get("/config", (_req: AuthRequest, res: Response) => {
  res.json({ success: true, ...getWebPushConfig() });
});

router.post("/subscribe", (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });
  const sub = req.body?.subscription as PushSubscription | undefined;
  if (!sub?.endpoint || typeof sub.endpoint !== "string") {
    return res.status(400).json({ success: false, error: "Subscrição inválida." });
  }
  savePushSubscription(userId, sub);
  res.json({ success: true });
});

router.post("/unsubscribe", (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });
  const endpoint = String(req.body?.endpoint || "");
  if (endpoint) removePushSubscription(userId, endpoint);
  res.json({ success: true });
});

router.post("/test", async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });
  if (!getWebPushConfig().enabled) {
    return res.json({ success: false, error: "Chaves VAPID ainda não configuradas no servidor." });
  }
  const result = await sendPushToUser(userId, {
    title: "AgentX",
    body: "Notificação push em background ativa!",
    url: "/dashboard",
  });
  res.json({ success: result.sent > 0, ...result });
});

export default router;
