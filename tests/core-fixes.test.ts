import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("../backend/supabaseAdmin.ts", () => ({
  supabaseAdmin: { from: mocks.from, rpc: mocks.rpc },
  supabaseAdminConfigured: true,
}));

import { handleIncomingMessage, matchesKeyword } from "../backend/automationManager.ts";
import { extractIncomingMessageText } from "../backend/whatsappManager.ts";

function makeChain(result: any) {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    single: () => Promise.resolve(result),
    maybeSingle: () => Promise.resolve(result),
    upsert: () => Promise.resolve({ error: null }),
    delete: () => chain,
    then: (resolve: any) => Promise.resolve(result).then(resolve),
  };
  return chain;
}

describe("Tarefa 4: erros confirmados no núcleo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("matches whole words only so 'oi' does not trigger on 'depois'", () => {
    expect(matchesKeyword("depois falamos", "oi")).toBe(false);
    expect(matchesKeyword("oi, tudo bem?", "oi")).toBe(true);
    expect(matchesKeyword("Quero saber o PREÇO!", "preco")).toBe(true);
  });

  it("stops automations and quick replies when contacts.ai_paused is true", async () => {
    const sendMessage = vi.fn();
    const whatsappManager = { sendMessage, sendPresenceUpdate: vi.fn(), log: vi.fn() };

    mocks.from.mockImplementation((table: string) => {
      if (table === "contacts") {
        return makeChain({ data: { id: "c-1", ai_paused: true, name: "Cliente", phone: "258841234567" } });
      }
      if (table === "automations") {
        return makeChain({
          data: [{ id: "a-1", active: true, trigger: "keyword", keyword: "oi", response: "Olá!", delay: 0 }],
        });
      }
      return makeChain({ data: [] });
    });

    const handled = await handleIncomingMessage(
      whatsappManager,
      "11111111-1111-4111-8111-111111111111",
      "258841234567@s.whatsapp.net",
      "oi",
      false,
      "c-1"
    );

    expect(handled).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("extracts text from ephemeralMessage and documentMessage captions", () => {
    const ephemeral = {
      ephemeralMessage: {
        message: {
          extendedTextMessage: { text: "quero 2 camisetas" },
        },
      },
    };
    expect(extractIncomingMessageText(ephemeral)).toBe("quero 2 camisetas");

    const docWithCaption = {
      documentMessage: { caption: "Segue comprovativo AGX-10", fileName: "recibo.pdf" },
    };
    expect(extractIncomingMessageText(docWithCaption)).toBe("Segue comprovativo AGX-10");
  });
});
