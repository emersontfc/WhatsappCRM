import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { BufferJSON } from "@whiskeysockets/baileys";
import { supabaseAdmin } from "../backend/supabaseAdmin.ts";
import { SESSIONS_DIR } from "../backend/lib/supabaseAuthState.ts";

const force = process.argv.includes("--force");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function main() {
  if (!fs.existsSync(SESSIONS_DIR)) {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  }

  console.log(`[Session Migration] Reading active sessions from public.whatsapp_sessions -> ${SESSIONS_DIR}`);
  const { data: rows, error } = await supabaseAdmin
    .from("whatsapp_sessions")
    .select("user_id, session_data, updated_at");

  if (error) {
    console.error("[Session Migration] Failed to query Supabase:", error.message);
    process.exit(1);
  }

  if (!rows || rows.length === 0) {
    console.log("[Session Migration] No sessions found in public.whatsapp_sessions.");
    return;
  }

  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    const userId = String(row.user_id || "").trim();
    if (!UUID_RE.test(userId) || !row.session_data) {
      skipped++;
      continue;
    }

    const filePath = path.join(SESSIONS_DIR, `${userId}.json`);
    if (fs.existsSync(filePath) && !force) {
      console.log(`  - SKIP ${userId} (local file already exists; use --force to overwrite)`);
      skipped++;
      continue;
    }

    try {
      const revived = JSON.parse(JSON.stringify(row.session_data), BufferJSON.reviver);
      const serialized = JSON.stringify(revived, BufferJSON.replacer);
      const tmpPath = `${filePath}.tmp`;
      fs.writeFileSync(tmpPath, serialized, "utf-8");
      fs.renameSync(tmpPath, filePath);
      const sizeKb = Math.round(Buffer.byteLength(serialized, "utf-8") / 1024);
      console.log(`  - OK   ${userId} (${sizeKb} KB, updated_at=${row.updated_at ?? "n/a"})`);
      migrated++;
    } catch (err) {
      console.error(`  - FAIL ${userId}:`, (err as Error)?.message || err);
      failed++;
    }
  }

  console.log(`[Session Migration] Done: migrated=${migrated}, skipped=${skipped}, failed=${failed}`);
  if (failed > 0) process.exit(1);
}

void main();
