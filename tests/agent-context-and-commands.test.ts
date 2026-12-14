import { describe, it, expect, vi, beforeEach } from "vitest";
import { parseOperatorCommand } from "../backend/services/whatsappOperator.ts";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("../backend/supabaseAdmin.ts", () => ({
  supabaseAdmin: { from: mocks.from },
  supabaseAdminConfigured: true,
}));

import { buildAgentBusinessAndCustomerContext } from "../backend/services/agentContextBuilder.ts";
import { processExpiringReservationReminders } from "../backend/services/reservationReminder.ts";
import { catalogOrderFromMessage, isExplicitPurchase } from "../backend/services/agentFallback.ts";

function makeChain(result: any) {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    not: () => chain,
    or: () => chain,
    gt: () => chain,
    lte: () => chain,
    order: () => chain,
    limit: () => Promise.resolve(result),
    maybeSingle: () => Promise.resolve(result),
    then: (resolve: any) => Promise.resolve(result).then(resolve),
  };
  return chain;
}

describe("AgentX full sales vision, context & WhatsApp commands", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("parses natural WhatsApp admin queries (falta aprovar, stock baixo, vendas de hoje)", () => {
    expect(parseOperatorCommand("o que falta aprovar?")).toEqual({ command: "comprovativos", argument: "" });
    expect(parseOperatorCommand("Stock baixo")).toEqual({ command: "stock-baixo", argument: "" });
    expect(parseOperatorCommand("vendas de hoje")).toEqual({ command: "vendas-hoje", argument: "" });
  });

  it("builds full company data, purchase flow rule, and customer card for leads", async () => {
    mocks.from.mockImplementation((table: string) => {
      if (table === "company_profile") {
        return makeChain({
          data: {
            business_name: "Loja Kazix",
            niche: "retail",
            business_hours: "08h-18h",
            address: "Av. Julius Nyerere, Maputo",
            delivery_info: "Entregas no mesmo dia",
            description: "Eletrónicos originais",
          },
        });
      }
      if (table === "seller_settings") {
        return makeChain({
          data: {
            payment_method: "mpesa",
            payment_destinations: { mpesa: { recipient: "841234567", name: "Kazix" } },
          },
        });
      }
      if (table === "orders") {
        return makeChain({
          data: [
            {
              id: "ord-1",
              order_number: "AGX-100",
              status: "awaiting_payment",
              total_amount: 1500,
              currency: "MT",
              reservation_expires_at: "2026-12-15T10:00:00Z",
              created_at: "2026-12-14T20:00:00Z",
            },
            {
              id: "ord-0",
              order_number: "AGX-099",
              status: "fulfilled",
              total_amount: 900,
              currency: "MT",
              created_at: "2026-12-10T10:00:00Z",
            },
          ],
        });
      }
      if (table === "appointments") {
        return makeChain({ data: [] });
      }
      return makeChain({ data: null });
    });

    const ctx = await buildAgentBusinessAndCustomerContext({
      userId: "user-1",
      role: "lead",
      contactId: "contact-1",
      phone: "258841234567",
    });

    expect(ctx).toContain("DADOS DA EMPRESA:");
    expect(ctx).toContain("Loja Kazix");
    expect(ctx).toContain("REGRA DO FLUXO DE COMPRA:");
    expect(ctx).toContain("FICHA ATUAL DO CLIENTE:");
    expect(ctx).toContain("AGX-100");
    expect(ctx).toContain("AGX-099");
    expect(ctx).toContain("Pedido e reserva criados (AGX-100)");
  });

  it("sends a reminder before a reservation expires and avoids duplicates", async () => {
    const now = new Date("2026-12-14T20:00:00Z");
    const expiresSoon = new Date(now.getTime() + 8 * 60 * 1000).toISOString();

    mocks.from.mockImplementation((table: string) => {
      if (table === "orders") {
        return makeChain({
          data: [
            {
              id: "order-exp-1",
              user_id: "user-1",
              order_number: "AGX-EXP01",
              customer_phone: "258849998877",
              total_amount: 750,
              currency: "MT",
              reservation_expires_at: expiresSoon,
            },
          ],
          error: null,
        });
      }
      return makeChain({ data: [], error: null });
    });

    const sendMessage = vi.fn().mockResolvedValue({ key: { id: "rem-1" } });
    const transport = {
      getSessionStatus: () => "connected",
      sendMessage,
    };

    const first = await processExpiringReservationReminders(transport, now);
    const second = await processExpiringReservationReminders(transport, now);

    expect(first).toBe(1);
    expect(second).toBe(0);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      "user-1",
      "258849998877@s.whatsapp.net",
      expect.stringContaining("AGX-EXP01")
    );
  });

  it("recognizes natural quantity + product orders like 'quero 2 camisetas da shein'", () => {
    const catalog = [{ id: "prod-shein", name: "Camiseta Shein", price: 100, stock: 999 }];
    expect(isExplicitPurchase("quero 2 camisetas da shein")).toBe(true);
    expect(catalogOrderFromMessage("quero 2 camisetas da shein", catalog)).toEqual({
      productName: "prod-shein",
      quantity: 2,
    });
  });
});
