import type { Request, Response, NextFunction } from "express";

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyFn?: (req: Request) => string;
}

const allStores: Array<Map<string, { count: number; resetAt: number }>> = [];

// Periodic cleanup so expired entries never leak memory
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const store of allStores) {
    for (const [key, entry] of store) {
      if (now >= entry.resetAt) store.delete(key);
    }
  }
}, 5 * 60_000);
cleanupTimer.unref?.();

/**
 * Lightweight, zero-dependency in-memory rate limiter for public and AI endpoints.
 */
export function createRateLimit(options: RateLimitOptions) {
  const store = new Map<string, { count: number; resetAt: number }>();
  allStores.push(store);

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = options.keyFn
      ? options.keyFn(req)
      : (req.ip || req.socket.remoteAddress || "unknown");

    const current = store.get(key);
    if (!current || now >= current.resetAt) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    current.count += 1;
    if (current.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        success: false,
        error: options.message || "Muitos pedidos em pouco tempo. Aguarda alguns instantes e tenta novamente.",
      });
    }

    return next();
  };
}
