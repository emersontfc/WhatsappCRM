import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import type { PushSubscription } from "web-push";

const require = createRequire(import.meta.url);
const webpush = require("web-push") as typeof import("web-push");

const STORE_FILE = path.join(process.cwd(), "whatsapp_sessions_data", "_push_subscriptions.json");

type StoreMap = Record<string, PushSubscription[]>;

let vapidConfigured = false;
let vapidPublicKey: string | null = null;

function ensureVapid() {
  if (vapidConfigured) return Boolean(vapidPublicKey);
  const publicKey = (process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:alertas@agentx.kazix.site").trim();
  vapidConfigured = true;
  if (!publicKey || !privateKey) {
    vapidPublicKey = null;
    return false;
  }
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidPublicKey = publicKey;
    return true;
  } catch (err) {
    console.warn("[WebPush] Invalid VAPID keys, disabling background push:", err instanceof Error ? err.message : err);
    vapidPublicKey = null;
    return false;
  }
}

export function getWebPushConfig() {
  const enabled = ensureVapid();
  return { enabled, publicKey: enabled ? vapidPublicKey : null };
}

function readStore(): StoreMap {
  try {
    if (!fs.existsSync(STORE_FILE)) return {};
    const raw = fs.readFileSync(STORE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as StoreMap) : {};
  } catch {
    return {};
  }
}

function writeStore(data: StoreMap) {
  try {
    const dir = path.dirname(STORE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), "utf8");
    fs.renameSync(tmp, STORE_FILE);
  } catch (err) {
    console.warn("[WebPush] Failed to persist subscriptions:", err instanceof Error ? err.message : err);
  }
}

export function savePushSubscription(userId: string, sub: PushSubscription) {
  if (!userId || !sub?.endpoint) return;
  const store = readStore();
  const existing = Array.isArray(store[userId]) ? store[userId] : [];
  const filtered = existing.filter((item) => item?.endpoint !== sub.endpoint);
  filtered.push(sub);
  // Keep at most 10 devices per account
  store[userId] = filtered.slice(-10);
  writeStore(store);
}

export function removePushSubscription(userId: string, endpoint: string) {
  if (!userId || !endpoint) return;
  const store = readStore();
  const existing = Array.isArray(store[userId]) ? store[userId] : [];
  store[userId] = existing.filter((item) => item?.endpoint !== endpoint);
  writeStore(store);
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string }
): Promise<{ sent: number; failed: number }> {
  if (!ensureVapid() || !userId) return { sent: 0, failed: 0 };
  const store = readStore();
  const subs = Array.isArray(store[userId]) ? store[userId] : [];
  if (!subs.length) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;
  const deadEndpoints = new Set<string>();
  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/dashboard",
  });

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(sub, body, { TTL: 3600 });
        sent += 1;
      } catch (err) {
        failed += 1;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          deadEndpoints.add(sub.endpoint);
        }
      }
    })
  );

  if (deadEndpoints.size > 0) {
    store[userId] = subs.filter((s) => !deadEndpoints.has(s.endpoint));
    writeStore(store);
  }
  return { sent, failed };
}
