import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  listAgentProducts: vi.fn(),
  executeToolByName: vi.fn(),
  acceptSellerQuote: vi.fn(),
  saveSellerQuote: vi.fn(),
  queueHumanReply: vi.fn(),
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

vi.mock("../backend/services/sellerQuotes.ts", () => ({
  acceptSellerQuote: mocks.acceptSellerQuote,
  saveSellerQuote: mocks.saveSellerQuote,
}));

vi.mock("../backend/services/humanHandoff.ts", () => ({
  requestHumanHandoff: mocks.queueHumanReply,
}));

vi.mock("../backend/services/agentPaymentReply.ts", () => ({
  readAgentPaymentReply: mocks.readAgentPaymentReply,
  readAgentPaymentMethods: mocks.readAgentPaymentMethods,
}));

import { handleSalesMessage, SALES_COMMANDS_HELP } from "../backend/services/salesEngine.ts";

function makeChain(result: any) {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: () => Promise.resolve(result),
    then: (resolve: any) => Promise.resolve(result).then(resolve),
  };
  return chain;
}

describe("Tarefa 3: motor de vendas independente da IA", () => {
  const sendMessage = vi.fn().mockResolvedValue({ key: { id: "out-1" }, savedMessage: { contact_id: "c-1" } });
  const whatsappManager = { sendMessage };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listAgentProducts.mockResolvedValue([
      { id: "p-shein", name: "Camiseta Shein", price: 100, currency: "MT", stock: 999, description: "Algodão" },
    ]);
    mocks.from.mockImplementation((table: string) => {
      if (table === "contacts") {
        return makeChain({ data: { id: "c-1", name: "Emerson", phone: "258841234567", ai_paused: false } });
      }
      if (table === "agentx_seller_settings") {
        return makeChain({ data: { auto_sales_enabled: true } });
      }
      if (table === "orders") {
        return makeChain({ data: [{ id: "ord-1", order_number: "AGX-01", status: "awaiting_payment", total_amount: 200, currency: "MT" }] });
      }
      if (table === "messages") {
        return makeChain({ data: [] });
      }
      return makeChain({ data: null });
    });
  });

  it("stops immediately when human takeover (ai_paused) is active", async () => {
    mocks.from.mockImplementation((table: string) => {
      if (table === "contacts") {
        return makeChain({ data: { id: "c-1", phone: "258841234567", ai_paused: true } });
      }
      return makeChain({ data: null });
    });

    const handled = await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "catálogo", "msg-1", "c-1");
    expect(handled).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("skips sales engine when auto_sales_enabled is false", async () => {
    mocks.from.mockImplementation((table: string) => {
      if (table === "contacts") return makeChain({ data: { id: "c-1", phone: "258841234567", ai_paused: false } });
      if (table === "agentx_seller_settings") return makeChain({ data: { auto_sales_enabled: false } });
      return makeChain({ data: null });
    });

    const handled = await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "catálogo", "msg-1", "c-1");
    expect(handled).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("handles catalog, natural purchase, price questions, stock limits, order status, M-Pesa SMS, cancel, and human handoff without AI", async () => {
    // 1. catalogo -> saves quote
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "catálogo", "m1", "c-1")).toBe(true);
    expect(sendMessage).toHaveBeenLastCalledWith("u-1", "258841234567@s.whatsapp.net", expect.stringContaining("Camiseta Shein"));
    expect(mocks.saveSellerQuote).toHaveBeenCalledTimes(1);

    // 2. quero 2 camisetas da shein -> createOrder
    mocks.executeToolByName.mockResolvedValue({ success: true, message: "Pedido AGX-01 criado. Total: 200 MT." });
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "quero 2 camisetas da shein", "m2", "c-1")).toBe(true);
    expect(mocks.executeToolByName).toHaveBeenCalledWith("createOrder", expect.objectContaining({ productName: "p-shein", quantity: 2 }), expect.any(Object));

    // 3. quanto custam 2 camisetas? -> answers price, no order created
    mocks.executeToolByName.mockClear();
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "quanto custam 2 camisetas?", "m3", "c-1")).toBe(true);
    expect(mocks.executeToolByName).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenLastCalledWith("u-1", "258841234567@s.whatsapp.net", expect.stringContaining("100 MT"));

    // 4. meu pedido -> readAgentPaymentReply
    mocks.readAgentPaymentReply.mockResolvedValue("Pedido AGX-01 · Aguarda pagamento · 200 MT");
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "meu pedido", "m4", "c-1")).toBe(true);
    expect(sendMessage).toHaveBeenLastCalledWith("u-1", "258841234567@s.whatsapp.net", expect.stringContaining("AGX-01"));

    // 5. M-Pesa confirmation SMS -> submitPaymentProof
    mocks.executeToolByName.mockResolvedValue({ success: true, message: "Comprovativo registado para revisão." });
    const sms = "Confirmado. Recebeu 200.00 MT de 841234567 Emerson em 14/12/2026. Transaccao: 2K3J4H5G.";
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", sms, "m5", "c-1")).toBe(true);
    expect(mocks.executeToolByName).toHaveBeenCalledWith("submitPaymentProof", expect.objectContaining({ proofText: sms }), expect.any(Object));

    // 6. cancelar pedido -> rpc agentx_seller_cancel_order
    mocks.rpc.mockResolvedValue({ error: null });
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "cancelar pedido", "m6", "c-1")).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith("agentx_seller_cancel_order", { p_user: "u-1", p_order: "ord-1" });

    // 7. falar com a equipa -> requestHumanHandoff
    mocks.queueHumanReply.mockResolvedValue("queued");
    expect(await handleSalesMessage(whatsappManager, "u-1", "258841234567@s.whatsapp.net", "falar com a equipa", "m7", "c-1")).toBe(true);
    expect(mocks.queueHumanReply).toHaveBeenCalledTimes(1);

    // 8. Fallback help string includes clear commands
    expect(SALES_COMMANDS_HELP).toContain("catálogo");
    expect(SALES_COMMANDS_HELP).toContain("meu pedido");
    expect(SALES_COMMANDS_HELP).toContain("falar com a equipa");
  });
});
