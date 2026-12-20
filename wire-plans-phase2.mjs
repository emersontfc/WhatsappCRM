import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function replaceOnce(content, target, replacement, label, filePath) {
  if (content.includes(replacement)) {
    console.log(`[SKIP] ${filePath}: ${label} (already applied)`);
    return content;
  }
  const idx = content.indexOf(target);
  if (idx === -1) {
    throw new Error(`[ERROR] ${filePath}: anchor not found for "${label}"`);
  }
  if (content.indexOf(target, idx + 1) !== -1) {
    throw new Error(`[ERROR] ${filePath}: anchor matched multiple times for "${label}"`);
  }
  console.log(`[PATCH] ${filePath}: ${label}`);
  return content.slice(0, idx) + replacement + content.slice(idx + target.length);
}

function patchFile(relPath, transform) {
  const fullPath = path.join(ROOT, relPath);
  const original = fs.readFileSync(fullPath, "utf8");
  const updated = transform(original, relPath);
  if (updated !== original) {
    fs.writeFileSync(fullPath, updated, "utf8");
  }
}

// 1. server.ts
patchFile("server.ts", (src, file) => {
  let out = src;

  out = replaceOnce(
    out,
    `import { authenticate } from "./backend/middleware/auth.ts";`,
    `import { authenticate } from "./backend/middleware/auth.ts";
import { requireFeature } from "./backend/middleware/planGuard.ts";`,
    "import requireFeature",
    file,
  );

  out = replaceOnce(
    out,
    `  app.use("/api/whatsapp/groups/:jid/payment-proofs", authenticate, groupProofRoutes);
  app.use("/api/whatsapp", authenticate, whatsappRoutes);`,
    `  app.use("/api/whatsapp/groups/:jid/payment-proofs", authenticate, requireFeature("groups"), groupProofRoutes);
  app.use("/api/whatsapp/groups", authenticate, requireFeature("groups"));
  app.use("/api/whatsapp", authenticate, whatsappRoutes);`,
    "gate /api/whatsapp/groups routes",
    file,
  );

  out = replaceOnce(
    out,
    `  app.use("/api/schedule", authenticate, scheduleRoutes);`,
    `  app.use("/api/schedule", authenticate, requireFeature("schedule_posts"), scheduleRoutes);`,
    "gate /api/schedule route",
    file,
  );

  out = replaceOnce(
    out,
    `  app.use("/api/subscriptions", authenticate, subscriptionRoutes);`,
    `  app.use("/api/subscriptions", authenticate, requireFeature("billing_subscriptions"), subscriptionRoutes);`,
    "gate /api/subscriptions route",
    file,
  );

  out = replaceOnce(
    out,
    `  app.use("/api/integrations", integrationRoutes);`,
    `  app.use("/api/integrations/google-calendar", (req, res, next) => {
    if (req.path === "/callback" || req.path === "/callback/") return next();
    return authenticate(req, res, (err?: unknown) => {
      if (err) return next(err);
      return requireFeature("google_calendar")(req, res, next);
    });
  });
  app.use("/api/integrations", integrationRoutes);`,
    "gate /api/integrations/google-calendar excluding /callback",
    file,
  );

  return out;
});

// 2. backend/routes/plans.ts
patchFile("backend/routes/plans.ts", (src, file) => {
  let out = src;

  out = replaceOnce(
    out,
    `import {
  OrgError,
  countUsedSeats,
  resolveWorkspaceContext,
} from "../services/organizations.ts";`,
    `import {
  OrgError,
  countUsedSeats,
  resolveWorkspaceContext,
} from "../services/organizations.ts";
import { getMonthlyAiUsage } from "../services/aiUsage.ts";`,
    "import getMonthlyAiUsage",
    file,
  );

  out = replaceOnce(
    out,
    `    const [seatsUsed, catalogItems, whatsappSessions] = await Promise.all([
      countUsedSeats(ctx.organization.id),
      safeCount("products", "user_id", ctx.ownerUserId),
      safeCount("whatsapp_sessions", "user_id", ctx.ownerUserId),
    ]);`,
    `    const [seatsUsed, catalogItems, whatsappSessions, aiRepliesUsed] = await Promise.all([
      countUsedSeats(ctx.organization.id),
      safeCount("products", "user_id", ctx.ownerUserId),
      safeCount("whatsapp_sessions", "user_id", ctx.ownerUserId),
      getMonthlyAiUsage(ctx.organization.id),
    ]);`,
    "fetch real monthly AI usage",
    file,
  );

  out = replaceOnce(
    out,
    `          aiRepliesUsed: 0,`,
    `          aiRepliesUsed,`,
    "return real aiRepliesUsed",
    file,
  );

  return out;
});

// 3. backend/agentManager.ts
patchFile("backend/agentManager.ts", (src, file) => {
  let out = src;

  out = replaceOnce(
    out,
    `import {
  AI_NEXT_MENU_PREFIX,
  alreadyHasNumberedOptions,
  buildDefaultQuickOptions,
  extractAiQuickOptions,
  formatQuickOptionsFooter,
} from "./services/aiQuickOptions.ts";`,
    `import {
  AI_NEXT_MENU_PREFIX,
  alreadyHasNumberedOptions,
  buildDefaultQuickOptions,
  extractAiQuickOptions,
  formatQuickOptionsFooter,
} from "./services/aiQuickOptions.ts";
import { resolveWorkspaceContext } from "./services/organizations.ts";
import { checkAiQuota, incrementAiUsage } from "./services/aiUsage.ts";`,
    "import resolveWorkspaceContext and aiUsage helpers",
    file,
  );

  out = replaceOnce(
    out,
    `    const providerReply = localReply ? null : await requestAgentReply(agent, text, context, role, catalogContext);`,
    `    let orgIdForUsage: string | null = null;
    let quotaExceeded = false;
    let quotaFallbackReply: string | null = null;
    if (!localReply) {
      try {
        const wsCtx = await resolveWorkspaceContext(userId);
        orgIdForUsage = wsCtx.organization.id;
        const quota = await checkAiQuota(wsCtx.organization as typeof wsCtx.organization & Record<string, unknown>);
        if (!quota.allowed) {
          quotaExceeded = true;
          console.log(\`[AI Engine] Monthly AI quota exceeded for org \${orgIdForUsage} (\${quota.used}/\${quota.limit}). Skipping LLM call.\`);
          quotaFallbackReply = role === "admin"
            ? \`Atingiste o limite mensal de respostas IA (\${quota.used}/\${quota.limit}). Faz upgrade do teu plano para continuares a usar a IA livre.\`
            : "O limite mensal de respostas automáticas por IA foi atingido. Escreve \\"quero falar com a equipa\\" para te ajudarmos diretamente.";
        }
      } catch (quotaErr) {
        console.warn("[AI Engine] Could not verify monthly AI quota; continuing:", quotaErr);
      }
    }
    const providerReply = (localReply || quotaExceeded) ? null : await requestAgentReply(agent, text, context, role, catalogContext);`,
    "enforce monthly AI quota before calling LLM",
    file,
  );

  out = replaceOnce(
    out,
    `    if (!localReply && !providerReply && role === "lead" && !explicitPurchase && !catalogueFallback && !agentFallbackReply(text, null) && isCatalogAgent) {`,
    `    if (!localReply && !quotaExceeded && !providerReply && role === "lead" && !explicitPurchase && !catalogueFallback && !agentFallbackReply(text, null) && isCatalogAgent) {`,
    "skip smart menu fallback when quota exceeded",
    file,
  );

  out = replaceOnce(
    out,
    `    const responseText = smartMenuFallbackSent ? null : (localReply ?? providerReply ?? (role === "lead"`,
    `    const responseText = smartMenuFallbackSent ? null : (localReply ?? quotaFallbackReply ?? providerReply ?? (role === "lead"`,
    "use quotaFallbackReply when monthly AI quota exceeded",
    file,
  );

  out = replaceOnce(
    out,
    `        const sent = await whatsappManager.sendMessage(userId, jid, finalReply);`,
    `        const sent = await whatsappManager.sendMessage(userId, jid, finalReply);
        if (providerReply && orgIdForUsage) {
          await incrementAiUsage(orgIdForUsage);
        }`,
    "increment monthly AI usage after successful AI reply",
    file,
  );

  out = replaceOnce(
    out,
    `      if (!localReply && !providerReply) {`,
    `      if (!localReply && !providerReply && !quotaExceeded) {`,
    "avoid false provider error log when quota exceeded",
    file,
  );

  return out;
});

console.log("[DONE] wire-plans-phase2.mjs completed successfully.");
