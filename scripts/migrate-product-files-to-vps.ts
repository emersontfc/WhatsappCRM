import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { supabaseAdmin } from "../backend/supabaseAdmin.ts";
import { DIGITAL_PRODUCTS_DIR, PRODUCT_FILE_BUCKET } from "../backend/services/catalogDeliverables.ts";

async function main() {
  if (!fs.existsSync(DIGITAL_PRODUCTS_DIR)) {
    fs.mkdirSync(DIGITAL_PRODUCTS_DIR, { recursive: true });
  }

  console.log(`[ProductFiles Migration] Scanning products.deliverable_path -> ${DIGITAL_PRODUCTS_DIR}`);
  const { data: products, error } = await supabaseAdmin
    .from("products")
    .select("id, user_id, name, deliverable_path")
    .not("deliverable_path", "is", null);

  if (error) {
    console.error("[ProductFiles Migration] Failed to query products:", error.message);
    process.exit(1);
  }

  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  for (const p of products ?? []) {
    const relPath = String(p.deliverable_path || "").trim();
    if (!relPath || !relPath.includes("/")) {
      skipped++;
      continue;
    }
    const localPath = path.join(DIGITAL_PRODUCTS_DIR, ...relPath.split("/"));
    if (fs.existsSync(localPath)) {
      skipped++;
      continue;
    }
    try {
      const { data, error: dlErr } = await supabaseAdmin.storage
        .from(PRODUCT_FILE_BUCKET)
        .download(relPath);
      if (dlErr || !data) throw dlErr || new Error("No data returned");
      const buffer = Buffer.from(await data.arrayBuffer());
      const dir = path.dirname(localPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${localPath}.tmp`;
      fs.writeFileSync(tmpPath, buffer);
      fs.renameSync(tmpPath, localPath);
      console.log(`  - OK   ${p.name} (${Math.round(buffer.byteLength / 1024)} KB)`);
      migrated++;
    } catch (err) {
      console.warn(`  - FAIL ${p.name} (${relPath}):`, (err as Error)?.message || err);
      failed++;
    }
  }

  console.log(`[ProductFiles Migration] Done: migrated=${migrated}, skipped=${skipped}, failed=${failed}`);
}

void main();
