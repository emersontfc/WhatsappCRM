import express from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { encrypt, decrypt } from "../agentManager.ts";
import { AuthRequest } from "../middleware/auth.ts";
import { createRateLimit } from "../middleware/rateLimit.ts";

const copilotChatLimit = createRateLimit({
  windowMs: 5 * 60_000,
  max: 30,
  keyFn: (req) => `copilot-chat:${(req as AuthRequest).user?.id || req.ip || "anon"}`,
  message: "Muitas mensagens para o AgentX Operador em pouco tempo. Aguarda um pouco.",
});
const copilotUploadLimit = createRateLimit({
  windowMs: 10 * 60_000,
  max: 15,
  keyFn: (req) => `copilot-up:${(req as AuthRequest).user?.id || req.ip || "anon"}`,
  message: "Muitos uploads em pouco tempo. Aguarda alguns minutos.",
});

const copilotUploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(copilotUploadsDir)) {
  fs.mkdirSync(copilotUploadsDir, { recursive: true });
}

const copilotImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|png|webp)$/i.test(file.mimetype)) cb(null, true);
    else cb(new Error("Usa uma imagem JPEG, PNG ou WebP até 5 MB."));
  },
}).single("image");

const router = express.Router();

const ALLOWED_PROVIDERS = ["gemini", "openai", "openrouter", "deepseek", "huggingface", "custom"];

router.get("/providers/models", async (req: AuthRequest, res) => {
  console.log("[Agent API] Fetching providers/models...");
  res.json({
    success: true,
    sharedGeminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    data: {
      gemini: [...new Set([
        process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-flash-latest",
        "gemini-3-flash-preview", "gemini-3.1-flash-preview", "gemini-3.1-pro-preview"
      ])],
      openai: ["gpt-4o-mini", "gpt-3.5-turbo", "gpt-4o"],
      openrouter: ["google/gemini-2.0-flash-001", "meta-llama/llama-3.1-8b-instruct", "deepseek/deepseek-chat"],
      deepseek: ["deepseek-chat"],
      huggingface: ["mistralai/Mistral-7B-Instruct-v0.2"],
      custom: []
    }
  });
});

router.get("/", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

  try {
    const query = supabaseAdmin.from("agents").select("*").eq("user_id", userId);
    if (req.query.active === "true") query.eq("is_active", true);
    const { data: agents, error } = await query
      .order("created_at", { ascending: false })
      .limit(1);
      
    if (error) {
      console.error("Error fetching agent:", error);
      // If table doesn't exist, return empty object
      if (error.code === '42P01') {
        return res.json({ success: true, data: {} });
      }
      throw error;
    }
    
    const data = agents && agents.length > 0 ? agents[0] : {};
    
    if (data && data.api_key) {
      // Don't send the full key, just a placeholder
      data.api_key = "********";
    }
    
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("Failed to fetch agent:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/create-or-update", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

  const { 
    provider, 
    api_key, 
    api_url, 
    model, 
    instructions, 
    is_active,
    specialization,
    autonomy_level,
    risk_tolerance,
    enabled_tools,
    financial_limit
  } = req.body;
  
  console.log(`[Agent API] Saving config for user ${userId}, provider: ${provider}`);
  
  try {
    // Check if agent exists
    console.log(`[Agent API] Fetching existing agent...`);
    const { data: agents, error: fetchError } = await supabaseAdmin
      .from("agents")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (fetchError) {
      console.error(`[Agent API] Error fetching existing agent:`, fetchError);
      throw fetchError;
    }

    const existingAgent = agents && agents.length > 0 ? agents[0] : null;

    console.log(`[Agent API] Existing agent found:`, !!existingAgent);

    console.log(`[Agent API] Processing API key...`);
    let encryptedKey = existingAgent?.api_key || null;
    
    if (api_key === "") {
      console.log(`[Agent API] Clearing API key...`);
      encryptedKey = null;
    } else if (api_key && api_key !== "********") {
      console.log(`[Agent API] Encrypting new API key...`);
      encryptedKey = encrypt(api_key);
    } else if (existingAgent && provider !== existingAgent.provider) {
      console.log(`[Agent API] Provider changed from ${existingAgent.provider} to ${provider}. Clearing old API key...`);
      encryptedKey = null;
    } else {
      console.log(`[Agent API] Keeping existing key (or null)...`);
    }

    // Validate provider
    let validatedProvider = provider || 'gemini';
    if (!ALLOWED_PROVIDERS.includes(validatedProvider)) {
      console.warn(`[Agent API] Invalid provider received: "${validatedProvider}". Defaulting to "gemini".`);
      validatedProvider = 'gemini';
    }

    // Workaround for database constraint: if provider is deepseek, we might need to use 'custom' 
    // if the DB hasn't been updated. But for now, let's try to save it as is.
    // If it fails with a constraint error, we can't easily fix it here without changing the DB.
    
    const agentData: any = {
      user_id: userId,
      provider: validatedProvider,
      api_key: encryptedKey,
      api_url: (api_url || (validatedProvider === 'deepseek' ? 'https://api.deepseek.com/v1/chat/completions' : '')).trim(),
      model: model || (validatedProvider === 'gemini' ? 'gemini-3-flash-preview' : ''),
      instructions,
      is_active: is_active !== undefined ? Boolean(is_active) : (existingAgent?.is_active ?? false),
      specialization: specialization || existingAgent?.specialization || 'multifuncional',
      autonomy_level: autonomy_level || existingAgent?.autonomy_level || 'hybrid',
      risk_tolerance: risk_tolerance || existingAgent?.risk_tolerance || 'moderate',
      enabled_tools: enabled_tools || existingAgent?.enabled_tools || ['crm', 'sales', 'payments', 'marketing', 'scheduling'],
      financial_limit: financial_limit !== undefined ? Number(financial_limit) : (existingAgent?.financial_limit || 5000),
      created_at: existingAgent ? existingAgent.created_at : new Date().toISOString(),
    };

    if (existingAgent) {
      agentData.id = existingAgent.id;
    }

    console.log(`[Agent API] Saving agent data to database...`);
    let result;
    try {
      if (existingAgent) {
        console.log(`[Agent API] Updating existing agent ${existingAgent.id}...`);
        result = await supabaseAdmin
          .from("agents")
          .update(agentData)
          .eq("id", existingAgent.id)
          .select()
          .single();
      } else {
        console.log(`[Agent API] Inserting new agent for user ${userId}...`);
        result = await supabaseAdmin
          .from("agents")
          .insert(agentData)
          .select()
          .single();
      }

      // Fallback for check constraint violation
      if (result.error && result.error.message.includes('violates check constraint "agents_provider_check"')) {
        console.warn(`[Agent API] Provider "${validatedProvider}" rejected by DB constraint. Retrying as "custom"...`);
        
        // If we already tried 'custom' and it failed, don't try again to avoid any weirdness
        if (validatedProvider === 'custom') {
          console.error(`[Agent API] Even "custom" provider failed DB constraint.`);
          throw result.error;
        }

        const fallbackData = { 
          ...agentData, 
          provider: 'custom',
          api_url: agentData.api_url || (validatedProvider === 'deepseek' ? 'https://api.deepseek.com/v1/chat/completions' : '')
        };
        
        if (existingAgent) {
          result = await supabaseAdmin
            .from("agents")
            .update(fallbackData)
            .eq("id", existingAgent.id)
            .select()
            .single();
        } else {
          result = await supabaseAdmin
            .from("agents")
            .insert(fallbackData)
            .select()
            .single();
        }
      }
    } catch (dbErr: any) {
      console.error(`[Agent API] Database exception:`, dbErr);
      throw dbErr;
    }
    
    const { data, error } = result;

    if (error) {
      console.error(`[Agent API] Database error during save:`, error.message);
      throw error;
    }
    
    console.log(`[Agent API] Agent saved successfully with ID: ${data?.id}`);
    
    if (data && data.api_key) {
      data.api_key = "********";
    }
    
    res.json({ success: true, data });
  } catch (err: any) {
    console.error("[Agent API] Failed to save agent:", err);
    res.status(500).json({ success: false, error: err.message || "Erro interno ao salvar agente" });
  }
});

const toggleAgentHandler = async (req: AuthRequest, res: express.Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

  const is_active = req.body.is_active === true || req.body.is_active === "true";
  
  try {
    console.log(`[Agent API] Toggling agent is_active to ${is_active} for user ${userId}`);

    // Update ALL agents belonging to this user to ensure complete synchronization
    const { data: updatedAgents, error: updateError } = await supabaseAdmin
      .from("agents")
      .update({ is_active })
      .eq("user_id", userId)
      .select();

    if (updateError) {
      console.error(`[Agent API] Toggle error updating agents for user ${userId}:`, updateError);
      throw updateError;
    }

    let resultAgent = updatedAgents && updatedAgents.length > 0 ? updatedAgents[0] : null;

    // If user has no agent record yet, create default one
    if (!resultAgent) {
      const defaultProvider = "gemini";
      const { data: newAgent, error: insertError } = await supabaseAdmin
        .from("agents")
        .insert({ 
          user_id: userId, 
          is_active, 
          provider: defaultProvider, 
          model: 'gemini-3-flash-preview',
          instructions: "Você é um assistente de vendas do AgentX. Responda de forma educada e profissional."
        })
        .select()
        .single();

      if (insertError) {
        console.error(`[Agent API] Toggle error creating agent for user ${userId}:`, insertError);
        throw insertError;
      }
      resultAgent = newAgent;
    }
    
    if (resultAgent && resultAgent.api_key) {
      resultAgent.api_key = "********";
    }
    
    console.log(`[Agent API] Successfully set agent is_active=${is_active} for user ${userId}`);
    res.json({ success: true, data: resultAgent });
  } catch (err: any) {
    console.error("[Agent API] Failed to toggle agent:", err);
    res.status(500).json({ success: false, error: err.message });
  }
};

router.post("/toggle", toggleAgentHandler);
router.post("/config", toggleAgentHandler);

router.post("/test", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

  const { message } = req.body;
  if (!message) return res.status(400).json({ success: false, error: "Message is required" });

  try {
    // Get agent config
    const { data: agent, error } = await supabaseAdmin
      .from("agents")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) return res.status(503).json({ success: false, error: "Não foi possível consultar a configuração do agente." });
    if (!agent) {
      return res.status(404).json({ success: false, error: "Agente não configurado." });
    }

    // Call agentManager directly for testing (bypassing subscription checks for the test route)
    const { runGemini, runOpenAI, runOpenRouter, runDeepSeek, runHuggingFace, runCustom } = await import("../agentManager.ts");
    const { commerceService } = await import("../services/commerceService.ts");

    let catalogSnippet = "";
    try {
      const products = await commerceService.listAgentProducts(userId);
      if (products.length > 0) {
        const sample = products.slice(0, 20).map((p) => ({
          id: p.id, name: p.name, price: p.price, currency: p.currency, category: p.category, stock: p.stock,
          description: String(p.description ?? "").slice(0, 250)
        }));
        catalogSnippet = `\n\nCATÁLOGO ATUAL DA EMPRESA:\n${JSON.stringify(sample)}`;
      }
    } catch {
      // Optional catalog context during test
    }

    let responseText = "";
    const systemPrompt = `${agent.instructions || "Você é um assistente útil."}${catalogSnippet}`;
    
    switch (agent.provider) {
      case "gemini":
        responseText = await runGemini(agent, message, systemPrompt);
        break;
      case "openai":
        responseText = await runOpenAI(agent, message, systemPrompt);
        break;
      case "openrouter":
        responseText = await runOpenRouter(agent, message, systemPrompt);
        break;
      case "deepseek":
        responseText = await runDeepSeek(agent, message, systemPrompt);
        break;
      case "huggingface":
        responseText = await runHuggingFace(agent, message, systemPrompt);
        break;
      case "custom":
        responseText = await runCustom(agent, message, systemPrompt);
        break;
      default:
        return res.status(400).json({ success: false, error: "Provedor não suportado." });
    }

    res.json({ success: true, data: { response: responseText } });
  } catch (error) {
    console.warn("[Agent Test] Provider unavailable", { kind: (error as { kind?: string })?.kind });
    res.status(503).json({ success: false, error: error instanceof Error ? error.message : "Não foi possível testar a ligação ao provedor." });
  }
});

router.post("/chat/upload", copilotUploadLimit, (req, res, next) => {
  copilotImageUpload(req, res, (err) => {
    if (err) {
      res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
        success: false,
        error: "Imagem inválida. Usa JPEG, PNG ou WebP até 5 MB.",
      });
      return;
    }
    next();
  });
}, async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });
  if (!req.file) return res.status(400).json({ success: false, error: "Seleciona uma imagem." });
  try {
    const ext = req.file.mimetype === "image/png" ? ".png" : req.file.mimetype === "image/webp" ? ".webp" : ".jpg";
    const filename = `copilot-${userId}-${randomUUID()}${ext}`;
    await fs.promises.writeFile(path.join(copilotUploadsDir, filename), req.file.buffer);
    const protocol = req.headers["x-forwarded-proto"] || req.protocol;
    const host = req.headers["x-forwarded-host"] || req.get("host");
    const url = `${protocol}://${host}/uploads/${filename}`;
    return res.json({ success: true, data: { url } });
  } catch (err: any) {
    console.error("[Agent Web Copilot] Upload failed:", err?.message || err);
    return res.status(500).json({ success: false, error: "Não foi possível guardar a imagem." });
  }
});

router.post("/chat", copilotChatLimit, async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

  const { message, context = [], pathname = "/", imageUrl } = req.body;
  if (!message || typeof message !== "string") {
    return res.status(400).json({ success: false, error: "Mensagem obrigatória." });
  }

  try {
    // 1. Fetch configured agent or default
    let { data: agents } = await supabaseAdmin
      .from("agents")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1);

    if (!agents || agents.length === 0) {
      const { data: anyAgents } = await supabaseAdmin
        .from("agents")
        .select("*")
        .eq("user_id", userId)
        .not("api_key", "is", null)
        .order("created_at", { ascending: false })
        .limit(1);
      if (anyAgents && anyAgents.length > 0) {
        agents = anyAgents;
      }
    }

    const screenMap: Record<string, string> = {
      "/": "Início / Dashboard (métricas gerais, vendas e atalhos)",
      "/dashboard": "Início / Dashboard (métricas gerais, vendas e atalhos)",
      "/orders": "Catálogo, Produtos e Pedidos (criar produtos físicos/digitais, leitor de código de barras no SKU, rever comprovativos, recibos PDF e atualizar estados de entrega: A preparar, Pronto para levantamento, Em transporte/delivery, Entregue)",
      "/pos": "PDV / Caixa (vendas rápidas presenciais, leitor de código de barras USB/Bluetooth e câmara do telemóvel, recibo térmico 58mm/80mm e envio de recibo PDF no WhatsApp)",
      "/pages": "AgentX Pages (loja/página pública com pré-visualização, QR Code, horários, redes sociais, mini-checkout e botão Publicar)",
      "/groups": "Grupos do WhatsApp (gestão de grupos, mencionar todos, enquetes, anúncios e mensagens)",
      "/messages": "Mensagens e Conversas (chat 1-a-1, aba Grupos, pausa/retoma de IA)",
      "/leads": "Leads / Funil de Vendas (etapas do pipeline e qualificação)",
      "/contacts": "Contactos",
      "/automations": "Automações e Status (palavras-chave, lembretes, publicações e status agendados)",
      "/appointments": "Marcações / Agenda",
      "/settings": "Definições (conexão WhatsApp QR, perfil da empresa, logo para recibos PDF, subscrição)",
      "/plans": "Planos e Limites (Gratuito, Essencial, Crescimento, Coletivo, Empresarial e add-ons)",
      "/agent": "Agente IA (configuração do bot de atendimento, chave API e instruções)",
    };
    const currentPath = typeof pathname === "string" ? pathname.split("?")[0] : "/";
    const screenDesc = screenMap[currentPath] || `Página ${currentPath}`;
    const defaultModel = process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.5-flash-lite";

    // Load user's saved preferences/memories so the copilot learns and remembers across sessions
    let memoryBlock = "";
    try {
      const { data: memories } = await supabaseAdmin
        .from("logs")
        .select("message")
        .eq("user_id", userId)
        .eq("category", "copilot_memory")
        .order("created_at", { ascending: false })
        .limit(20);
      if (memories && memories.length > 0) {
        const lines = memories.map((m) => `- ${m.message}`).join("\n");
        memoryBlock = `\n\n[MEMÓRIA APRENDIDA DESTE UTILIZADOR]\n${lines}`;
      }
    } catch {
      // Non-fatal
    }

    const safeImageUrl =
      typeof imageUrl === "string" && (/^https?:\/\//i.test(imageUrl.trim()) || imageUrl.trim().startsWith("/uploads/"))
        ? imageUrl.trim()
        : null;
    const imageBlock = safeImageUrl
      ? `\n\n[IMAGEM ANEXADA]\nO utilizador enviou esta foto nesta mensagem: ${safeImageUrl}\nSe ele pedir para cadastrar um produto, passa exatamente image_url: "${safeImageUrl}" na ferramenta createProduct.`
      : "";

    const operatorSystemNote =
      `\n\n[CONTEXTO DO PAINEL]\nO dono do negócio está agora em: ${screenDesc}.\n` +
      `REGRAS DO OPERADOR AGENTX:\n` +
      `- Responde sempre em Português de Moçambique (natural, direto, sem "estafeta" — usa "entregador" ou "delivery").\n` +
      `- Se o utilizador pedir para EXECUTAR uma ação (ex.: "cadastra um produto...", "cria um lead...", "marca o pedido AGX-... como em transporte", "cria uma automação...", "agenda uma mensagem/status", "consulta métricas/pedidos/conversas"), EXECUTA a ferramenta correspondente imediatamente em vez de apenas explicar como fazer.\n` +
      `- Quando o utilizador ensinar uma regra, preferência ou hábito (ex.: "lembra que...", "o meu entregador é...", "usa sempre categoria..."), usa a ferramenta savePreference para aprender e lembrar para sempre.\n` +
      `- Se faltar um dado obrigatório (ex.: preço para criar produto), pergunta de forma curta e objetiva.\n` +
      `- Se pedir ajuda sobre o painel onde está, explica passo a passo com base no AgentX 2.0.` +
      memoryBlock +
      imageBlock;

    const baseAgent = (agents && agents.length > 0) ? agents[0] : {
      provider: process.env.GEMINI_API_KEY ? "gemini" : "custom",
      model: defaultModel,
      instructions: "És o AgentX Operador, assistente executivo e operador autônomo da plataforma AgentX 2.0.",
      is_active: true
    };

    const agent = {
      ...baseAgent,
      // Automatically migrate stale gemini-2.5-flash (404) to active default model
      model: !baseAgent.model || /gemini-2\.5-flash/i.test(String(baseAgent.model))
        ? defaultModel
        : baseAgent.model,
      instructions: `${baseAgent.instructions || ""}${operatorSystemNote}`,
    };

    console.log(`[Agent Web Copilot] User ${userId} invoking agent (provider: ${agent.provider}, model: ${agent.model || 'default'})`);

    // 2. Call runAI in admin mode
    const { runAI, robustParseAgentJSON, formatToolOutputForWhatsApp } = await import("../agentManager.ts");
    const { executeToolByName } = await import("../tools/index.ts");
    const { whatsappManager } = await import("../whatsappManager.ts");

    const responseText = await runAI(agent, message, context, "admin");

    // 3. Parse and execute tools if selected
    let reply = responseText;
    let toolResult: any = null;
    let toolName: string | null = null;
    let toolArgs: any = null;

    const parsed = robustParseAgentJSON(responseText);

    if (parsed && typeof parsed === "object") {
      reply = parsed.reply || "";

      if (parsed.tool) {
        toolName = parsed.tool;
        toolArgs = parsed.args || {};
        console.log(`[Agent Web Copilot] Executing tool "${parsed.tool}" for admin ${userId}`);
        const myInfo = whatsappManager.getMe(userId);
        const myPhone = myInfo?.id ? myInfo.id.split(":")[0].replace(/\D/g, "") : "";

        toolResult = await executeToolByName(parsed.tool, toolArgs, {
          userId,
          phone: myPhone,
          jid: myInfo?.id || `${userId}@crm`,
          role: "admin",
          whatsappManager,
          userPhone: myPhone
        });

        if (toolResult) {
          const formatted = formatToolOutputForWhatsApp(parsed.tool, toolResult);
          if (!reply || reply.trim().length === 0) {
            reply = formatted;
          } else {
            reply = `${reply}\n\n${formatted}`;
          }
        }
      }
    }

    res.json({
      success: true,
      data: {
        reply,
        tool: toolName,
        args: toolArgs,
        toolResult
      }
    });
  } catch (err: any) {
    console.error("[Agent Web Chat Error]:", err);
    res.status(500).json({ success: false, error: err.message || "Erro ao processar a mensagem com o AgentX." });
  }
});

export default router;
