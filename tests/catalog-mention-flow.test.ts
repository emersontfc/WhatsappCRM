import { describe, expect, it } from "vitest";
import { readCatalogReply } from "../backend/services/agentFallback.ts";

const sampleCatalog = [
  {
    id: "prod-1",
    name: "iPhone X",
    category: "Telemóveis",
    price: 15000,
    currency: "MT",
    stock: 4,
    description: "64GB em bom estado",
    image_url: "https://agentx.kazix.site/uploads/iphone-x.jpg",
  },
  {
    id: "prod-2",
    name: "Camiseta Shein",
    category: "Roupa",
    price: 100,
    currency: "MT",
    stock: 20,
    description: "Algodão leve",
    image_url: null,
  },
];

describe("catalog mention flow with images and fallback", () => {
  it("returns product details, offer, and imageUrl when customer mentions a single product", () => {
    const reply = readCatalogReply("fala do iPhone X", sampleCatalog, []);
    expect(reply).not.toBeNull();
    expect(reply?.text).toContain("iPhone X");
    expect(reply?.text).toContain("15");
    expect(reply?.offer?.productId).toBe("prod-1");
    expect(reply?.imageUrl).toBe("https://agentx.kazix.site/uploads/iphone-x.jpg");
  });

  it("falls back to the available numbered product list when mentioned product is not found", () => {
    const reply = readCatalogReply("quanto custa o Samsung S25?", sampleCatalog, []);
    expect(reply).not.toBeNull();
    expect(reply?.text).toContain("Não encontrei esse produto no catálogo");
    expect(reply?.text).toContain("iPhone X");
    expect(reply?.text).toContain("Camiseta Shein");
    expect(reply?.listedProductIds).toEqual(["prod-1", "prod-2"]);
  });

  it("matches partial product name on 'quero iphone' and returns imageUrl", () => {
    const reply = readCatalogReply("quero iphone", sampleCatalog, []);
    expect(reply).not.toBeNull();
    expect(reply?.text).toContain("iPhone X");
    expect(reply?.imageUrl).toBe("https://agentx.kazix.site/uploads/iphone-x.jpg");
  });

  it("is honest when user asks for a model number not in catalog ('quero iphone 12')", () => {
    const reply = readCatalogReply("quero iphone 12", sampleCatalog, []);
    expect(reply).not.toBeNull();
    expect(reply?.text).toContain("Não encontrei exatamente esse modelo");
    expect(reply?.text).toContain("iPhone X");
    expect(reply?.listedProductIds).toEqual(["prod-1"]);
  });
});
