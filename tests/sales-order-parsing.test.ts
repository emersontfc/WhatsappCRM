import { describe, it, expect } from "vitest";
import {
  catalogOrderFromMessage,
  isExplicitPurchase,
  resolveCatalogOrderIntent,
} from "../backend/services/agentFallback.ts";

const catalog = [
  { id: "p-shein", name: "Camiseta Shein", price: 100, currency: "MT", stock: 999 },
  { id: "p-polo", name: "Camisa Polo", price: 250, currency: "MT", stock: 20 },
  { id: "p-calca", name: "Calça Jeans", price: 800, currency: "MT", stock: 10 },
];

const multiCatalog = [
  { id: "p-shein", name: "Camiseta Shein", price: 100, currency: "MT", stock: 999 },
  { id: "p-nike", name: "Camiseta Nike", price: 300, currency: "MT", stock: 15 },
];

describe("Tarefa 1: entender o pedido do cliente", () => {
  it("parses numeric and written-out quantities (1 to 10) with natural product names", () => {
    expect(isExplicitPurchase("quero 2 camisetas da shein")).toBe(true);
    expect(catalogOrderFromMessage("quero 2 camisetas da shein", catalog)).toEqual({
      productName: "p-shein",
      quantity: 2,
    });

    expect(isExplicitPurchase("quero duas camisetas da shein")).toBe(true);
    expect(catalogOrderFromMessage("quero duas camisetas da shein", catalog)).toEqual({
      productName: "p-shein",
      quantity: 2,
    });

    expect(catalogOrderFromMessage("manda três calcas jeans por m-pesa", catalog)).toEqual({
      productName: "p-calca",
      quantity: 3,
    });

    expect(catalogOrderFromMessage("peço dez unidades de camisa polo", catalog)).toEqual({
      productName: "p-polo",
      quantity: 10,
    });
  });

  it("matches single product with partial/plural name like 'quero duas camisetas' when only one camiseta exists", () => {
    expect(resolveCatalogOrderIntent("quero duas camisetas", catalog)).toEqual({
      status: "matched",
      productId: "p-shein",
      quantity: 2,
      matchKind: "partial",
    });
  });

  it("asks with a numbered list when multiple products match", () => {
    const res = resolveCatalogOrderIntent("quero 2 camisetas", multiCatalog);
    expect(res.status).toBe("ambiguous");
    if (res.status === "ambiguous") {
      expect(res.candidates).toHaveLength(2);
      expect(res.reply).toContain("1.");
      expect(res.reply).toContain("Camiseta Shein");
      expect(res.reply).toContain("2.");
      expect(res.reply).toContain("Camiseta Nike");
    }
  });

  it("reports not found and shows catalog when no product matches", () => {
    const res = resolveCatalogOrderIntent("quero 2 sapatos sociais", catalog);
    expect(res.status).toBe("not_found");
    if (res.status === "not_found") {
      expect(res.reply).toContain("Não encontrei");
      expect(res.reply).toContain("Camiseta Shein");
    }
  });

  it("never creates an order for questions, negations, or time expressions like 'quero 2 minutos'", () => {
    expect(isExplicitPurchase("quanto custam 2 camisetas?")).toBe(false);
    expect(catalogOrderFromMessage("quanto custam 2 camisetas?", catalog)).toBeNull();

    expect(isExplicitPurchase("não quero 2 camisetas da shein")).toBe(false);
    expect(catalogOrderFromMessage("não quero 2 camisetas da shein", catalog)).toBeNull();

    expect(isExplicitPurchase("quero 2 minutos")).toBe(false);
    expect(catalogOrderFromMessage("quero 2 minutos", catalog)).toBeNull();
  });
});
