import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { detectOptOut } from "../backend/services/optOutDetection.ts";
import { decidePacing, warmupCapFor, DEFAULT_PACING_KNOBS } from "../backend/services/whatsappPacing.ts";
import { MessageDebounce } from "../backend/services/messageDebounce.ts";
import { evaluateHandoffGates } from "../backend/services/handoffGates.ts";
import { chunkText } from "../backend/services/knowledgeRag.ts";
import { shouldTagVip, appendVipTag } from "../backend/services/vipAutoTag.ts";
import { formatRecoveryMessage } from "../backend/services/abandonedRecovery.ts";

describe("optOutDetection", () => {
  it("classifies hard opt-out single words and phrases", () => {
    expect(detectOptOut("PARAR")).toBe("hard");
    expect(detectOptOut("stop!")).toBe("hard");
    expect(detectOptOut("não quero mais mensagens")).toBe("hard");
  });

  it("classifies soft opt-out phrases", () => {
    expect(detectOptOut("não tenho interesse")).toBe("soft");
    expect(detectOptOut("me deixa em paz")).toBe("soft");
  });

  it("ignores normal messages and excluded clinical/order words", () => {
    expect(detectOptOut("quanto custa o iPhone 11?")).toBe("none");
    expect(detectOptOut("quero parar a dor de cabeça")).toBe("none");
    expect(detectOptOut("quero cancelar o pedido")).toBe("none");
  });
});

describe("whatsappPacing", () => {
  // 2026-12-23 is Wednesday, 10:00 UTC -> 12:00 Africa/Maputo
  const weekdayMidday = new Date("2026-12-23T10:00:00Z");
  // 2026-12-27 is Sunday, 10:00 UTC -> 12:00 Africa/Maputo
  const sundayMidday = new Date("2026-12-27T10:00:00Z");
  // 2026-12-23 02:00 UTC -> 04:00 Africa/Maputo
  const earlyMorning = new Date("2026-12-23T02:00:00Z");

  it("exempts direct replies from outbound daily caps and windows", () => {
    const res = decidePacing({
      isReply: true,
      now: earlyMorning,
      sentTodayOutbound: 9999,
      rng: () => 0.5,
    });
    expect(res.allowed).toBe(true);
    if (res.allowed) expect(res.delayMs).toBeGreaterThanOrEqual(0);
  });

  it("blocks outbound messages outside window", () => {
    const res = decidePacing({
      isReply: false,
      now: earlyMorning,
      sentTodayOutbound: 0,
    });
    expect(res).toEqual({ allowed: false, reason: "fora_da_janela", retryAfterMinutes: 30 });
  });

  it("blocks outbound on Sunday when allowSunday is false", () => {
    const res = decidePacing({
      isReply: false,
      now: sundayMidday,
      sentTodayOutbound: 0,
      knobs: { allowSunday: false },
    });
    expect(res).toEqual({ allowed: false, reason: "domingo_bloqueado", retryAfterMinutes: 60 });
  });

  it("applies daily cap and warmup cap", () => {
    const resCap = decidePacing({
      isReply: false,
      now: weekdayMidday,
      sentTodayOutbound: 300,
      knobs: { dailyMessageLimit: 300 },
    });
    expect(resCap.allowed).toBe(false);
    if (resCap.allowed === false) expect(resCap.reason).toBe("teto_diario");

    const activatedYesterday = new Date(weekdayMidday.getTime() - 24 * 60 * 60 * 1000);
    expect(warmupCapFor({ ...DEFAULT_PACING_KNOBS, numberActivatedAt: activatedYesterday }, weekdayMidday)).toBe(20);
  });
});

describe("MessageDebounce", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("coalesces rapid messages into a single flush", () => {
    const debouncer = new MessageDebounce({ debounceMs: 2800, maxWaitMs: 8000, maxMessages: 10 });
    const onFlush = vi.fn();

    debouncer.enqueue("s1:25884", "oi", onFlush);
    vi.advanceTimersByTime(1000);
    debouncer.enqueue("s1:25884", "tudo bem?", onFlush);
    vi.advanceTimersByTime(1000);
    debouncer.enqueue("s1:25884", "tem iPhone?", onFlush);

    expect(onFlush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2800);
    expect(onFlush).toHaveBeenCalledTimes(1);
    expect(onFlush).toHaveBeenCalledWith("oi\ntudo bem?\ntem iPhone?", 3);
  });

  it("cancels pending burst when clear is called", () => {
    const debouncer = new MessageDebounce({ debounceMs: 2800 });
    const onFlush = vi.fn();

    debouncer.enqueue("s1:25884", "oi", onFlush);
    debouncer.clear("s1:25884");
    vi.advanceTimersByTime(5000);
    expect(onFlush).not.toHaveBeenCalled();
  });
});

describe("evaluateHandoffGates", () => {
  it("triggers G4 on legal/complaint terms", () => {
    const res = evaluateHandoffGates({ userText: "vou chamar o meu advogado e fazer queixa na INAE" });
    expect(res.triggered).toBe(true);
    expect(res.gate).toBe("G4");
  });

  it("triggers G1 on explicit human request", () => {
    const res = evaluateHandoffGates({ userText: "quero falar com um humano por favor" });
    expect(res.triggered).toBe(true);
    expect(res.gate).toBe("G1");
  });

  it("triggers G2 on severe negative sentiment", () => {
    const res = evaluateHandoffGates({ userText: "que absurdo, estou revoltado com isso" });
    expect(res.triggered).toBe(true);
    expect(res.gate).toBe("G2");
  });

  it("treats null confidence as not measured (never as 0)", () => {
    const res = evaluateHandoffGates({ userText: "bom dia", aiReply: "Olá! Em que posso ajudar?", confidence: null });
    expect(res.triggered).toBe(false);
  });

  it("triggers G3 on low numeric confidence", () => {
    const res = evaluateHandoffGates({ userText: "quanto custa?", aiReply: "Depende.", confidence: 0.25 });
    expect(res.triggered).toBe(true);
    expect(res.gate).toBe("G3");
  });
});

describe("knowledgeRag chunkText", () => {
  it("normalizes CRLF and deduplicates identical paragraphs", () => {
    const chunks = chunkText("Taxa de entrega: 150 MT.\r\n\r\nTaxa de entrega: 150 MT.");
    expect(chunks.length).toBe(1);
    expect(chunks[0].content).toContain("150 MT");
  });

  it("subdivides text longer than 1500 chars", () => {
    const sentence = "Entregamos em Maputo no mesmo dia para pedidos confirmados até às 14h. ";
    const longText = sentence.repeat(35);
    expect(longText.length).toBeGreaterThan(2000);
    const chunks = chunkText(longText);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.content.length).toBeLessThanOrEqual(1500);
      expect(c.contentHash).toHaveLength(64);
    }
  });
});

describe("vipAutoTag", () => {
  it("tags VIP only when completed orders meet threshold", () => {
    expect(shouldTagVip(2, 3)).toBe(false);
    expect(shouldTagVip(3, 3)).toBe(true);
    expect(shouldTagVip(5, 3)).toBe(true);
  });

  it("appends VIP without duplicating or removing existing tags", () => {
    expect(appendVipTag(["Cliente", "Maputo"])).toEqual({ tags: ["Cliente", "Maputo", "VIP"], added: true });
    expect(appendVipTag(["vip", "Maputo"])).toEqual({ tags: ["vip", "Maputo"], added: false });
  });
});

describe("formatRecoveryMessage", () => {
  it("interpolates customer first name, order number and amount", () => {
    const msg = formatRecoveryMessage("Olá {{nome}}! Pedido {{pedido}} ({{valor}}).", {
      name: "Carlos Silva",
      orderNumber: "AGX-101",
      totalAmount: 1500,
      currency: "MT",
    });
    expect(msg).toContain("Olá Carlos!");
    expect(msg).toContain("AGX-101");
    expect(msg).toContain("MT");
  });
});
