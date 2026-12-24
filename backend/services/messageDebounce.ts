export interface MessageDebounceOptions {
  /** Espera em ms após a última mensagem da rajada (padrão: 2800). */
  debounceMs?: number;
  /** Teto máximo em ms desde a primeira mensagem da rajada (padrão: 8000). */
  maxWaitMs?: number;
  /** Número máximo de mensagens acumuladas antes de disparar de imediato (padrão: 10). */
  maxMessages?: number;
}

export type FlushCallback = (combinedText: string, messagesCount: number) => void | Promise<void>;

interface PendingBurst {
  messages: string[];
  firstAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  onFlush: FlushCallback;
}

export class MessageDebounce {
  private readonly debounceMs: number;
  private readonly maxWaitMs: number;
  private readonly maxMessages: number;
  private readonly buckets = new Map<string, PendingBurst>();

  constructor(options: MessageDebounceOptions = {}) {
    this.debounceMs = Math.max(0, options.debounceMs ?? 2800);
    this.maxWaitMs = Math.max(this.debounceMs, options.maxWaitMs ?? 8000);
    this.maxMessages = Math.max(1, options.maxMessages ?? 10);
  }

  /**
   * Acumula uma mensagem na rajada identificada por `key` (`${sessionKey}:${remoteJid}`).
   * Reinicia o timer curto respeitando `maxWaitMs` desde a primeira mensagem.
   * Quando dispara, junta os textos com "\n" e invoca `onFlush(combinedText, messagesCount)`.
   */
  public enqueue(key: string, text: string, onFlush: FlushCallback): void {
    const clean = (text ?? "").trim();
    if (!clean) return;

    const now = Date.now();
    let bucket = this.buckets.get(key);

    if (!bucket) {
      bucket = {
        messages: [],
        firstAt: now,
        timer: null,
        onFlush,
      };
      this.buckets.set(key, bucket);
    } else if (bucket.timer) {
      clearTimeout(bucket.timer);
      bucket.timer = null;
    }

    bucket.messages.push(clean);
    bucket.onFlush = onFlush;

    if (bucket.messages.length >= this.maxMessages) {
      this.flush(key);
      return;
    }

    const elapsed = now - bucket.firstAt;
    const remaining = this.maxWaitMs - elapsed;

    if (remaining <= 0) {
      this.flush(key);
      return;
    }

    const delay = Math.min(this.debounceMs, remaining);
    bucket.timer = setTimeout(() => this.flush(key), delay);
    if (typeof bucket.timer.unref === "function") {
      bucket.timer.unref();
    }
  }

  /** Dispara imediatamente a rajada pendente para `key`, se existir. */
  private flush(key: string): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;

    if (bucket.timer) {
      clearTimeout(bucket.timer);
      bucket.timer = null;
    }
    this.buckets.delete(key);

    const combinedText = bucket.messages.join("\n").trim();
    const messagesCount = bucket.messages.length;
    if (!combinedText || messagesCount === 0) return;

    try {
      const result = bucket.onFlush(combinedText, messagesCount);
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch((err) => {
          console.error(`[MessageDebounce] Error in onFlush for "${key}":`, err);
        });
      }
    } catch (err) {
      console.error(`[MessageDebounce] Sync error in onFlush for "${key}":`, err);
    }
  }

  /** Cancela e remove qualquer rajada pendente para `key`. */
  public clear(key: string): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    if (bucket.timer) {
      clearTimeout(bucket.timer);
      bucket.timer = null;
    }
    this.buckets.delete(key);
  }

  /** Cancela e remove todas as rajadas pendentes cujo `key` começa por `prefix` (ex.: `${sessionKey}:`). */
  public clearByPrefix(prefix: string): void {
    for (const key of Array.from(this.buckets.keys())) {
      if (key.startsWith(prefix)) {
        this.clear(key);
      }
    }
  }

  /** Cancela todos os timers e limpa toda a memória de rajadas pendentes. */
  public clearAll(): void {
    for (const key of Array.from(this.buckets.keys())) {
      this.clear(key);
    }
  }

  /** Número de rajadas atualmente em espera (útil para testes e diagnóstico). */
  public get pendingCount(): number {
    return this.buckets.size;
  }
}

export const messageDebounce = new MessageDebounce({
  debounceMs: 2800,
  maxWaitMs: 8000,
  maxMessages: 10,
});
