import fs from "node:fs";
import path from "node:path";

export interface CallAutoReplyConfig {
  enabled: boolean;
  rejectCall: boolean;
  message: string;
  updatedAt: string;
}

export const DEFAULT_CALL_AUTO_REPLY_MESSAGE =
  "Olá! Por aqui não conseguimos atender chamadas de voz ou vídeo, mas respondo já por mensagem de texto ou áudio. Em que te posso ajudar? 😊";

const cooldownMap = new Map<string, number>();
const CALL_REPLY_COOLDOWN_MS = 3 * 60_000; // 3 minutes per caller to prevent reply spam

function storePath(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(process.cwd(), "whatsapp_sessions_data", `call_reply_${safe}.json`);
}

export function getCallAutoReplyConfig(userId: string): CallAutoReplyConfig {
  try {
    const fp = storePath(userId);
    if (fs.existsSync(fp)) {
      const parsed = JSON.parse(fs.readFileSync(fp, "utf-8")) as Partial<CallAutoReplyConfig>;
      return {
        enabled: parsed.enabled !== false,
        rejectCall: parsed.rejectCall !== false,
        message:
          typeof parsed.message === "string" && parsed.message.trim()
            ? parsed.message.trim().slice(0, 1000)
            : DEFAULT_CALL_AUTO_REPLY_MESSAGE,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
  } catch {}
  return {
    enabled: true,
    rejectCall: true,
    message: DEFAULT_CALL_AUTO_REPLY_MESSAGE,
    updatedAt: new Date().toISOString(),
  };
}

export function setCallAutoReplyConfig(
  userId: string,
  input: { enabled?: boolean; rejectCall?: boolean; message?: string }
): CallAutoReplyConfig {
  const current = getCallAutoReplyConfig(userId);
  const next: CallAutoReplyConfig = {
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : current.enabled,
    rejectCall: input.rejectCall !== undefined ? Boolean(input.rejectCall) : current.rejectCall,
    message:
      typeof input.message === "string" && input.message.trim()
        ? input.message.trim().slice(0, 1000)
        : current.message,
    updatedAt: new Date().toISOString(),
  };
  const dir = path.join(process.cwd(), "whatsapp_sessions_data");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const fp = storePath(userId);
  const tmp = `${fp}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf-8");
  fs.renameSync(tmp, fp);
  return next;
}

export function shouldSendCallReply(userId: string, callerJid: string): boolean {
  const key = `${userId}:${callerJid}`;
  const now = Date.now();
  const last = cooldownMap.get(key) || 0;
  if (now - last < CALL_REPLY_COOLDOWN_MS) return false;
  cooldownMap.set(key, now);
  return true;
}
