import { supabaseAdmin } from "../../supabaseAdmin.ts";
import { ToolDefinition, ToolContext, ToolResult } from "../types.ts";

export const savePreferenceTool: ToolDefinition = {
  name: "savePreference",
  description:
    "Guarda uma preferência, regra ou facto importante que o dono do painel quer que o AgentX Operador aprenda e lembre sempre em conversas futuras (ex.: nome do entregador, categoria padrão, tom de resposta, horários, regras de desconto).",
  category: "admin",
  allowedRoles: ["admin"],
  riskLevel: "low",
  requiresApproval: false,
  parameters: {
    type: "object",
    properties: {
      note: {
        type: "string",
        description: "Facto, regra ou preferência curta e clara para lembrar sempre.",
      },
    },
    required: ["note"],
  },
  execute: async (args: { note?: string }, ctx: ToolContext): Promise<ToolResult> => {
    const note = typeof args?.note === "string" ? args.note.trim().slice(0, 300) : "";
    if (!note) {
      return { success: false, message: "Indica o que queres que eu aprenda e lembre." };
    }
    try {
      const { error } = await supabaseAdmin.from("logs").insert({
        user_id: ctx.userId,
        level: "info",
        category: "copilot_memory",
        message: note,
        metadata: { source: "copilot", savedAt: new Date().toISOString() },
      });
      if (error) throw error;
      return {
        success: true,
        message: `Aprendi e guardei na minha memória: "${note}". Vou lembrar-me disto nas próximas conversas.`,
        data: { note },
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Não foi possível guardar essa preferência: ${err?.message || "erro na base de dados"}.`,
      };
    }
  },
};
