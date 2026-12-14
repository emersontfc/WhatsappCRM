import { describe, it, expect, vi, beforeEach } from "vitest";

const stateStore = new Map<string, any>();

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  listAgentProducts: vi.fn(),
  executeToolByName: vi.fn(),
  sellerSettings: vi.fn(),
  queueHumanReply: vi.fn(),
  saveSellerQuote: vi.fn(),
  acceptSellerQuote: vi.fn(),
  readAgentPaymentReply: vi.fn(),
  readAgentPaymentMethods: vi.fn(),
}));

vi.mock("../backend/supabaseAdmin.ts", () => ({
  supabaseAdmin: { from: mocks.from, rpc: mocks.rpc },
  supabaseAdminConfigured: true,
}));

vi.mock("../backend/services/commerceService.ts", () => ({
  commerceService: { listAgentProducts: mocks.listAgentProducts },
}));

vi.mock("../backend/tools/index.ts", () => ({
  executeToolByName: mocks.executeToolByName,
}));

vi.mock("../backend/services/sellerWorkspace.ts", () => ({
  sellerSettings: mocks.sellerSettings,
}));

vi.mock("../backend/services/humanHandoff.ts", () => ({
  requestHumanHandoff: mocks.queueHumanReply,
}));

vi.mock("../backend/services/sellerQuotes.ts", () => ({
  saveSellerQuote: mocks.saveSellerQuote,
  acceptSellerQuote: mocks.acceptSellerQuote,
}));

vi.mock("../backend/services/agentPaymentReply.ts", () => ({
  readAgentPaymentReply: mocks.readAgentPaymentReply,
  readAgentPaymentMethods: mocks.readAgentPaymentMethods,
}));

import { handleSalesMessage } from "../backend/services/salesEngine.ts";

function setupDbMocks() {
  mocks.from.mockImplementation((table: string) => {
    if (table === "contacts") {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: () =>
          Promise.resolve({ data: { id: "c-1", name: "Emerson", phone: "258841234567", ai_paused: false } }),
      };
      return chain;
    }
    if (table === "agentx_seller_settings") {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: () => Promise.resolve({ data: { auto_sales_enabled: true } }),
      };
      return chain;
    }
    if (table === "agentx_guided_catalog_states") {
      const filters: Record<string, string> = {};
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: string) => {
          filters[col] = val;
          return chain;
        },
        maybeSingle: () => {
          const row = stateStore.get(`${filters.user_id}:${filters.contact_id}`) ?? null;
          return Promise.resolve({ data: row, error: null });
        },
        upsert: (payload: any) => {
          stateStore.set(`${payload.user_id}:${payload.contact_id}`, { ...payload });
          return Promise.resolve({ error: null });
        },
        delete: () => ({
          eq: (_c1: string, u: string) => ({
            eq: (_c2: string, c: string) => {
              stateStore.delete(`${u}:${c}`);
              return Promise.resolve({ error: null });
            },
          }),
        }),
      };
      return chain;
    }
    if (table === "messages") {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () => Promise.resolve({ data: [] }),
      };
      return chain;
    }
    return {
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }) }),
    };
  });
}

describe("Tarefa 2B: catálogo guiado por números", () => {
  const sendMessage = vi.fn().mockResolvedValue({ key: { id: "out-1" }, savedMessage: { contact_id: "c-1" } });
  const whatsappManager = { sendMessage };

  beforeEach(() => {
    vi.clearAllMocks();
    stateStore.clear();
    setupDbMocks();
    mocks.listAgentProducts.mockResolvedValue([
      { id: "p-shein", name: "Camiseta Shein", price: 100, currency: "MT", stock: 50 },
      { id: "p-polo", name: "Camisa Polo", price: 250, currency: "MT", stock: 20 },
    ]);
    mocks.sellerSettings.mockResolvedValue({
      payment_method: "mpesa",
      payment_destinations: {
        mpesa: { recipient: "841234567", name: "Loja Kazix" },
        emola: { recipient: "861234567", name: "Loja Kazix" },
      },
    });
  });

  it("executes the full numbered guided catalog dialogue and creates order only after confirmation", async () => {
    // 1. Cliente pede catalogo
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "catálogo", "m1", "c-1")).toBe(true);
    expect(sendMessage).toHaveBeenLastCalledWith("u-1", "258841234567@s.whatsapp.net", expect.stringContaining("1. Camiseta Shein"));
    expect(mocks.executeToolByName).not.toHaveBeenCalled();

    // 2. Cliente escolhe "1"
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "1", "m2", "c-1")).toBe(true);
    expect(sendMessage).toHaveBeenLastCalledWith("u-1", "258841234567@s.whatsapp.net", expect.stringContaining("Quantas unidades?"));

    // Resposta invalida em choose_quantity repete a pergunta
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "azul", "m2b", "c-1")).toBe(true);
    expect(sendMessage).toHaveBeenLastCalledWith("u-1", "258841234567@s.whatsapp.net", expect.stringContaining("Quantas unidades?"));

    // 3. Cliente responde "10" -> mostra resumo calculado e opcoes
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "10", "m3", "c-1")).toBe(true);
    const summaryMsg = sendMessage.mock.calls.at(-1)?.[2] as string;
    expect(summaryMsg).toContain("10 × Camiseta Shein = 1.000 MT");
    expect(summaryMsg).toContain("1. Confirmar");
    expect(summaryMsg).toContain("2. Alterar");
    expect(summaryMsg).toContain("0. Cancelar");
    expect(mocks.executeToolByName).not.toHaveBeenCalled();

    // 4. Cliente escolhe "2" (Alterar) -> volta para Quantas unidades? e aceita "uma"
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "2", "m4", "c-1")).toBe(true);
    expect(sendMessage).toHaveBeenLastCalledWith("u-1", "258841234567@s.whatsapp.net", expect.stringContaining("Quantas unidades?"));
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "uma", "m5", "c-1")).toBe(true);
    expect(sendMessage.mock.calls.at(-1)?.[2]).toContain("1 × Camiseta Shein = 100 MT");

    // 5. Cliente escolhe "1" (Confirmar) -> mostra apenas meios configurados (M-Pesa, e-Mola; sem Banco)
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "1", "m6", "c-1")).toBe(true);
    const payPrompt = sendMessage.mock.calls.at(-1)?.[2] as string;
    expect(payPrompt).toContain("Como queres pagar?");
    expect(payPrompt).toContain("1. M-Pesa");
    expect(payPrompt).toContain("2. e-Mola");
    expect(payPrompt).not.toContain("Banco");
    expect(mocks.executeToolByName).not.toHaveBeenCalled();

    // 6. Cliente escolhe "1" (M-Pesa) -> cria pedido via createOrder e limpa estado
    mocks.executeToolByName.mockResolvedValue({
      success: true,
      message: "Pedido AGX-9001 criado!\nTotal: 100 MT\nM-Pesa: 841234567 (Loja Kazix)\nEnvia o comprovativo por aqui.",
    });
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "1", "m7", "c-1")).toBe(true);
    expect(mocks.executeToolByName).toHaveBeenCalledTimes(1);
    expect(mocks.executeToolByName).toHaveBeenCalledWith(
      "createOrder",
      expect.objectContaining({ productName: "p-shein", quantity: 1, paymentMethod: "mpesa" }),
      expect.objectContaining({ messageId: "m7" })
    );
    expect(stateStore.has("u-1:258841234567@s.whatsapp.net".replace("258841234567@s.whatsapp.net", "c-1"))).toBe(false);
  });

  it("allows cancelling with 0 at any step and respects 'falar com a equipa'", async () => {
    await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "catálogo", "m1", "c-1");
    expect(stateStore.has("u-1:c-1")).toBe(true);

    await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "0", "m2", "c-1");
    expect(stateStore.has("u-1:c-1")).toBe(false);
    expect(sendMessage).toHaveBeenLastCalledWith("u-1", "258841234567@s.whatsapp.net", expect.stringContaining("cancel"));

    // Start again and interrupt with 'falar com a equipa'
    await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "catálogo", "m3", "c-1");
    mocks.queueHumanReply.mockResolvedValue("queued");
    await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "falar com a equipa", "m4", "c-1");
    expect(mocks.queueHumanReply).toHaveBeenCalledTimes(1);
    expect(stateStore.has("u-1:c-1")).toBe(false);
  });
});
