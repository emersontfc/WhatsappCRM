import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { supabaseAdmin } from "../supabaseAdmin.ts";

export const PRODUCT_FILE_BUCKET = "agentx-product-files";
export const PRODUCT_FILE_LIMIT = 20 * 1024 * 1024;
export const DIGITAL_PRODUCTS_DIR = process.env.DIGITAL_PRODUCTS_DIR
  ? path.resolve(process.env.DIGITAL_PRODUCTS_DIR)
  : path.join(process.cwd(), "uploads", "digital_products");

if (!fs.existsSync(DIGITAL_PRODUCTS_DIR)) {
  try {
    fs.mkdirSync(DIGITAL_PRODUCTS_DIR, { recursive: true });
  } catch {}
}

export class ProductFileError extends Error {}

function productFileType(buffer: Buffer) {
  const hex = buffer.subarray(0, 12).toString("hex");
  if (hex.startsWith("255044462d")) return { extension: "pdf", mimetype: "application/pdf" };
  if (hex.startsWith("89504e470d0a1a0a")) return { extension: "png", mimetype: "image/png" };
  if (hex.startsWith("ffd8ff")) return { extension: "jpg", mimetype: "image/jpeg" };
  if (hex.startsWith("52494646") && hex.slice(16) === "57454250") return { extension: "webp", mimetype: "image/webp" };
  if (hex.startsWith("504b0304") && buffer.subarray(30, 58).toString() === "mimetypeapplication/epub+zip") {
    return { extension: "epub", mimetype: "application/epub+zip" };
  }
  return null;
}

function safeFilename(name: string, extension: string) {
  const stem = name.replace(/^.*[\\/]/, "").replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/\.[^.]*$/, "").trim().slice(0, 110);
  return `${stem || "ficheiro"}.${extension}`;
}

function assertValidTenantPath(userId: string, relPath: string): string {
  const folder = `${userId}/`;
  if (
    !relPath.startsWith(folder) ||
    !relPath.slice(folder.length).split("/").every((part) => /^[a-z0-9_.-]+$/i.test(part) && part !== "." && part !== "..")
  ) {
    throw new ProductFileError("O ficheiro não pertence ao catálogo da conta.");
  }
  return path.join(DIGITAL_PRODUCTS_DIR, ...relPath.split("/"));
}

function writeFileAtomically(destPath: string, buffer: Buffer) {
  const dir = path.dirname(destPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${destPath}.tmp`;
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, destPath);
}

export function productFilename(file: Express.Multer.File): string | null {
  const extension = file.originalname.split(".").at(-1)?.toLowerCase();
  const format = productFileType(file.buffer);
  if (!format || !extension || (extension !== format.extension && !(format.extension === "jpg" && extension === "jpeg"))) return null;
  return safeFilename(file.originalname, extension);
}

/**
 * Loads a digital product file:
 * 1. Local VPS Docker volume first (`./uploads/digital_products/...`) — zero Supabase IO/egress.
 * 2. One-time read-only fallback to Supabase Storage (and caches copy to local VPS disk).
 */
export async function loadProductFile(userId: string, relPath: string, name: string, limit = PRODUCT_FILE_LIMIT) {
  const localPath = assertValidTenantPath(userId, relPath);
  let content: Buffer | null = null;

  // 1. Try local VPS disk first
  if (fs.existsSync(localPath)) {
    const stat = fs.statSync(localPath);
    if (stat.size > limit) {
      throw new ProductFileError("Os ficheiros excedem o limite de 20 MiB por pedido.");
    }
    content = fs.readFileSync(localPath);
  }

  // 2. Fallback to Supabase Storage if not yet migrated to VPS disk
  if (!content) {
    const { data, error } = await supabaseAdmin.storage.from(PRODUCT_FILE_BUCKET)
      .download(relPath, {}, { signal: AbortSignal.timeout(20_000) }).asStream();
    if (error || !data) {
      throw new ProductFileError("O ficheiro não está disponível no armazenamento. Verifique o ficheiro no catálogo.");
    }

    const reader = data.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          throw new ProductFileError("Os ficheiros excedem o limite de 20 MiB por pedido.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    content = Buffer.concat(chunks, size);
    // Cache locally on VPS so future deliveries never hit Supabase Storage again
    try {
      writeFileAtomically(localPath, content);
    } catch {}
  }

  const format = productFileType(content);
  if (!format) throw new ProductFileError("O ficheiro no catálogo tem um formato inválido.");
  const extension = format.extension === "jpg" && /\.jpeg$/i.test(name) ? "jpeg" : format.extension;
  return { content, name: safeFilename(name, extension), mimetype: format.mimetype };
}

/**
 * Stores digital product files directly on the persistent VPS volume (`./uploads/digital_products`).
 * Zero Supabase Storage or Postgres usage.
 */
export async function storeProductFile(userId: string, file: Express.Multer.File, name: string) {
  const relPath = `${userId}/${randomUUID()}`;
  const localPath = assertValidTenantPath(userId, relPath);
  writeFileAtomically(localPath, file.buffer);
  return { deliverable_path: relPath, deliverable_name: name };
}

/**
 * Removes a product file from both the local VPS volume and (best-effort) legacy Supabase Storage.
 */
export async function removeProductFile(userId: string, relPath: string | null | undefined): Promise<boolean> {
  if (!relPath || typeof relPath !== "string") return false;
  let localPath: string;
  try {
    localPath = assertValidTenantPath(userId, relPath);
  } catch {
    return false;
  }

  let removed = false;
  try {
    if (fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
      removed = true;
    }
  } catch (err) {
    console.warn("[CatalogDeliverables] Could not delete local file:", relPath, (err as Error)?.message || err);
  }

  // Best-effort cleanup of legacy Supabase Storage copy (if any)
  try {
    const { error } = await supabaseAdmin.storage.from(PRODUCT_FILE_BUCKET).remove([relPath]);
    if (!error) removed = true;
  } catch {}

  return removed;
}
