import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { AuthRequest } from "../middleware/auth.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { provisionStarterFlowForNiche } from "../services/nicheFlows.ts";
import { clearUserMenuStates } from "../automationManager.ts";

const router = Router();

// 120s per-user cache for GET /api/company/profile to reduce Supabase reads
const COMPANY_PROFILE_CACHE_TTL_MS = 120_000;
const companyProfileCache = new Map<string, { data: any; expiresAt: number }>();

export function invalidateCompanyProfileCache(userId?: string) {
  if (userId) companyProfileCache.delete(userId);
  else companyProfileCache.clear();
}

export const CANONICAL_BUSINESS_TYPES = [
  "general",
  "clinic",
  "retail",
  "restaurant",
  "services",
  "pharmacy",
  "real_estate",
  "education",
  "auto"
] as const;
export type CanonicalBusinessType = typeof CANONICAL_BUSINESS_TYPES[number];

export function normalizeBusinessType(raw: string): CanonicalBusinessType {
  if (!raw) return "general";
  const lower = raw.trim().toLowerCase();
  if (lower === "clinic" || lower === "clinica" || lower === "saude" || lower === "consultorio") return "clinic";
  if (lower === "pharmacy" || lower === "farmacia" || lower === "drogaria") return "pharmacy";
  if (lower === "retail" || lower === "vendas" || lower === "comercio" || lower === "loja" || lower === "ecommerce") return "retail";
  if (lower === "restaurant" || lower === "restaurante" || lower === "bar" || lower === "alimentacao" || lower === "lanchonete") return "restaurant";
  if (lower === "services" || lower === "servicos" || lower === "estetica" || lower === "salon" || lower === "salao" || lower === "barbearia") return "services";
  if (lower === "auto" || lower === "oficina" || lower === "mecanica" || lower === "viaturas" || lower === "rentacar") return "auto";
  if (lower === "real_estate" || lower === "imobiliaria" || lower === "imoveis" || lower === "arrendamento") return "real_estate";
  if (lower === "education" || lower === "escola" || lower === "cursos" || lower === "formacao" || lower === "explicacoes") return "education";
  return "general";
}

/**
 * GET /api/company/profile
 * Retrieves the canonical company profile for the authenticated tenant.
 * Atomically initializes default 'general' profile if none exists.
 */
router.get("/profile", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }

  const cachedProfile = companyProfileCache.get(userId);
  if (cachedProfile && Date.now() < cachedProfile.expiresAt) {
    return res.json({ success: true, data: cachedProfile.data });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("company_profile")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      console.error("[Company Profile] Error fetching profile:", error);
      return res.status(500).json({ success: false, error: error.message });
    }

    if (data) {
      const normalized = {
        id: data.id,
        userId: data.user_id,
        name: data.name || "Minha Empresa",
        type: normalizeBusinessType(data.type),
        description: data.description || "",
        timezone: data.timezone || "Africa/Maputo",
        settings: data.settings || {},
        updatedAt: data.updated_at
      };
      companyProfileCache.set(userId, { data: normalized, expiresAt: Date.now() + COMPANY_PROFILE_CACHE_TTL_MS });
      return res.json({ success: true, data: normalized });
    }

    // Default initialization (general)
    const { data: created, error: createErr } = await supabaseAdmin
      .from("company_profile")
      .insert({
        user_id: userId,
        name: "Minha Empresa",
        type: "general",
        description: "",
        timezone: "Africa/Maputo",
        settings: {}
      })
      .select()
      .single();

    if (createErr) {
      console.error("[Company Profile] Error creating default profile:", createErr);
      return res.status(500).json({ success: false, error: createErr.message });
    }

    res.json({
      success: true,
      data: {
        id: created.id,
        userId: created.user_id,
        name: created.name,
        type: normalizeBusinessType(created.type),
        description: created.description,
        timezone: created.timezone,
        settings: created.settings,
        updatedAt: created.updated_at
      }
    });
  } catch (err: any) {
    console.error("[Company Profile] Unexpected error:", err);
    res.status(500).json({ success: false, error: err.message || "Erro ao obter perfil da empresa." });
  }
});

/**
 * PUT /api/company/profile
 * Updates canonical company profile (type, name, description, timezone, settings).
 */
router.put("/profile", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }

  const { name, type, description, timezone, settings } = req.body;

  if (timezone !== undefined && (typeof timezone !== "string" || !timezone.trim() || timezone.length > 100)) {
    return res.status(400).json({ success: false, error: "Fuso horário inválido." });
  }
  const suppliedZone = typeof timezone === "string" ? timezone.trim() : undefined;
  if (suppliedZone) {
    try {
      new Intl.DateTimeFormat("pt-MZ", { timeZone: suppliedZone }).format();
    } catch {
      return res.status(400).json({ success: false, error: "Fuso horário inválido." });
    }
  }

  try {
    const { data: existing } = await supabaseAdmin
      .from("company_profile")
      .select("id, type, timezone")
      .eq("user_id", userId)
      .maybeSingle();

    const tz = suppliedZone ?? existing?.timezone ?? "Africa/Maputo";
    const resolvedType = type !== undefined ? normalizeBusinessType(type) : (existing?.type ? normalizeBusinessType(existing.type) : "general");
    let result;
    const canonicalType = resolvedType;
    if (existing) {
      const { data, error } = await supabaseAdmin
        .from("company_profile")
        .update({
          name: name !== undefined ? name : undefined,
          type: resolvedType,
          description: description !== undefined ? description : undefined,
          timezone: tz,
          settings: settings !== undefined ? settings : undefined,
          updated_at: new Date().toISOString()
        })
        .eq("user_id", userId)
        .select()
        .single();

      if (error) throw error;
      result = data;
    } else {
      const { data, error } = await supabaseAdmin
        .from("company_profile")
        .insert({
          user_id: userId,
          name: name || "Minha Empresa",
          type: canonicalType,
          description: description || "",
          timezone: tz,
          settings: settings || {}
        })
        .select()
        .single();

      if (error) throw error;
      result = data;
    }

    // Audit log
    try {
      await supabaseAdmin.from("logs").insert({
        user_id: userId,
        level: "info",
        source: "backend",
        category: "system",
        message: `Perfil de negócio atualizado para '${canonicalType}' (Fuso horário: ${tz})`,
        details: { previousType: existing?.type, newType: canonicalType, name: result.name }
      });
    } catch {}

    let starterFlow: any = null;
    if (!existing || normalizeBusinessType(existing.type) !== canonicalType) {
      await clearUserMenuStates(userId);
      try {
        starterFlow = await provisionStarterFlowForNiche(userId, canonicalType);
      } catch (flowErr: any) {
        console.warn("[Company Profile] Starter flow provisioning skipped:", flowErr?.message || flowErr);
      }
    }

    console.log(`[Company Profile] User ${userId} updated business profile to '${canonicalType}'`);
    invalidateCompanyProfileCache(userId);

    res.json({
      success: true,
      message: "Perfil da empresa atualizado com sucesso.",
      starterFlow: starterFlow ? { action: starterFlow.action, niche: starterFlow.niche, menuId: starterFlow.menu?.id ?? null } : null,
      data: {
        id: result.id,
        userId: result.user_id,
        name: result.name,
        type: normalizeBusinessType(result.type),
        description: result.description,
        timezone: result.timezone,
        settings: result.settings,
        updatedAt: result.updated_at
      }
    });
  } catch (err: any) {
    console.error("[Company Profile] Error updating profile:", err);
    res.status(500).json({ success: false, error: err.message || "Erro ao atualizar perfil da empresa." });
  }
});

const logoUploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(logoUploadsDir)) fs.mkdirSync(logoUploadsDir, { recursive: true });
const logoUpload = multer({
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ok = ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
    cb(null, ok);
  },
}).single("logo");

/**
 * POST /api/company/logo
 * Uploads company logo (PNG/JPEG/WebP up to 3 MB) and saves settings.logo_url.
 */
router.post("/logo", (req, res, next) => {
  logoUpload(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, error: "Imagem inválida. Usa PNG, JPEG ou WebP até 3 MB." });
    }
    next();
  });
}, async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });
  if (!req.file) return res.status(400).json({ success: false, error: "Escolhe uma imagem para a logo." });

  try {
    const ext = req.file.mimetype === "image/png" ? ".png" : req.file.mimetype === "image/webp" ? ".webp" : ".jpg";
    const filename = `company-logo-${userId}-${randomUUID()}${ext}`;
    await fs.promises.writeFile(path.join(logoUploadsDir, filename), req.file.buffer);
    const protocol = req.headers["x-forwarded-proto"] || req.protocol;
    const host = req.headers["x-forwarded-host"] || req.get("host");
    const logoUrl = `${protocol}://${host}/uploads/${filename}`;

    const { data: existing } = await supabaseAdmin
      .from("company_profile")
      .select("id, settings")
      .eq("user_id", userId)
      .maybeSingle();

    const mergedSettings = {
      ...((existing?.settings && typeof existing.settings === "object" ? existing.settings : {}) as Record<string, any>),
      logo_url: logoUrl,
    };

    if (existing?.id) {
      await supabaseAdmin
        .from("company_profile")
        .update({ settings: mergedSettings, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
    } else {
      await supabaseAdmin
        .from("company_profile")
        .insert({
          user_id: userId,
          name: "Minha Empresa",
          type: "general",
          timezone: "Africa/Maputo",
          settings: mergedSettings,
        });
    }

    return res.json({ success: true, logo_url: logoUrl });
  } catch (err: any) {
    console.error("[Company Logo] Upload failed:", err?.message || err);
    return res.status(500).json({ success: false, error: "Não foi possível guardar a logo da empresa." });
  }
});

export default router;

