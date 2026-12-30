import { supabaseAdmin } from "../../supabaseAdmin.ts";
import { ToolDefinition, ToolContext, ToolResult } from "../types.ts";
import { commerceService, isManualDeliveryStage } from "../../services/commerceService.ts";

export const updateOrderDeliveryTool: ToolDefinition = {
  name: "updateOrderDelivery",
  description:
    "Atualiza o estado de entrega de um pedido pago ('preparing', 'ready_for_pickup', 'in_transit' ou 'delivered') e envia automaticamente uma notificação no WhatsApp ao cliente. Use 'entregador'/'delivery' nas notas.",
  category: "commerce",
  allowedRoles: ["admin"],
  riskLevel: "medium",
  requiresApproval: false,
  parameters: {
    type: "object",
    properties: {
      orderNumber: { type: "string", description: "Número do pedido (ex.: 'AGX-1A2B3C')" },
      stage: {
        type: "string",
        enum: ["preparing", "ready_for_pickup", "in_transit", "delivered"],
        description: "Novo estado de entrega",
      },
      note: { type: "string", description: "Nota opcional para o cliente (ex.: 'Entregador Carlos, chega em 20 min')" },
    },
    required: ["orderNumber", "stage"],
  },
  execute: async (args: any, ctx: ToolContext): Promise<ToolResult> => {
    const orderNumber = typeof args?.orderNumber === "string" ? args.orderNumber.trim().toUpperCase() : "";
    const stage = args?.stage;
    if (!orderNumber) return { success: false, message: "Indica o número do pedido (ex.: AGX-...)." };
    if (!isManualDeliveryStage(stage)) {
      return {
        success: false,
        message: "Estado inválido. Usa: preparing, ready_for_pickup, in_transit ou delivered.",
      };
    }

    try {
      const { data: order, error } = await supabaseAdmin
        .from("orders")
        .select("id, order_number, status")
        .eq("user_id", ctx.userId)
        .ilike("order_number", orderNumber)
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      if (!order) {
        return { success: false, message: `Não encontrei o pedido "${orderNumber}".` };
      }

      const result = await commerceService.updateDeliveryStatus(
        order.id,
        ctx.userId,
        stage,
        typeof args?.note === "string" ? args.note : null,
      );

      if (!result.success) {
        return { success: false, message: result.error || "Não foi possível atualizar a entrega." };
      }
      return { success: true, message: result.message, data: result };
    } catch (err: any) {
      return {
        success: false,
        message: `Erro ao atualizar entrega: ${err?.message || "tenta novamente"}.`,
      };
    }
  },
};
