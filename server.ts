import { voiceUploadOwner } from "./shared/voiceAudio.ts";
import "./backend/loadEnv.ts";
import express from "express";
import { randomUUID } from "node:crypto";
import { publicConfig } from "./shared/publicConfig.ts";
import { createServer as createViteServer } from "vite";
import path from "path";
import cors from "cors";
import whatsappRoutes from "./backend/routes/whatsapp.ts";
import contactRoutes from "./backend/routes/contacts.ts";
import leadRoutes from "./backend/routes/leads.ts";
import aiRoutes from "./backend/routes/ai.ts";
import adminRoutes from "./backend/routes/admin.ts";
import authRoutes from "./backend/routes/auth.ts";
import agentRoutes from "./backend/routes/agent.ts";
import templateRoutes from "./backend/routes/templates.ts";
import packRoutes from "./backend/routes/packs.ts";
import mediaRoutes from "./backend/routes/media.ts";
import menuRoutes from "./backend/routes/menus.ts";
import appointmentRoutes from "./backend/routes/appointments.ts";
import scheduleRoutes from "./backend/routes/schedule.ts";
import groupProofRoutes from "./backend/routes/groupProofs.ts";
import commerceRoutes from "./backend/routes/commerce.ts";
import posRoutes from "./backend/routes/pos.ts";
import receiptsRoutes from "./backend/routes/receipts.ts";
import sellerTeamRoutes from "./backend/routes/sellerTeam.ts";
import teamRoutes from "./backend/routes/team.ts";
import plansRoutes, { fetchPlanCatalog, handleGetPlanCatalog, handleGetAddonCatalog, handleAdminUpdatePlan, adminListOrganizationsHandler, adminUpdateOrganizationPlanHandler, adminListAddonsHandler, adminUpdateAddonHandler } from "./backend/routes/plans.ts";
import catalogCampaignRoutes from "./backend/routes/catalogCampaigns.ts";
import v2CommerceRoutes from "./backend/routes/v2Commerce.ts";
import companyRoutes from "./backend/routes/company.ts";
import integrationRoutes from "./backend/routes/integrations.ts";
import analyticsRoutes from "./backend/routes/analytics.ts";
import webhookRoutes from "./backend/routes/webhooks.ts";
import reportsRoutes from "./backend/routes/reports.ts";
import pushRoutes from "./backend/routes/push.ts";
import { knowledgeRoutes, aiEvolutionRoutes } from "./backend/routes/knowledge.ts";
import { createRadarRouter } from "./backend/routes/radar.ts";
import subscriptionRoutes from "./backend/routes/subscriptions.ts";
import planUpgradesRoutes from "./backend/routes/planUpgrades.ts";
import { startScheduler } from "./backend/scheduler.ts";
import { startNicheReportScheduler } from "./backend/services/nicheReportScheduler.ts";
import { startPlanExpiryScheduler } from "./backend/services/planExpiryAlerts.ts";
import { startAbandonedRecoveryScheduler } from "./backend/services/abandonedRecovery.ts";
import recoveryRoutes from "./backend/routes/recovery.ts";
import { pagesRouter, publicPagesRouter, buildStoreOgTags } from "./backend/routes/pages.ts";
import { getTrialCampaignConfig, saveTrialCampaignConfig } from "./backend/services/trialCampaign.ts";
import { PLAN_DEFINITIONS } from "./backend/config/plans.ts";
import { authenticate } from "./backend/middleware/auth.ts";
import { requireFeature } from "./backend/middleware/planGuard.ts";
import fs from "fs";

import { whatsappManager } from "./backend/whatsappManager.ts";
import { flushAllAuthStates } from "./backend/lib/supabaseAuthState.ts";
import { supabaseAdmin, supabaseAdminConfigured } from "./backend/supabaseAdmin.ts";
import { registerOperations } from "./backend/routes/operations.ts";
import { frontendProblem } from "./backend/services/releaseReadiness.ts";
import { startDigitalDeliveryWorker, type DeliveryWorkerState } from "./backend/services/digitalDeliveryWorker.ts";

async function startServer() {
  console.log("[Startup] Starting server...");
  console.log("[Startup] NODE_ENV:", process.env.NODE_ENV);
  console.log("[Startup] PORT:", process.env.PORT);
  
  const app = express();
  const PORT = process.env.PORT || 3000;
  const lifecycle = new AbortController();
  const runtimeEnv = publicConfig(process.env);
  const release = /^[0-9a-f]{7,40}$/.test(process.env.AGENTX_RELEASE ?? "") ? process.env.AGENTX_RELEASE! : null;
  const schedulerEnabled = supabaseAdminConfigured && process.env.DISABLE_SCHEDULER !== "true";
  const deliveryEnabled = supabaseAdminConfigured && process.env.DISABLE_DIGITAL_DELIVERY_WORKER !== "true";
  let delivery: ReturnType<typeof startDigitalDeliveryWorker> | undefined;
  const deliveryState: DeliveryWorkerState = deliveryEnabled ? "starting" : "disabled";

  // Trust reverse proxy (Nginx, Traefik, Docker, Cloudflare)
  app.set("trust proxy", 1);

  // Security headers (camera & microphone allowed same-origin for barcode scanner & voice notes)
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
    if (process.env.NODE_ENV === "production") {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  app.use(cors({
    origin: true,
    credentials: true,
    exposedHeaders: ["X-Request-Id"]
  }));
  app.use("/api", (req, res, next) => {
    const requestId = randomUUID();
    res.set("X-Request-Id", requestId);
    if (req.path !== "/ready") res.once("finish", () => {
      if (res.statusCode >= 500) console.warn("[API] Request failed", { requestId, method: req.method, status: res.statusCode });
    });
    next();
  });
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({
      success: true,
      message: "API is working 🚀",
      timestamp: new Date().toISOString(),
      env: process.env.NODE_ENV
    });
  });

  // Global Request Logger (Simplified for production)
  app.use((req, res, next) => {
    if (req.url.startsWith("/api") && process.env.NODE_ENV !== "production") {
      console.log(`[API Request] ${req.method} ${req.url}`);
    }
    next();
  });

  const { checkCore } = registerOperations(app, {
    databaseConfigured: supabaseAdminConfigured,
    frontendReady: () => process.env.NODE_ENV !== "production" ||
      frontendProblem(process.env, path.join(process.cwd(), "dist", "index.html")) === null,
    release,
    schedulerEnabled,
    whatsappStatus: (userId) => whatsappManager.getSessionStatus(userId),
    deliveryStatus: () => delivery?.status() ?? { state: deliveryState, lastSuccessAt: null }
  });

  // API Routes
  app.use("/api/whatsapp/groups/:jid/payment-proofs", authenticate, requireFeature("groups"), groupProofRoutes);
  app.use("/api/whatsapp/groups", authenticate, requireFeature("groups"));
  app.use("/api/whatsapp", authenticate, whatsappRoutes);
  app.use("/api/contacts", authenticate, contactRoutes);
  app.use("/api/leads/radar", authenticate, createRadarRouter(supabaseAdmin));
  app.use("/api/leads", authenticate, leadRoutes);
  app.use("/api/auth", authRoutes);
  
  // Public Plans Route (backed by plan_catalog with safe fallback)
  app.get("/api/plans", async (_req, res) => {
    try {
      const catalog = await fetchPlanCatalog(true);
      const data = catalog.map((row) => ({
        ...row,
        // Legacy aliases for backward compatibility
        price: row.monthly_price_mt ?? 0,
        price_mt: row.monthly_price_mt,
        duration_days: 30,
      }));
      res.json({ success: true, data });
    } catch (err: any) {
      console.error("Failed to fetch plans from plan_catalog:", err);
      res.status(500).json({ success: false, error: err?.message || "Erro ao carregar planos." });
    }
  });
  
  // Protected Routes
  app.use("/api/knowledge", authenticate, knowledgeRoutes);
  app.use("/api/ai", authenticate, aiEvolutionRoutes);
  app.use("/api/ai", authenticate, aiRoutes);
  app.get("/api/plans/catalog", handleGetPlanCatalog);
  app.get("/api/plans/addons", handleGetAddonCatalog);
  app.get("/api/admin/addons", authenticate, adminListAddonsHandler);
  app.put("/api/admin/addons/:id", authenticate, adminUpdateAddonHandler);
  app.get("/api/public/trial-campaign", async (_req, res) => {
    try {
      const cfg = await getTrialCampaignConfig();
      const spotsLeft = cfg.maxClaims === null ? null : Math.max(0, cfg.maxClaims - cfg.claimsUsed);
      res.json({
        success: true,
        data: {
          linkEnabled: cfg.linkEnabled && (spotsLeft === null || spotsLeft > 0),
          trialPlan: cfg.trialPlan,
          trialPlanName: PLAN_DEFINITIONS[cfg.trialPlan]?.name || cfg.trialPlan,
          durationDays: cfg.durationDays,
          spotsLeft,
        },
      });
    } catch {
      res.json({ success: true, data: { linkEnabled: false } });
    }
  });
  app.get("/api/admin/trial-campaign", authenticate, async (req: any, res) => {
    const role = String(req.user?.role || "").toLowerCase();
    if (role !== "admin" && role !== "superadmin") {
      return res.status(403).json({ success: false, error: "Acesso reservado ao Super-Admin." });
    }
    const data = await getTrialCampaignConfig();
    return res.json({ success: true, data });
  });
  app.put("/api/admin/trial-campaign", authenticate, async (req: any, res) => {
    const role = String(req.user?.role || "").toLowerCase();
    if (role !== "admin" && role !== "superadmin") {
      return res.status(403).json({ success: false, error: "Acesso reservado ao Super-Admin." });
    }
    try {
      const data = await saveTrialCampaignConfig(req.user.id, req.body ?? {});
      return res.json({ success: true, message: "Campanha de teste grátis atualizada!", data });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erro ao guardar campanha." });
    }
  });
  app.put("/api/admin/plans/:id", authenticate, handleAdminUpdatePlan);
  app.get("/api/admin/organizations", authenticate, adminListOrganizationsHandler);
  app.put("/api/admin/organizations/:id/plan", authenticate, adminUpdateOrganizationPlanHandler);
  app.use("/api/admin", authenticate, adminRoutes);
  app.use("/api/agent", authenticate, agentRoutes);
  app.use("/api/templates", authenticate, templateRoutes);
  app.use("/api/packs", authenticate, packRoutes);
  app.use("/api/media", authenticate, mediaRoutes);
app.use("/api/push", authenticate, pushRoutes);
  app.use("/api/menus", authenticate, menuRoutes);
  app.use("/api/appointments", appointmentRoutes);
  app.use("/api/schedule", authenticate, requireFeature("schedule_posts"), scheduleRoutes);
  app.use("/api/commerce", authenticate, commerceRoutes);
  app.use("/api/pos", authenticate, requireFeature("pos"), posRoutes);
  app.use("/api/stock", authenticate, posRoutes);
  app.use("/api/receipts", authenticate, receiptsRoutes);
  app.use("/api/subscriptions", authenticate, requireFeature("billing_subscriptions"), subscriptionRoutes);
  app.use("/api/seller-team", authenticate, sellerTeamRoutes);
  app.use("/api/team", authenticate, teamRoutes);
  app.use("/api/plans", authenticate, plansRoutes);
  app.use(planUpgradesRoutes);
  app.use("/api/catalog-campaigns", authenticate, catalogCampaignRoutes);
  app.use("/api/v2/commerce", authenticate, v2CommerceRoutes);
  app.use("/api/company", authenticate, companyRoutes);
  app.use("/api/integrations/google-calendar", (req, res, next) => {
    if (req.path === "/callback" || req.path === "/callback/") return next();
    return authenticate(req, res, (err?: unknown) => {
      if (err) return next(err);
      return requireFeature("google_calendar")(req, res, next);
    });
  });
  app.use("/api/integrations", integrationRoutes);
  app.use("/api/analytics", authenticate, analyticsRoutes);
  app.use("/api/reports", authenticate, reportsRoutes);
  app.use("/api/recovery", authenticate, recoveryRoutes);
  app.use("/api/pages", authenticate, pagesRouter);
  app.use("/api/public/pages", publicPagesRouter);
  app.use("/api/webhooks", authenticate, webhookRoutes);

  // Secure uploads access with strict Path Traversal sanitization
  const uploadsDir = path.join(process.cwd(), "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  app.get("/uploads/:filename", (req, res) => {
    const rawFilename = req.params.filename;
    // Strict basename extraction to completely block path traversal attacks
    const safeFilename = path.basename(rawFilename);
    if (voiceUploadOwner(safeFilename)) {
      return res.status(404).json({ success: false, error: "Ficheiro indisponível." });
    }
    const filePath = path.join(uploadsDir, safeFilename);

    if (!filePath.startsWith(uploadsDir)) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: "Arquivo não encontrado." });
    }

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(filePath);
  });

  // Ensure whatsapp_sessions_data directory exists
  const sessionsDir = path.join(process.cwd(), "whatsapp_sessions_data");
  if (!fs.existsSync(sessionsDir)) {
    fs.mkdirSync(sessionsDir, { recursive: true });
  }

  app.all(["/api", "/api/*"], (_req, res) => {
    res.status(404).json({ success: false, error: "Rota da API indisponível." });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    try {
      const vite = await createViteServer({
        server: { 
          middlewareMode: true,
          watch: {
            ignored: [
              '**/whatsapp_sessions_data/**',
              '**/uploads/**',
              '**/scratch/**',
              '**/*.log',
              '**/*.json',
              '**/.gemini/**'
            ]
          }
        },
        appType: "spa",
      });
      app.use(vite.middlewares);
      console.log("Vite middleware integrated.");
    } catch (err) {
      console.error("Failed to initialize Vite server:", err);
    }
  } else {
    const distPath = path.join(process.cwd(), "dist");
    console.log("[Startup] Serving static files from:", distPath);
    
    // Helper to serve index.html with runtime window.__ENV__ dynamically injected (+ OG tags for /loja/*)
    const sendInjectedHtml = async (req: express.Request, res: express.Response) => {
      const indexPath = path.join(distPath, "index.html");
      if (!fs.existsSync(indexPath)) {
        console.error("[Static] index.html not found at:", indexPath);
        return res.status(404).send("Frontend build not found. Please run 'npm run build'.");
      }
      
      try {
        let html = fs.readFileSync(indexPath, "utf-8");
        const envJson = JSON.stringify(runtimeEnv).replace(/</g, "\\u003c");
        const envScript = `<script>window.__ENV__ = ${envJson};</script>`;
        if (html.includes("<head>")) {
          html = html.replace("<head>", `<head>\n    ${envScript}`);
        } else {
          html = `${envScript}\n${html}`;
        }

        const origin = (process.env.APP_URL || `${req.protocol}://${req.get("host") || ""}`).replace(/\/+$/, "");
        const canonicalPath = req.path === "/" ? "/" : req.path.replace(/\/+$/, "");
        const canonicalUrl = `${origin}${canonicalPath}`.replace(/"/g, "&quot;");
        const canonicalTag = `<link rel="canonical" href="${canonicalUrl}" />`;
        html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/gi, "").replace("</head>", `    ${canonicalTag}\n  </head>`);

        if (req.path.startsWith("/loja/")) {
          const ogTags = await buildStoreOgTags(req.path, origin);
          if (ogTags) {
            html = html.replace(/<title>.*?<\/title>/i, "").replace("</head>", `    ${ogTags}\n  </head>`);
          }
        }

        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        res.send(html);
      } catch (err) {
        console.error("[Static] Error reading/injecting index.html:", err);
        res.sendFile(indexPath);
      }
    };

    // Root path handler
    app.get("/", (req, res) => { void sendInjectedHtml(req, res); });

    // Never cache sw.js or manifest.webmanifest so installed desktop/mobile PWAs detect deploys immediately
    app.use(express.static(distPath, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith(`${path.sep}manifest.webmanifest`)) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    }));
    
    // Fallback route for SPA client-side routing
    app.get("*", (req, res) => { void sendInjectedHtml(req, res); });
  }

  // Global Error Handler
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("Global error handler caught:", err);
    res.status(err.status || 500).json({
      success: false,
      error: err.message || "Internal Server Error"
    });
  });

  // Global Process Error Handlers
  process.on("unhandledRejection", (reason, promise) => {
    console.error("CRITICAL: Unhandled Rejection at:", promise, "reason:", reason);
  });

  process.on("uncaughtException", (err: any) => {
    if (err.code === 'EPIPE') return;
    console.error("CRITICAL: Uncaught Exception:", err);
  });

  let scheduler: ReturnType<typeof startScheduler> | undefined;
  let nicheReportScheduler: ReturnType<typeof startNicheReportScheduler> | undefined;
  let planExpiryScheduler: ReturnType<typeof startPlanExpiryScheduler> | undefined;
  let abandonedRecoveryScheduler: ReturnType<typeof startAbandonedRecoveryScheduler> | undefined;
  const server = app.listen(Number(PORT), "0.0.0.0", () => {
    const address = server.address();
    console.log(`[Startup] Server listening on port ${typeof address === "object" ? address?.port : PORT}`);
    if (supabaseAdminConfigured) {
      void checkCore().then(({ crm, sales }) => {
        if (crm === "migration_required" || sales === "migration_required") {
          console.warn("[Startup] Esquema Supabase por atualizar.", { crm, sales });
          console.warn("[Startup] Para uma instalação existente, aplica as migrações indicadas em DEPLOY_VPS.md. Para um projeto Supabase vazio, usa migrations/install_agentx_fresh.sql.");
        } else if (crm !== "ready" || sales !== "ready") {
          console.warn("[Startup] O Supabase está indisponível. Verifica a ligação e as credenciais do servidor.");
        }
      });
    }
    if (schedulerEnabled) {
      scheduler = startScheduler();
      nicheReportScheduler = startNicheReportScheduler();
      planExpiryScheduler = startPlanExpiryScheduler();
      abandonedRecoveryScheduler = startAbandonedRecoveryScheduler();
    }
    if (deliveryEnabled) {
      delivery = startDigitalDeliveryWorker(lifecycle.signal);
      void delivery.completion.catch((error) => console.error("[Digital delivery] Worker stopped:", error));
    }
    
    // Reconnect existing WhatsApp sessions in background
    if (supabaseAdminConfigured && process.env.DISABLE_WHATSAPP_RECONNECT !== "true") {
      whatsappManager.reconnectAllSessions().catch(err => {
        console.error("Failed to start session reconnection process:", err);
      });
    }
  });

  // Graceful shutdown handling for Docker, PM2 and VPS process managers
  let isShuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    lifecycle.abort();
    scheduler?.stop();
    nicheReportScheduler?.stop();
    planExpiryScheduler?.stop();
    abandonedRecoveryScheduler?.stop();
    console.log(`[Shutdown] Received ${signal}. Starting graceful shutdown...`);

    try {
      flushAllAuthStates();
    } catch (e) {
      console.error("[Shutdown] Error while flushing WhatsApp auth states:", e);
    }

    try {
      whatsappManager.closeAllSessions();
    } catch (e) {
      console.error("[Shutdown] Error while closing WhatsApp sessions:", e);
    }

    server.close(() => {
      console.log("[Shutdown] HTTP server closed cleanly.");
      process.exit(0);
    });

    // Timeout safety fallback
    setTimeout(() => {
      console.warn("[Shutdown] Forcefully terminating process after timeout.");
      process.exit(1);
    }, 10000);
  };

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}

startServer().catch((err) => {
  console.error("CRITICAL: Failed to start server:", err);
  process.exit(1);
});
