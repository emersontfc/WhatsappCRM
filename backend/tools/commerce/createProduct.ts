import { supabaseAdmin } from "../../supabaseAdmin.ts";
import { ToolDefinition, ToolContext, ToolResult } from "../types.ts";

export const createProductTool: ToolDefinition = {
  name: "createProduct",
  description:
    "Cadastra um novo produto físico ou digital diretamente no catálogo da loja do utilizador. Usa quando o dono pedir para criar, adicionar ou cadastrar um produto/item/curso/serviço.",
  category: "commerce",
  allowedRoles: ["admin"],
  riskLevel: "medium",
  requiresApproval: false,
  parameters: {
    type: "object",
    properties: {
      name: { type: "string", description: "Nome do produto (obrigatório)" },
      price: { type: "number", description: "Preço de venda em MT (ou moeda indicada)" },
      stock: { type: "number", description: "Quantidade em stock (default 100 se não indicado)" },
      category: { type: "string", description: "Categoria (ex.: 'Bebidas', 'Telemóveis', 'Pacotes')" },
      description: { type: "string", description: "Descrição curta para o agente usar ao apresentar o produto" },
      sku: { type: "string", description: "SKU ou código de barras (ex.: EAN-13)" },
      unit_cost: { type: "number", description: "Custo unitário opcional para cálculo de margem" },
      type: { type: "string", enum: ["physical", "digital"], description: "Tipo do produto: 'physical' ou 'digital'" },
      digital_content: { type: "string", description: "Link, código ou conteúdo de entrega se for produto digital" },
      image_url: { type: "string", description: "URL da foto do produto (se o utilizador anexou uma imagem no chat)" },
      currency: { type: "string", description: "Moeda (default 'MT')" },
    },
    required: ["name", "price"],
  },
  execute: async (args: any, ctx: ToolContext): Promise<ToolResult> => {
    const name = typeof args?.name === "string" ? args.name.trim() : "";
    const price = Number(args?.price);
    if (!name) return { success: false, message: "Indica o nome do produto para cadastrar." };
    if (!Number.isFinite(price) || price < 0) {
      return { success: false, message: "Indica um preço válido (ex.: 150)." };
    }

    const stock = Number.isFinite(Number(args?.stock)) && Number(args.stock) >= 0
      ? Math.floor(Number(args.stock))
      : 100;
    const type = args?.type === "digital" ? "digital" : "physical";
    const category = typeof args?.category === "string" && args.category.trim() ? args.category.trim() : "Geral";
    const currency = typeof args?.currency === "string" && args.currency.trim() ? args.currency.trim().toUpperCase() : "MT";
    const sku = typeof args?.sku === "string" && args.sku.trim() ? args.sku.trim().slice(0, 80) : null;
    const unitCost = Number.isFinite(Number(args?.unit_cost)) && Number(args.unit_cost) >= 0
      ? Number(args.unit_cost)
      : null;

    const payload: Record<string, any> = {
      user_id: ctx.userId,
      name,
      description: typeof args?.description === "string" ? args.description.trim() : "",
      price,
      currency,
      category,
      stock,
      min_stock: 0,
      unit_cost: unitCost,
      sku,
      track_stock: type === "physical",
      type,
      digital_content: typeof args?.digital_content === "string" ? args.digital_content.trim() : "",
      ...(typeof args?.image_url === "string" && args.image_url.trim()
        ? { image_url: args.image_url.trim().slice(0, 500) }
        : {}),
      is_active: true,
    };

    try {
      const { data, error } = await supabaseAdmin
        .from("products")
        .insert(payload)
        .select("id, name, price, currency, stock, category, sku, type")
        .single();

      if (error || !data) throw error || new Error("Insert sem retorno");

      return {
        success: true,
        message: `Produto *${data.name}* cadastrado com sucesso por *${data.price} ${data.currency}* (stock: ${data.stock}${data.sku ? `, código: ${data.sku}` : ""}).`,
        data,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Não foi possível cadastrar o produto: ${err?.message || "erro na base de dados"}.`,
      };
    }
  },
};
