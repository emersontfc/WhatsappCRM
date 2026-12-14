import { once } from "node:events";
import type { Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import commerce from "../backend/routes/commerce.ts";
import type { AuthRequest } from "../backend/middleware/auth.ts";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  createOrder: vi.fn(),
  getSession: vi.fn(),
  sendMessage: vi.fn(),
}));

vi.mock("../backend/services/sellerTeam.ts", () => ({ resolveSellerTeamAccess: mocks.resolve }));
vi.mock("../backend/services/commerceService.ts", () => ({
  sellerOperationSummary: vi.fn(),
  commerceService: {
    createOrder: mocks.createOrder,
    approveOrder: vi.fn(),
    rejectOrder: vi.fn(),
    fulfillOrder: vi.fn(),
  },
}));
vi.mock("../backend/supabaseAdmin.ts", () => ({
  supabaseAdminConfigured: true,
  supabaseAdmin: { from: vi.fn(), rpc: vi.fn(), storage: { from: vi.fn() } },
}));
vi.mock("../backend/whatsappManager.ts", () => ({
  whatsappManager: {
    getSession: mocks.getSession,
    sendMessage: mocks.sendMessage,
  },
}));

const ownerId = "bb95c1d5-4148-4d5b-8338-58fcedb03101";
const productId = "bb95c1d5-4148-4d5b-8338-58fcedb03102";

let server: Server;
let root: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req: AuthRequest, _res, next) => {
    const id = req.get("Authorization")?.replace(/^Bearer /, "");
    if (id) req.user = { id };
    next();
  });
  app.use("/api/commerce", commerce);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server failed");
  root = `http://127.0.0.1:${address.port}/api/commerce`;
});

afterAll(async () => {
  server.close();
  await once(server, "close");
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("manual order creation endpoint (POST /api/commerce/orders)", () => {
  it("validates productId, quantity, and customerPhone", async () => {
    const res = await fetch(`${root}/orders`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ownerId}`, "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "invalid", quantity: 1, customerPhone: "123" }),
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.success).toBe(false);
  });

  it("creates a manual order and sends payment instructions on WhatsApp when connected", async () => {
    mocks.createOrder.mockResolvedValue({
      order: {
        id: "bb95c1d5-4148-4d5b-8338-58fcedb03999",
        order_number: "AGX-MANUAL01",
        total_amount: 500,
        currency: "MT",
        payment_method: "mpesa",
        seller_payment: { recipient: "841234567", name: "Loja Teste" },
        status: "awaiting_payment",
      },
    });
    mocks.getSession.mockReturnValue({ status: "connected" });
    mocks.sendMessage.mockResolvedValue({ key: { id: "msg-1" } });

    const res = await fetch(`${root}/orders`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ownerId}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        productId,
        quantity: 2,
        customerPhone: "841234567",
        customerName: "Maria Teste",
        paymentMethod: "mpesa",
        sendWhatsApp: true,
      }),
    });

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.order_number).toBe("AGX-MANUAL01");
    expect(json.whatsappSent).toBe(true);
    expect(mocks.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ownerId,
        productId,
        quantity: 2,
        customerPhone: "258841234567",
        customerName: "Maria Teste",
        paymentMethod: "mpesa",
      })
    );
    expect(mocks.sendMessage).toHaveBeenCalledWith(
      ownerId,
      "258841234567@s.whatsapp.net",
      expect.stringContaining("AGX-MANUAL01")
    );
  });

  it("returns 400 with clear guidance if payment destination is not configured", async () => {
    mocks.createOrder.mockRejectedValue(new Error("Payment destination unavailable"));

    const res = await fetch(`${root}/orders`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ownerId}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        productId,
        quantity: 1,
        customerPhone: "841234567",
        customerName: "Cliente",
      }),
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error).toContain("Vendedor");
  });
});
