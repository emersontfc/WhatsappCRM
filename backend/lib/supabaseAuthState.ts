import {
  AuthenticationState,
  AuthenticationCreds,
  initAuthCreds,
  BufferJSON,
  proto,
  makeCacheableSignalKeyStore,
} from "@whiskeysockets/baileys";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import pino from "pino";

import fs from "fs";
import path from "path";

const logger = pino({ level: "warn" });

const authStateCache = new Map<string, { creds: AuthenticationCreds; keys: any }>();
const dirtyTimers = new Map<string, NodeJS.Timeout>();
const dirtyUsers = new Set<string>();

// Configurable via env so Docker volumes can point to either path seamlessly
export const SESSIONS_DIR = process.env.WHATSAPP_SESSIONS_DIR
  ? path.resolve(process.env.WHATSAPP_SESSIONS_DIR)
  : path.join(process.cwd(), "whatsapp_sessions_data");

if (!fs.existsSync(SESSIONS_DIR)) {
  try {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  } catch (e) {}
}

function writeSessionAtomically(userId: string, data: { creds: AuthenticationCreds; keys: any }) {
  const filePath = path.join(SESSIONS_DIR, `${userId}.json`);
  const tmpPath = `${filePath}.tmp`;
  const jsonStr = JSON.stringify(data, BufferJSON.replacer);
  fs.writeFileSync(tmpPath, jsonStr, "utf-8");
  fs.renameSync(tmpPath, filePath);
  dirtyUsers.delete(userId);
}

/**
 * Flush all pending debounced auth states to disk immediately.
 * Called during graceful shutdown (SIGTERM/SIGINT) so zero sessions are lost.
 */
export const flushAllAuthStates = () => {
  for (const [, timer] of dirtyTimers) {
    clearTimeout(timer);
  }
  dirtyTimers.clear();
  let flushed = 0;
  for (const userId of Array.from(dirtyUsers)) {
    const data = authStateCache.get(userId);
    if (!data) {
      dirtyUsers.delete(userId);
      continue;
    }
    try {
      writeSessionAtomically(userId, data);
      flushed++;
    } catch (err) {
      console.error(`[WhatsApp Auth] Failed to flush session for ${userId} on shutdown:`, err);
    }
  }
  if (flushed > 0) {
    console.log(`[WhatsApp Auth] Flushed ${flushed} session(s) to local disk on shutdown.`);
  }
};

export const clearSupabaseAuthCache = (userId: string) => {
  const existingTimer = dirtyTimers.get(userId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    dirtyTimers.delete(userId);
  }
  dirtyUsers.delete(userId);
  authStateCache.delete(userId);
  const filePath = path.join(SESSIONS_DIR, `${userId}.json`);
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
      console.log(`[WhatsApp Auth] Deleted local session file for user ${userId}`);
    } catch (e) {}
  }
  const tmpPath = `${filePath}.tmp`;
  if (fs.existsSync(tmpPath)) {
    try {
      fs.unlinkSync(tmpPath);
    } catch (e) {}
  }
};

/**
 * Local-disk-first Baileys authentication state handler.
 * - Writes exclusively to the persistent local Docker volume (atomic rename + 2.5s debounce).
 * - NEVER upserts the multi-MB `session_data` blob to Supabase Postgres (eliminates Disk IO / WAL spikes).
 * - Reads `public.whatsapp_sessions` ONCE as a read-only migration fallback if the local file doesn't exist yet.
 */
export const useSupabaseAuthState = async (userId: string) => {
  const filePath = path.join(SESSIONS_DIR, `${userId}.json`);
  let sessionData = authStateCache.get(userId);

  if (!sessionData) {
    // 1. Load from persistent local Docker volume first
    if (fs.existsSync(filePath)) {
      try {
        const rawContent = fs.readFileSync(filePath, "utf-8");
        if (rawContent && rawContent.trim()) {
          sessionData = JSON.parse(rawContent, BufferJSON.reviver);
          console.log(`[WhatsApp Auth] Restored session from local disk for user ${userId}`);
        }
      } catch (err) {
        console.error(`[WhatsApp Auth] Error parsing local session file for ${userId}:`, err);
      }
    }

    // 2. One-time read-only migration fallback from Supabase if local file doesn't exist yet
    if (!sessionData) {
      try {
        const { data: row } = await supabaseAdmin
          .from("whatsapp_sessions")
          .select("session_data")
          .eq("user_id", userId)
          .abortSignal(AbortSignal.timeout(8_000))
          .maybeSingle();

        if (row?.session_data) {
          sessionData = JSON.parse(JSON.stringify(row.session_data), BufferJSON.reviver);
          console.log(`[WhatsApp Auth] Migrated session from Supabase to local disk for user ${userId}`);
          writeSessionAtomically(userId, sessionData!);
        }
      } catch {
        // Supabase table unavailable or empty; initialize fresh credentials
      }
    }

    // 3. If neither exists, initialize clean auth credentials
    if (!sessionData) {
      sessionData = { creds: initAuthCreds(), keys: {} };
    }

    authStateCache.set(userId, sessionData!);
  }

  const currentSessionData = sessionData!;

  const saveState = async (immediate = false) => {
    dirtyUsers.add(userId);
    const existingTimer = dirtyTimers.get(userId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      dirtyTimers.delete(userId);
    }

    if (immediate) {
      try {
        writeSessionAtomically(userId, currentSessionData);
      } catch (err) {
        console.error(`[WhatsApp Auth] Immediate disk write failed for ${userId}:`, err);
      }
      return;
    }

    const timer = setTimeout(() => {
      dirtyTimers.delete(userId);
      try {
        writeSessionAtomically(userId, currentSessionData);
      } catch (err) {
        console.error(`[WhatsApp Auth] Debounced disk write failed for ${userId}:`, err);
      }
    }, 2_500);
    dirtyTimers.set(userId, timer);
  };

  const state: AuthenticationState = {
    creds: currentSessionData.creds,
    keys: makeCacheableSignalKeyStore(
      {
        get: (type, ids) => {
          const data: any = {};
          for (const id of ids) {
            let value = currentSessionData.keys[type]?.[id];
            if (value) {
              if (type === "app-state-sync-key" && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              data[id] = value;
            }
          }
          return data;
        },
        set: (data) => {
          for (const type in data) {
            if (!currentSessionData.keys[type]) currentSessionData.keys[type] = {};
            Object.assign(currentSessionData.keys[type], data[type]);
          }
          return saveState(false);
        },
      },
      logger,
    ),
  };

  return {
    state,
    saveCreds: () => saveState(true),
  };
};
