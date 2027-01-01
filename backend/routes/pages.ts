import express from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import type { AuthRequest } from "../middleware/auth.ts";
import { canUsePlanFeature } from "../middleware/planGuard.ts";
import { createRateLimit } from "../middleware/rateLimit.ts";

const publicOrderCreateLimit = createRateLimit({
  windowMs: 10 * 60_000,
  max: 12,
  message: "Muitos pedidos seguidos. Aguarda alguns minutos antes de tentar novamente.",
});
const publicOrderTrackLimit = createRateLimit({
  windowMs: 5 * 60_000,
  max: 30,
  message: "Muitas consultas em pouco tempo. Aguarda um momento.",
});
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";

const pagesUploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(pagesUploadsDir)) {
  try { fs.mkdirSync(pagesUploadsDir, { recursive: true }); } catch {}
}

const coverImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|png|webp)$/i.test(file.mimetype)) cb(null, true);
    else cb(new Error("Usa JPEG, PNG ou WebP até 5 MB."));
  },
}).single("cover");

const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const VALID_TEMPLATES = new Set(["store", "offer", "menu"]);
const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "pos",
  "plans",
  "docs",
  "documentacao",
  "privacy",
  "terms",
  "login",
  "loja",
  "pages",
  "dashboard",
  "settings",
  "orders",
  "contacts",
  "messages",
  "agent",
  "groups",
  "schedule",
  "team",
  "leads",
  "appointments",
  "connectors",
  "automations",
  "subscriptions",
  "activate",
  "upgrade",
  "onboarding",
  "book",
  "reset-password",
  "seller",
  "seller-team",
  "digital-orders",
  "menu-builder",
  "quick-replies",
  "models",
  "activity",
]);

function normalizeSlug(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function isMissingTable(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || "");
  return code === "42P01" || code === "PGRST205";
}

function isMissingColumn(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || "");
  const msg = String((err as { message?: string })?.message || "");
  return code === "42703" || code === "PGRST204" || /column .* does not exist/i.test(msg);
}

function sanitizeHour(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 0 || n > 23) return null;
  return n;
}

function sanitizeOptionalUrl(raw: unknown, maxLen = 500): string | null {
  const val = typeof raw === "string" ? raw.trim().slice(0, maxLen) : "";
  if (!val) return null;
  if (/^https?:\/\//i.test(val) || val.startsWith("/")) return val;
  return `https://${val}`;
}

function escapeHtmlAttr(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function pickPublicStore(row: any) {
  if (!row) return null;
  const { user_id: _omitUser, ...rest } = row;
  return rest;
}

function sanitizeBenefits(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => String(x ?? "").trim().slice(0, 140))
    .filter(Boolean)
    .slice(0, 8);
}

function publicStockLabel(product: { stock?: number | null; track_stock?: boolean | null }): {
  in_stock: boolean;
  stock_status: "in_stock" | "low_stock" | "out_of_stock";
} {
  if (product.track_stock === false) {
    return { in_stock: true, stock_status: "in_stock" };
  }
  const s = Number(product.stock ?? 0);
  if (s <= 0) return { in_stock: false, stock_status: "out_of_stock" };
  if (s <= 5) return { in_stock: true, stock_status: "low_stock" };
  return { in_stock: true, stock_status: "in_stock" };
}

function resolveProductImage(product: any): string | null {
  return product?.image_url || product?.catalog_cover_path || null;
}

// =============================================================================
// ROTAS AUTENTICADAS (/api/pages/*)
// =============================================================================
export const pagesRouter = express.Router();

pagesRouter.get("/settings", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  try {
    const [{ data: store, error }, { data: company }, { data: userRow }, access] = await Promise.all([
      supabaseAdmin.from("store_pages").select("*").eq("user_id", userId).maybeSingle(),
      supabaseAdmin.from("company_profile").select("name, settings").eq("user_id", userId).maybeSingle(),
      supabaseAdmin.from("users").select("phone, name").eq("id", userId).maybeSingle(),
      canUsePlanFeature(userId, "pages", req.user?.email).catch(() => ({
        allowed: false,
        expired: false,
        isAdmin: false,
        requiredTier: "enterprise" as const,
      })),
    ]);

    const companySettings = (company?.settings && typeof company.settings === "object"
      ? company.settings
      : {}) as Record<string, any>;
    const defaults = {
      display_name: company?.name || userRow?.name || "Minha Loja",
      logo_url: companySettings.logo_url || "",
      whatsapp_phone: companySettings.phone || userRow?.phone || "",
      location_text: companySettings.address || "",
    };

    if (error) {
      if (isMissingTable(error)) {
        return res.json({
          success: true,
          migrationPending: true,
          hasAccess: access.allowed,
          data: null,
          defaults,
        });
      }
      throw error;
    }

    const hydratedStore = store
      ? {
          ...store,
          display_name: store.display_name || defaults.display_name,
          logo_url: store.logo_url || defaults.logo_url || null,
          whatsapp_phone: store.whatsapp_phone || defaults.whatsapp_phone || null,
          location_text: store.location_text || defaults.location_text || null,
        }
      : null;

    return res.json({
      success: true,
      migrationPending: false,
      hasAccess: access.allowed,
      data: hydratedStore,
      defaults,
    });
  } catch (err: any) {
    console.error("[Pages] GET /settings error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao carregar definições da loja." });
  }
});

pagesRouter.put("/settings", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  const body = req.body ?? {};
  const slug = normalizeSlug(body.slug);
  if (!SLUG_RE.test(slug)) {
    console.warn("[Pages] PUT /settings rejected (invalid slug):", { userId, rawSlug: body.slug, slug });
    return res.status(400).json({
      success: false,
      error: "O slug deve ter entre 3 e 40 caracteres (apenas letras minúsculas, números e hífen).",
    });
  }
  if (RESERVED_SLUGS.has(slug)) {
    return res.status(400).json({
      success: false,
      error: `O slug "${slug}" está reservado. Escolhe outro nome para a tua loja.`,
    });
  }

  const displayName = String(body.display_name || "").trim().slice(0, 100);
  if (!displayName) {
    return res.status(400).json({ success: false, error: "Indica o nome público da loja." });
  }

  const template = VALID_TEMPLATES.has(String(body.template)) ? String(body.template) : "store";
  const themeColorRaw = String(body.theme_color || "#10b981").trim();
  const themeColor = /^#[0-9a-fA-F]{6}$/.test(themeColorRaw) ? themeColorRaw : "#10b981";
  const whatsappPhone = normalizeContactPhone(String(body.whatsapp_phone || "")) || null;
  const isPublished = Boolean(body.is_published);

  // Publicar exige acesso ao add-on AgentX Pages (mas guardar rascunho é permitido para pré-visualizar)
  if (isPublished) {
    const access = await canUsePlanFeature(userId, "pages", req.user?.email);
    if (!access.allowed) {
      return res.status(403).json({
        success: false,
        code: access.expired ? "PLAN_EXPIRED" : "PLAN_FEATURE_LOCKED",
        error: access.expired
          ? "O teu plano expirou. Renova em Planos para publicar a tua loja."
          : "Para publicar a loja ativa o Add-on AgentX Pages (390 MT/mês) ou o plano Enterprise.",
      });
    }
  }

  try {
    const basePayload = {
      user_id: userId,
      slug,
      display_name: displayName,
      tagline: typeof body.tagline === "string" ? body.tagline.trim().slice(0, 200) : null,
      template,
      theme_color: themeColor,
      logo_url: typeof body.logo_url === "string" && body.logo_url.trim() ? body.logo_url.trim().slice(0, 500) : null,
      whatsapp_phone: whatsappPhone,
      location_text: typeof body.location_text === "string" ? body.location_text.trim().slice(0, 160) : null,
      is_published: isPublished,
      show_stock_badge: body.show_stock_badge !== false,
      accepts_mpesa: body.accepts_mpesa !== false,
      accepts_emola: body.accepts_emola !== false,
      accepts_cash: body.accepts_cash !== false,
      updated_at: new Date().toISOString(),
    };

    const proPayload = {
      ...basePayload,
      cover_image_url: sanitizeOptionalUrl(body.cover_image_url),
      opening_hours_text:
        typeof body.opening_hours_text === "string" && body.opening_hours_text.trim()
          ? body.opening_hours_text.trim().slice(0, 120)
          : null,
      open_hour: sanitizeHour(body.open_hour),
      close_hour: sanitizeHour(body.close_hour),
      instagram_url: sanitizeOptionalUrl(body.instagram_url),
      tiktok_url: sanitizeOptionalUrl(body.tiktok_url),
      maps_url: sanitizeOptionalUrl(body.maps_url),
    };

    let { data, error } = await supabaseAdmin
      .from("store_pages")
      .upsert(proPayload, { onConflict: "user_id" })
      .select("*")
      .single();

    // Graceful fallback if migration 67_agentx_pages_pro.sql hasn't been applied yet
    if (error && isMissingColumn(error)) {
      console.warn("[Pages] PUT /settings retrying without pro columns (67_agentx_pages_pro.sql pending)");
      const fallback = await supabaseAdmin
        .from("store_pages")
        .upsert(basePayload, { onConflict: "user_id" })
        .select("*")
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      console.warn("[Pages] PUT /settings supabase error:", { userId, code: error.code, message: error.message });
      if (isMissingTable(error)) {
        return res.status(503).json({
          success: false,
          error: "A migração 65_agentx_pages.sql ainda não foi aplicada no Supabase.",
        });
      }
      if (String(error.code) === "23505") {
        return res.status(409).json({
          success: false,
          error: `O endereço "${slug}" já está a ser usado por outra loja. Escolhe outro.`,
        });
      }
      throw error;
    }

    invalidatePublicPageCache(slug);
    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("[Pages] PUT /settings error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao guardar configurações da loja." });
  }
});

pagesRouter.post("/upload-cover", (req, res, next) => {
  coverImageUpload(req, res, (err) => {
    if (err) {
      res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
        success: false,
        error: "Imagem inválida. Usa JPEG, PNG ou WebP até 5 MB.",
      });
      return;
    }
    next();
  });
}, async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });
  if (!req.file) return res.status(400).json({ success: false, error: "Seleciona uma imagem." });
  try {
    const ext = req.file.mimetype === "image/png" ? ".png" : req.file.mimetype === "image/webp" ? ".webp" : ".jpg";
    const filename = `cover-${userId}-${randomUUID()}${ext}`;
    await fs.promises.writeFile(path.join(pagesUploadsDir, filename), req.file.buffer);
    const protocol = req.headers["x-forwarded-proto"] || req.protocol;
    const host = req.headers["x-forwarded-host"] || req.get("host");
    const url = `${protocol}://${host}/uploads/${filename}`;
    return res.json({ success: true, data: { url } });
  } catch (err: any) {
    console.error("[Pages] upload-cover error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Não foi possível guardar a imagem de capa." });
  }
});

pagesRouter.get("/products", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  try {
    const [{ data: products, error: pErr }, { data: ppRows, error: ppErr }] = await Promise.all([
      supabaseAdmin
        .from("products")
        .select("id, name, description, price, currency, category, stock, track_stock, image_url, is_active")
        .eq("user_id", userId)
        .eq("is_active", true)
        .order("name", { ascending: true }),
      supabaseAdmin.from("product_pages").select("*").eq("user_id", userId),
    ]);

    if (pErr) throw pErr;
    const pageByProduct = new Map<string, any>();
    if (!ppErr && ppRows) {
      for (const row of ppRows as any[]) {
        pageByProduct.set(String(row.product_id), row);
      }
    }

    const merged = (products ?? []).map((p: any) => ({
      product: {
        id: p.id,
        name: p.name,
        description: p.description || "",
        price: Number(p.price ?? 0),
        currency: p.currency || "MT",
        category: p.category || null,
        stock: Number(p.stock ?? 0),
        track_stock: p.track_stock !== false,
        image_url: resolveProductImage(p),
      },
      page: pageByProduct.get(String(p.id)) ?? null,
    }));

    return res.json({
      success: true,
      migrationPending: Boolean(ppErr && isMissingTable(ppErr)),
      data: merged,
    });
  } catch (err: any) {
    console.error("[Pages] GET /products error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao carregar produtos." });
  }
});

pagesRouter.put("/products/:productId", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  const productId = String(req.params.productId || "").trim();
  if (!UUID_RE.test(productId)) {
    return res.status(400).json({ success: false, error: "ID de produto inválido." });
  }

  const body = req.body ?? {};
  try {
    const { data: product, error: prodErr } = await supabaseAdmin
      .from("products")
      .select("id, name")
      .eq("id", productId)
      .eq("user_id", userId)
      .maybeSingle();

    if (prodErr || !product) {
      return res.status(404).json({ success: false, error: "Produto não encontrado." });
    }

    const slug = normalizeSlug(body.slug || product.name);
    if (!SLUG_RE.test(slug)) {
      return res.status(400).json({
        success: false,
        error: "O slug do produto deve ter entre 3 e 40 caracteres (letras minúsculas, números e hífen).",
      });
    }

    const { data, error } = await supabaseAdmin
      .from("product_pages")
      .upsert(
        {
          user_id: userId,
          product_id: productId,
          slug,
          headline: typeof body.headline === "string" ? body.headline.trim().slice(0, 140) : null,
          subheadline: typeof body.subheadline === "string" ? body.subheadline.trim().slice(0, 260) : null,
          benefits_json: sanitizeBenefits(body.benefits_json),
          cta_label: typeof body.cta_label === "string" && body.cta_label.trim()
            ? body.cta_label.trim().slice(0, 60)
            : "Comprar agora no WhatsApp",
          is_published: body.is_published !== false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "product_id" }
      )
      .select("*")
      .single();

    if (error) {
      if (isMissingTable(error)) {
        return res.status(503).json({
          success: false,
          error: "A migração 65_agentx_pages.sql ainda não foi aplicada no Supabase.",
        });
      }
      if (String(error.code) === "23505") {
        return res.status(409).json({
          success: false,
          error: `Já existe outro produto na tua loja com o slug "${slug}".`,
        });
      }
      throw error;
    }

    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("[Pages] PUT /products/:productId error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao guardar página do produto." });
  }
});

// GET /api/pages/metrics — Métricas simples dos últimos 30 dias
pagesRouter.get("/metrics", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  try {
    const sinceIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: rows, error } = await supabaseAdmin
      .from("store_page_events")
      .select("event_type, created_at")
      .eq("user_id", userId)
      .gte("created_at", sinceIso)
      .limit(5000);

    if (error) {
      if (isMissingTable(error)) {
        return res.json({
          success: true,
          migrationPending: true,
          data: { views: 0, whatsappClicks: 0, ordersCreated: 0, periodDays: 30 },
        });
      }
      throw error;
    }

    let views = 0;
    let whatsappClicks = 0;
    let ordersCreated = 0;
    for (const r of rows ?? []) {
      if (r.event_type === "view") views += 1;
      else if (r.event_type === "whatsapp_click") whatsappClicks += 1;
      else if (r.event_type === "order_created") ordersCreated += 1;
    }

    return res.json({
      success: true,
      migrationPending: false,
      data: { views, whatsappClicks, ordersCreated, periodDays: 30 },
    });
  } catch (err: any) {
    console.error("[Pages] GET /metrics error:", err?.message || err);
    return res.json({
      success: true,
      data: { views: 0, whatsappClicks: 0, ordersCreated: 0, periodDays: 30 },
    });
  }
});

// GET /api/pages/preview — Pré-visualização autenticada do rascunho (mesmo com is_published = false)
pagesRouter.get("/preview", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Não autenticado." });

  try {
    const [{ data: store, error }, { data: company }, { data: userRow }, { data: products }, { data: ppRows }] =
      await Promise.all([
        supabaseAdmin.from("store_pages").select("*").eq("user_id", userId).maybeSingle(),
        supabaseAdmin.from("company_profile").select("name, settings").eq("user_id", userId).maybeSingle(),
        supabaseAdmin.from("users").select("phone, name").eq("id", userId).maybeSingle(),
        supabaseAdmin
          .from("products")
          .select("id, name, description, price, currency, category, stock, track_stock, image_url")
          .eq("user_id", userId)
          .eq("is_active", true)
          .order("name", { ascending: true }),
        supabaseAdmin
          .from("product_pages")
          .select("product_id, slug, headline, subheadline, benefits_json, cta_label, is_published")
          .eq("user_id", userId),
      ]);

    const fallbackName = company?.name || userRow?.name || "Minha Loja";
    const s = (!error && store)
      ? store
      : {
          slug: normalizeSlug(fallbackName) || "minha-loja",
          display_name: fallbackName,
          tagline: null,
          template: "store",
          theme_color: "#10b981",
          logo_url: (company?.settings as any)?.logo_url || null,
          whatsapp_phone: userRow?.phone || null,
          location_text: null,
          is_published: false,
          show_stock_badge: true,
          accepts_mpesa: true,
          accepts_emola: true,
          accepts_cash: true,
        };

    const ppMap = new Map<string, any>();
    for (const pp of (ppRows ?? []) as any[]) {
      ppMap.set(String(pp.product_id), pp);
    }

    const publicProducts = (products ?? []).map((p: any) => {
      const pp = ppMap.get(String(p.id));
      const stockInfo = publicStockLabel(p);
      return {
        id: p.id,
        slug: pp?.slug || normalizeSlug(p.name) || p.id,
        name: p.name,
        description: p.description || "",
        price: Number(p.price ?? 0),
        currency: p.currency || "MT",
        category: p.category || "Geral",
        image_url: resolveProductImage(p),
        headline: pp?.headline || null,
        subheadline: pp?.subheadline || null,
        benefits: Array.isArray(pp?.benefits_json) ? pp.benefits_json : [],
        cta_label: pp?.cta_label || "Pedir no WhatsApp",
        ...stockInfo,
      };
    });

    const { user_id: _omit, ...publicStore } = s as any;
    return res.json({
      success: true,
      data: {
        store: publicStore,
        products: publicProducts,
        preview: true,
      },
    });
  } catch (err: any) {
    console.error("[Pages] GET /preview error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao gerar pré-visualização." });
  }
});

// =============================================================================
// ROTAS PÚBLICAS (/api/public/pages/*) — SEM LOGIN
// Nunca expor: user_id, unit_cost, emails, chaves ou dados de outras lojas!
// =============================================================================
export const publicPagesRouter = express.Router();

// 60s in-memory cache for public store & product pages to relieve Supabase reads
const PUBLIC_PAGE_CACHE_TTL_MS = 60_000;
const publicPageCache = new Map<string, { payload: any; expiresAt: number }>();
const publicProductCache = new Map<string, { payload: any; expiresAt: number }>();

export function invalidatePublicPageCache(slug?: string) {
  if (slug) {
    const clean = normalizeSlug(slug);
    publicPageCache.delete(clean);
    for (const k of Array.from(publicProductCache.keys())) {
      if (k.startsWith(`${clean}:`)) publicProductCache.delete(k);
    }
  } else {
    publicPageCache.clear();
    publicProductCache.clear();
  }
}

publicPagesRouter.get("/:slug", async (req, res) => {
  const slug = normalizeSlug(req.params.slug);
  if (!SLUG_RE.test(slug)) {
    return res.status(404).json({ success: false, error: "Loja não encontrada." });
  }

  const cached = publicPageCache.get(slug);
  if (cached && Date.now() < cached.expiresAt) {
    return res.json(cached.payload);
  }

  try {
    const { data: store, error } = await supabaseAdmin
      .from("store_pages")
      .select("*")
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();

    if (error) {
      if (isMissingTable(error)) {
        return res.status(404).json({ success: false, error: "Loja indisponível." });
      }
      throw error;
    }
    if (!store) {
      return res.status(404).json({ success: false, error: "Loja não encontrada ou ainda não publicada." });
    }

    const [{ data: products }, { data: ppRows }] = await Promise.all([
      supabaseAdmin
        .from("products")
        .select("id, name, description, price, currency, category, stock, track_stock, image_url")
        .eq("user_id", store.user_id)
        .eq("is_active", true)
        .order("name", { ascending: true }),
      supabaseAdmin
        .from("product_pages")
        .select("product_id, slug, headline, subheadline, benefits_json, cta_label, is_published")
        .eq("user_id", store.user_id)
        .eq("is_published", true),
    ]);

    const ppMap = new Map<string, any>();
    for (const pp of (ppRows ?? []) as any[]) {
      ppMap.set(String(pp.product_id), pp);
    }

    const publicProducts = (products ?? []).map((p: any) => {
      const pp = ppMap.get(String(p.id));
      const stockInfo = publicStockLabel(p);
      return {
        id: p.id,
        slug: pp?.slug || normalizeSlug(p.name) || p.id,
        name: p.name,
        description: p.description || "",
        price: Number(p.price ?? 0),
        currency: p.currency || "MT",
        category: p.category || "Geral",
        image_url: resolveProductImage(p),
        headline: pp?.headline || null,
        subheadline: pp?.subheadline || null,
        benefits: Array.isArray(pp?.benefits_json) ? pp.benefits_json : [],
        cta_label: pp?.cta_label || "Pedir no WhatsApp",
        ...stockInfo,
      };
    });

    // Omit user_id completely from public response
    const publicStore = pickPublicStore(store);
    const responsePayload = {
      success: true,
      data: {
        store: publicStore,
        products: publicProducts,
      },
    };
    publicPageCache.set(slug, { payload: responsePayload, expiresAt: Date.now() + PUBLIC_PAGE_CACHE_TTL_MS });
    return res.json(responsePayload);
  } catch (err: any) {
    console.error("[PublicPages] GET /:slug error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao carregar loja." });
  }
});

publicPagesRouter.get("/:slug/orders/:orderNumber", publicOrderTrackLimit, async (req, res) => {
  const slug = normalizeSlug(req.params.slug);
  const orderNumber = String(req.params.orderNumber || "").trim().toUpperCase();
  if (!SLUG_RE.test(slug) || !/^[A-Z0-9-]{4,32}$/.test(orderNumber)) {
    return res.status(404).json({ success: false, error: "Pedido não encontrado." });
  }
  try {
    const { data: store } = await supabaseAdmin
      .from("store_pages")
      .select("user_id, display_name, slug, whatsapp_phone, theme_color")
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();
    if (!store) return res.status(404).json({ success: false, error: "Loja não encontrada." });

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, order_number, status, total_amount, currency, created_at, updated_at, fulfilled_at, order_items(product_name, quantity)")
      .eq("user_id", store.user_id)
      .ilike("order_number", orderNumber)
      .limit(1)
      .maybeSingle();
    if (!order) return res.status(404).json({ success: false, error: "Pedido não encontrado nesta loja." });

    const { data: ops } = await supabaseAdmin
      .from("agent_operations")
      .select("step, description, created_at")
      .eq("order_id", order.id)
      .eq("user_id", store.user_id)
      .order("created_at", { ascending: true });

    const stepLabels: Record<string, string> = {
      order_created: "Pedido recebido",
      verification_pending: "Pagamento em verificação",
      admin_approved: "Pagamento confirmado",
      delivery_preparing: "A preparar",
      delivery_ready_for_pickup: "Pronto para levantamento",
      delivery_in_transit: "Em transporte (delivery)",
      delivery_delivered: "Entregue",
      fulfilled: "Entregue",
      order_cancelled: "Cancelado",
    };

    const stageOrder = ["delivery_preparing", "delivery_ready_for_pickup", "delivery_in_transit", "delivery_delivered", "fulfilled"];
    let deliveryStage = "received";
    if (order.status === "paid") deliveryStage = "paid";
    if (order.status === "fulfilled") deliveryStage = "delivered";
    if (order.status === "cancelled") deliveryStage = "cancelled";
    for (const ev of ops ?? []) {
      if (stageOrder.includes(ev.step)) {
        deliveryStage =
          ev.step === "delivery_preparing"
            ? "preparing"
            : ev.step === "delivery_ready_for_pickup"
              ? "ready_for_pickup"
              : ev.step === "delivery_in_transit"
                ? "in_transit"
                : "delivered";
      }
    }

    return res.json({
      success: true,
      data: {
        storeName: store.display_name,
        orderNumber: order.order_number,
        status: order.status,
        deliveryStage,
        totalAmount: Number(order.total_amount ?? 0),
        currency: order.currency || "MT",
        createdAt: order.created_at,
        updatedAt: order.updated_at || order.fulfilled_at || order.created_at,
        items: (order.order_items ?? []).map((it: any) => ({
          name: String(it.product_name || ""),
          quantity: Number(it.quantity || 1),
        })),
        timeline: (ops ?? [])
          .filter((ev) => Object.hasOwn(stepLabels, ev.step))
          .map((ev) => ({
            step: ev.step,
            label: stepLabels[ev.step],
            at: ev.created_at,
          })),
      },
    });
  } catch (err: any) {
    console.error("[PublicPages] GET /:slug/orders/:orderNumber error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao consultar estado do pedido." });
  }
});

publicPagesRouter.get("/:slug/:productSlug", async (req, res) => {
  const slug = normalizeSlug(req.params.slug);
  const productSlug = normalizeSlug(req.params.productSlug);
  if (!SLUG_RE.test(slug) || !productSlug) {
    return res.status(404).json({ success: false, error: "Produto não encontrado." });
  }

  const productCacheKey = `${slug}:${productSlug}`;
  const cachedProduct = publicProductCache.get(productCacheKey);
  if (cachedProduct && Date.now() < cachedProduct.expiresAt) {
    return res.json(cachedProduct.payload);
  }

  try {
    const { data: store, error } = await supabaseAdmin
      .from("store_pages")
      .select("*")
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();

    if (error || !store) {
      return res.status(404).json({ success: false, error: "Loja não encontrada." });
    }

    // Try exact product_pages slug match first
    const { data: pp } = await supabaseAdmin
      .from("product_pages")
      .select("product_id, slug, headline, subheadline, benefits_json, cta_label, is_published")
      .eq("user_id", store.user_id)
      .eq("slug", productSlug)
      .eq("is_published", true)
      .maybeSingle();

    let product: any = null;
    if (pp?.product_id) {
      const { data: p } = await supabaseAdmin
        .from("products")
        .select("id, name, description, price, currency, category, stock, track_stock, image_url")
        .eq("id", pp.product_id)
        .eq("user_id", store.user_id)
        .eq("is_active", true)
        .maybeSingle();
      product = p;
    } else {
      // Fallback: match by normalized product name or UUID
      const { data: allProducts } = await supabaseAdmin
        .from("products")
        .select("id, name, description, price, currency, category, stock, track_stock, image_url")
        .eq("user_id", store.user_id)
        .eq("is_active", true);
      product = (allProducts ?? []).find(
        (p: any) => p.id === productSlug || normalizeSlug(p.name) === productSlug
      );
    }

    if (!product) {
      return res.status(404).json({ success: false, error: "Produto não encontrado." });
    }

    const { user_id: _omit, ...publicStore } = store as any;
    const prodPayload = {
      success: true,
      data: {
        store: publicStore,
        product: {
          id: product.id,
          slug: pp?.slug || normalizeSlug(product.name) || product.id,
          name: product.name,
          description: product.description || "",
          price: Number(product.price ?? 0),
          currency: product.currency || "MT",
          category: product.category || "Geral",
          image_url: resolveProductImage(product),
          headline: pp?.headline || product.name,
          subheadline: pp?.subheadline || product.description || "",
          benefits: Array.isArray(pp?.benefits_json) ? pp.benefits_json : [],
          cta_label: pp?.cta_label || "Comprar agora no WhatsApp",
          ...publicStockLabel(product),
        },
      },
    };
    publicProductCache.set(productCacheKey, { payload: prodPayload, expiresAt: Date.now() + PUBLIC_PAGE_CACHE_TTL_MS });
    return res.json(prodPayload);
  } catch (err: any) {
    console.error("[PublicPages] GET /:slug/:productSlug error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao carregar produto." });
  }
});

publicPagesRouter.post("/:slug/event", async (req, res) => {
  const slug = normalizeSlug(req.params.slug);
  const eventType = String(req.body?.event_type || "").trim();
  if (!SLUG_RE.test(slug) || !["view", "whatsapp_click"].includes(eventType)) {
    return res.json({ success: true });
  }
  const productIdRaw = String(req.body?.product_id || "").trim();
  const productId = UUID_RE.test(productIdRaw) ? productIdRaw : null;

  try {
    const { data: store } = await supabaseAdmin
      .from("store_pages")
      .select("id, user_id")
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();
    if (!store?.user_id) return res.json({ success: true });

    await supabaseAdmin.from("store_page_events").insert({
      store_page_id: store.id,
      user_id: store.user_id,
      event_type: eventType,
      product_id: productId,
    });
  } catch {
    // Non-blocking metrics
  }
  return res.json({ success: true });
});

publicPagesRouter.post("/:slug/orders", publicOrderCreateLimit, async (req, res) => {
  const slug = normalizeSlug(req.params.slug);
  if (!SLUG_RE.test(slug)) {
    return res.status(404).json({ success: false, error: "Loja não encontrada." });
  }

  const body = req.body ?? {};
  const customerName = String(body.customer_name || "Cliente Web").trim().slice(0, 100) || "Cliente Web";
  const rawPhone = String(body.customer_phone || "").trim();
  const customerPhone = rawPhone ? normalizeContactPhone(rawPhone) || "" : "";
  const deliveryType = body.delivery_type === "pickup" ? "pickup" : "delivery";
  const deliveryAddress = String(body.delivery_address || "").trim().slice(0, 220);
  const paymentRaw = String(body.payment_method || "").trim().toLowerCase();
  const paymentMethod = ["mpesa", "emola", "cash"].includes(paymentRaw) ? paymentRaw : null;
  const note = String(body.note || "").trim().slice(0, 200);
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (!rawItems.length) {
    return res.status(400).json({ success: false, error: "Adiciona pelo menos um item ao pedido." });
  }

  try {
    const { data: store, error } = await supabaseAdmin
      .from("store_pages")
      .select("id, user_id, display_name, whatsapp_phone, is_published")
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();

    if (error || !store) {
      return res.status(404).json({ success: false, error: "Loja não encontrada." });
    }

    const qtyById = new Map<string, number>();
    for (const it of rawItems) {
      const pid = String(it?.product_id || "").trim();
      const qty = Math.min(999, Math.max(1, Math.round(Number(it?.quantity ?? 1))));
      if (!UUID_RE.test(pid)) continue;
      qtyById.set(pid, (qtyById.get(pid) ?? 0) + qty);
    }
    if (!qtyById.size) {
      return res.status(400).json({ success: false, error: "Itens inválidos." });
    }

    const { data: products } = await supabaseAdmin
      .from("products")
      .select("id, name, price, currency, stock, track_stock")
      .eq("user_id", store.user_id)
      .eq("is_active", true)
      .in("id", [...qtyById.keys()]);

    const lines: Array<{ product_id: string; name: string; quantity: number; unit_price: number; total_price: number; currency: string }> = [];
    for (const p of (products ?? []) as any[]) {
      const qty = qtyById.get(String(p.id)) ?? 0;
      if (!qty) continue;
      if (p.track_stock !== false && Number(p.stock ?? 0) < qty) {
        return res.status(409).json({
          success: false,
          error: `Stock insuficiente para "${p.name}".`,
        });
      }
      const price = Number(p.price ?? 0);
      lines.push({
        product_id: String(p.id),
        name: String(p.name),
        quantity: qty,
        unit_price: price,
        total_price: Number((price * qty).toFixed(2)),
        currency: String(p.currency || "MT"),
      });
    }

    if (!lines.length) {
      return res.status(404).json({ success: false, error: "Nenhum produto disponível encontrado." });
    }

    const totalAmount = Number(lines.reduce((s, l) => s + l.total_price, 0).toFixed(2));
    const currency = lines[0].currency || "MT";
    const orderNumber = `WEB-${randomBytes(3).toString("hex").toUpperCase()}`;

    const paymentLabel =
      paymentMethod === "mpesa" ? "M-Pesa" : paymentMethod === "emola" ? "e-Mola" : paymentMethod === "cash" ? "Dinheiro" : "";
    const deliveryLabel = deliveryType === "pickup" ? "Levantamento na loja" : "Entrega";
    const noteParts = [
      `Pedido via AgentX Pages (/loja/${slug})`,
      `${deliveryLabel}${deliveryType === "delivery" && deliveryAddress ? `: ${deliveryAddress}` : ""}`,
      paymentLabel ? `Pagamento: ${paymentLabel}` : null,
      note ? `Obs: ${note}` : null,
    ].filter(Boolean);

    const { data: order, error: oErr } = await supabaseAdmin
      .from("orders")
      .insert({
        user_id: store.user_id,
        order_number: orderNumber,
        customer_name: customerName,
        customer_phone: customerPhone,
        total_amount: totalAmount,
        currency,
        status: "pending",
        channel: "web",
        payment_status: "pending",
        payment_method: paymentMethod,
        pos_note: noteParts.join(" · "),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select("id, order_number")
      .single();

    if (oErr || !order) throw oErr || new Error("Erro ao criar pedido.");

    await supabaseAdmin.from("order_items").insert(
      lines.map((l) => ({
        order_id: order.id,
        product_id: l.product_id,
        product_name: l.name,
        quantity: l.quantity,
        unit_price: l.unit_price,
        total_price: l.total_price,
      }))
    );

    // Record conversion event (best-effort)
    void Promise.resolve(
      supabaseAdmin.from("store_page_events").insert({
        store_page_id: store.id,
        user_id: store.user_id,
        event_type: "order_created",
        product_id: lines.length === 1 ? lines[0].product_id : null,
      })
    ).catch(() => {});

    const storePhone = normalizeContactPhone(String(store.whatsapp_phone || ""));
    const summaryLines = lines.map((l) => `• ${l.quantity}x ${l.name} (${l.total_price.toLocaleString("pt-MZ")} ${currency})`);
    const extraLines = [
      customerName && customerName !== "Cliente Web" ? `Nome: ${customerName}` : null,
      customerPhone ? `Telefone: ${customerPhone}` : null,
      `Recebimento: ${deliveryLabel}${deliveryType === "delivery" && deliveryAddress ? ` (${deliveryAddress})` : ""}`,
      paymentLabel ? `Pagamento preferido: ${paymentLabel}` : null,
      note ? `Observação: ${note}` : null,
    ].filter(Boolean);

    const waMessage =
      `Olá ${store.display_name}! Quero confirmar o meu pedido *${order.order_number}*:\n\n` +
      `${summaryLines.join("\n")}\n\n` +
      `*Total: ${totalAmount.toLocaleString("pt-MZ")} ${currency}*` +
      (extraLines.length ? `\n\n${extraLines.join("\n")}` : "");

    const whatsappUrl = storePhone
      ? `https://wa.me/${storePhone}?text=${encodeURIComponent(waMessage)}`
      : null;

    // Non-blocking WhatsApp alert to the seller so no web order is missed
    void (async () => {
      try {
        if (whatsappManager.getSession(store.user_id)?.status !== "connected") return;
        const me = whatsappManager.getMe(store.user_id);
        const ownerDigits = storePhone || (me?.id ? me.id.split(":")[0].replace(/\D/g, "") : "");
        if (!ownerDigits) return;
        const sellerAlert =
          `🛒 *Novo pedido na tua loja (${store.display_name})!*\n\n` +
          `Pedido: *${order.order_number}*\n` +
          `${summaryLines.join("\n")}\n\n` +
          `*Total: ${totalAmount.toLocaleString("pt-MZ")} ${currency}*\n` +
          `${extraLines.join("\n")}`;
        await whatsappManager.sendMessage(store.user_id, `${ownerDigits}@s.whatsapp.net`, sellerAlert);
      } catch (notifyErr) {
        console.warn("[PublicPages] Seller WhatsApp alert skipped:", (notifyErr as Error)?.message || notifyErr);
      }
    })();

    return res.status(201).json({
      success: true,
      data: {
        order_number: order.order_number,
        total_amount: totalAmount,
        currency,
        whatsapp_url: whatsappUrl,
        message: waMessage,
      },
    });
  } catch (err: any) {
    console.error("[PublicPages] POST /:slug/orders error:", err?.message || err);
    return res.status(500).json({ success: false, error: "Erro ao registar pedido." });
  }
});

// Helper for server-side Open Graph meta injection on /loja/:slug and /loja/:slug/:productSlug
export async function buildStoreOgTags(urlPath: string, origin: string): Promise<string | null> {
  const match = urlPath.match(/^\/loja\/([^/?#]+)(?:\/([^/?#]+))?/i);
  if (!match) return null;
  const slug = normalizeSlug(decodeURIComponent(match[1]));
  const productSlug = match[2] ? normalizeSlug(decodeURIComponent(match[2])) : null;
  if (!SLUG_RE.test(slug)) return null;

  try {
    const { data: store } = await supabaseAdmin
      .from("store_pages")
      .select("user_id, display_name, tagline, logo_url")
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();
    if (!store) return null;

    let title = `${store.display_name} — Loja Online`;
    let description = store.tagline || `Faz o teu pedido direto no WhatsApp em ${store.display_name}.`;
    let image = store.logo_url || "";

    if (productSlug) {
      const { data: pp } = await supabaseAdmin
        .from("product_pages")
        .select("product_id, headline, subheadline")
        .eq("user_id", store.user_id)
        .eq("slug", productSlug)
        .eq("is_published", true)
        .maybeSingle();
      if (pp?.product_id) {
        const { data: p } = await supabaseAdmin
          .from("products")
          .select("name, description, price, currency, image_url")
          .eq("id", pp.product_id)
          .maybeSingle();
        if (p) {
          title = `${pp.headline || p.name} (${Number(p.price || 0).toLocaleString("pt-MZ")} ${p.currency || "MT"}) · ${store.display_name}`;
          description = pp.subheadline || p.description || description;
          if (p.image_url) image = p.image_url;
        }
      }
    }

    if (image && !/^https?:\/\//i.test(image)) {
      image = `${origin}${image.startsWith("/") ? image : `/${image}`}`;
    }
    const pageUrl = `${origin}${urlPath.split("?")[0]}`;

    return [
      `<title>${escapeHtmlAttr(title)}</title>`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
      `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
      `<meta property="og:url" content="${escapeHtmlAttr(pageUrl)}" />`,
      image ? `<meta property="og:image" content="${escapeHtmlAttr(image)}" />` : "",
      `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}" />`,
      `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
      `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
      image ? `<meta name="twitter:image" content="${escapeHtmlAttr(image)}" />` : "",
    ]
      .filter(Boolean)
      .join("\n    ");
  } catch {
    return null;
  }
}
