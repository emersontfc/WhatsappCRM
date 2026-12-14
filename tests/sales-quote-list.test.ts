import { describe, it, expect } from "vitest";
import { discoverCatalog } from "../backend/services/catalogDiscovery.ts";
import {
  parseListedSelection,
  readCatalogReply,
} from "../backend/services/agentFallback.ts";

const singleCatalog = [
  { id: "p-shein", name: "Camiseta Shein", price: 100, currency: "MT", stock: 999, description: "Algodão" },
];

const multiCatalog = [
  { id: "p-shein", name: "Camiseta Shein", price: 100, currency: "MT", stock: 999 },
  { id: "p-nike", name: "Camiseta Nike", price: 300, currency: "MT", stock: 15 },
  { id: "p-polo", name: "Camisa Polo", price: 250, currency: "MT", stock: 20 },
];

describe("Tarefa 2: proposta depois da lista", () => {
  it("returns an offer and order prompt when catalog list shows a single available product", () => {
    const result = discoverCatalog("catalogo", singleCatalog);
    expect(result).not.toBeNull();
    expect(result?.text).toContain("Camiseta Shein");
    expect(result?.text).toContain("Para encomendar, responde «quero 1» (ou a quantidade).");
    expect((result as any)?.offer).toEqual({
      productId: "p-shein",
      unitPrice: 100,
      currency: "MT",
    });

    const fallbackResult = readCatalogReply("catalogo", singleCatalog);
    expect(fallbackResult?.offer).toEqual({
      productId: "p-shein",
      unitPrice: 100,
      currency: "MT",
    });
  });

  it("numbers multiple products and returns listedProductIds so 'quero 2 do número 3' resolves", () => {
    const result = discoverCatalog("catalogo", multiCatalog);
    expect(result).not.toBeNull();
    expect(result?.text).toContain("1. Camiseta Shein");
    expect(result?.text).toContain("2. Camiseta Nike");
    expect(result?.text).toContain("3. Camisa Polo");
    expect((result as any)?.listedProductIds).toEqual(["p-shein", "p-nike", "p-polo"]);

    const selection = parseListedSelection("quero 2 do número 3", (result as any).listedProductIds);
    expect(selection).toEqual({ productId: "p-polo", quantity: 2 });

    const writtenSelection = parseListedSelection("quero duas do numero 2", (result as any).listedProductIds);
    expect(writtenSelection).toEqual({ productId: "p-nike", quantity: 2 });
  });
});
