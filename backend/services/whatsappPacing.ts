export interface WarmupStep { maxDays: number; cap: number; }
export interface PacingKnobs {
  throttleMs: number;
  jitterMaxMs: number;
  minTypingMs: number;
  maxTypingMs: number;
  windowStartHour: number;
  windowEndHour: number;
  replyStartHour: number;
  replyEndHour: number;
  allowSunday: boolean;
  timezone: string;
  dailyMessageLimit: number;
  numberActivatedAt: Date | string | null;
  warmupDailyCaps: WarmupStep[];
}

export const DEFAULT_PACING_KNOBS: PacingKnobs = {
  throttleMs: 1200,
  jitterMaxMs: 800,
  minTypingMs: 1200,
  maxTypingMs: 7500,
  windowStartHour: 7,
  windowEndHour: 22,
  replyStartHour: 0,
  replyEndHour: 24,
  allowSunday: true,
  timezone: 'Africa/Maputo',
  dailyMessageLimit: 300,
  numberActivatedAt: null,
  warmupDailyCaps: [
    { maxDays: 3, cap: 20 },
    { maxDays: 7, cap: 50 },
    { maxDays: 14, cap: 100 },
    { maxDays: 30, cap: 200 },
  ],
};

export type PacingVeto =
  | { allowed: true; delayMs: number }
  | { allowed: false; reason: 'fora_da_janela' | 'domingo_bloqueado' | 'teto_diario' | 'aquecimento'; retryAfterMinutes: number };

function getLocalClock(now: Date, tz: string): { hour: number; weekday: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find(p => p.type === 'hour')?.value ?? 0) % 24;
  const wk = parts.find(p => p.type === 'weekday')?.value ?? 'Mon';
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { hour, weekday: map[wk] ?? 1 };
}

export function warmupCapFor(knobs: PacingKnobs, now: Date): number | null {
  if (!knobs.numberActivatedAt) return null;
  const activated = new Date(knobs.numberActivatedAt).getTime();
  if (Number.isNaN(activated)) return null;
  const ageDays = Math.floor((now.getTime() - activated) / 86_400_000);
  if (ageDays < 0) return 0; // fail-closed se data futura
  for (const step of knobs.warmupDailyCaps) {
    if (ageDays <= step.maxDays) return step.cap;
  }
  return null;
}

export function decidePacing(params: {
  knobs?: Partial<PacingKnobs>;
  now?: Date;
  isReply: boolean;
  sentTodayOutbound: number;
  messageLength?: number;
  rng?: () => number;
}): PacingVeto {
  const k = { ...DEFAULT_PACING_KNOBS, ...params.knobs };
  const now = params.now ?? new Date();
  const rng = params.rng ?? Math.random;
  const { hour, weekday } = getLocalClock(now, k.timezone);

  const start = params.isReply ? k.replyStartHour : k.windowStartHour;
  const end = params.isReply ? k.replyEndHour : k.windowEndHour;
  if (!params.isReply && !k.allowSunday && weekday === 0) {
    return { allowed: false, reason: 'domingo_bloqueado', retryAfterMinutes: 60 };
  }
  if (hour < start || hour >= end) {
    return { allowed: false, reason: 'fora_da_janela', retryAfterMinutes: 30 };
  }

  if (!params.isReply) {
    const warmCap = warmupCapFor(k, now);
    const effectiveCap = warmCap !== null ? Math.min(warmCap, k.dailyMessageLimit) : k.dailyMessageLimit;
    if (params.sentTodayOutbound >= effectiveCap) {
      return {
        allowed: false,
        reason: warmCap !== null && warmCap <= k.dailyMessageLimit ? 'aquecimento' : 'teto_diario',
        retryAfterMinutes: 60,
      };
    }
  }

  const typing = params.messageLength
    ? Math.min(k.maxTypingMs, Math.max(k.minTypingMs, 900 + params.messageLength * 22))
    : 0;
  const delayMs = k.throttleMs + Math.floor(rng() * k.jitterMaxMs) + typing;
  return { allowed: true, delayMs };
}

export function deterministicCampaignJitterMs(
  campaignId: string,
  lastSentMs: number,
  minSec: number,
  maxSec: number
): number {
  const input = `${campaignId}:${lastSentMs}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const span = Math.max(0, maxSec - minSec);
  return (minSec + (h % (span + 1))) * 1000;
}

const SPIN_ALLOWLIST = /https?:\/\/\S*(mpesa|emola|m-pesa|e-mola|pay|pag|checkout|recibo)/i;

function tokenize(text: string): Set<string> {
  return new Set(
    text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/).filter(w => w.length > 2)
  );
}

export function isSpinningDuplicate(
  candidate: string,
  recentOutbound: string[],
  threshold = 0.8,
  maxMatches = 2
): boolean {
  const trimmed = candidate.trim();
  if (trimmed.length <= 15 || SPIN_ALLOWLIST.test(trimmed)) return false;
  const a = tokenize(trimmed);
  if (a.size === 0) return false;
  let matches = 0;
  for (const prev of recentOutbound.slice(0, 20)) {
    const b = tokenize(prev);
    let inter = 0;
    for (const w of a) if (b.has(w)) inter++;
    const union = a.size + b.size - inter;
    if (union > 0 && inter / union >= threshold) {
      matches++;
      if (matches >= maxMatches) return true;
    }
  }
  return false;
}
