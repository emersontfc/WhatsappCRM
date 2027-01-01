import React, { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { 
  Bot, 
  X, 
  Send, 
  Sparkles, 
  Trash2, 
  Maximize2, 
  Minimize2, 
  Zap, 
  TrendingUp, 
  MessageSquare, 
  CheckCircle2, 
  AlertCircle,
  Clock,
  UserCheck,
  ImagePlus
} from "lucide-react";
import { Button } from "./ui/Button";
import { cn } from "../lib/utils";
import { apiFetch } from "../lib/api";
import { toast } from "sonner";

interface CopilotMessage {
  id: string;
  sender: "user" | "agent";
  text: string;
  imageUrl?: string | null;
  timestamp: string;
  tool?: string | null;
  args?: any;
  toolResult?: any;
}

const DEFAULT_QUICK_PROMPTS = [
  { label: "Conversas pendentes", query: "Quantas conversas estão pendentes de resposta?" },
  { label: "Métricas do funil", query: "Qual é o resumo das oportunidades no funil de vendas?" },
  { label: "Cadastrar produto", query: "Quero cadastrar um novo produto no catálogo." },
  { label: "Criar automação", query: "Cria uma automação: quando o cliente mandar 'preço', responde com o catálogo." },
];

const ROUTE_QUICK_PROMPTS: Record<string, { label: string; query: string }[]> = {
  "/orders": [
    { label: "Cadastrar produto", query: "Cadastra um novo produto físico: pergunta-me só nome, preço e stock se faltar." },
    { label: "Atualizar entrega", query: "Quero atualizar o estado de entrega de um pedido e avisar o cliente no WhatsApp." },
    { label: "Listar catálogo", query: "Lista os produtos disponíveis no meu catálogo atual." },
    { label: "Métricas financeiras", query: "Mostra o resumo financeiro e de vendas." },
  ],
  "/pos": [
    { label: "Leitor de barras", query: "Como uso o leitor de código de barras (câmara do telemóvel ou pistola USB) aqui no PDV?" },
    { label: "Cadastrar produto", query: "Cadastra um novo produto para vender aqui no PDV." },
    { label: "Recibo térmico", query: "Como imprimir recibo na maquininha térmica e enviar PDF no WhatsApp?" },
    { label: "Vendas de hoje", query: "Mostra o resumo financeiro das minhas vendas." },
  ],
  "/pages": [
    { label: "Publicar loja", query: "Como publico a minha página AgentX Pages e gero o QR Code?" },
    { label: "Cadastrar produto", query: "Cadastra um novo produto para aparecer na minha loja pública." },
    { label: "Ver catálogo", query: "Mostra os produtos que estão ativos no catálogo." },
  ],
  "/groups": [
    { label: "Mencionar todos", query: "Como menciono todos os membros de um grupo no WhatsApp?" },
    { label: "Enquetes & ranking", query: "Que ferramentas existem no painel de Grupos?" },
    { label: "Agendar status", query: "Ajuda-me a agendar um status no WhatsApp." },
  ],
  "/leads": [
    { label: "Resumo do funil", query: "Qual é o resumo das oportunidades no funil de vendas?" },
    { label: "Criar lead", query: "Quero registar um novo lead no funil." },
    { label: "Conversas pendentes", query: "Quantas conversas estão pendentes de resposta?" },
  ],
};

const greeting = "Olá! Sou o **AgentX Operador**. Posso **agir diretamente no teu painel** (cadastrar produtos com foto, atualizar entregas, criar leads, automações, agendar mensagens/status), **aprender e lembrar** as tuas preferências e ajudar passo a passo. O que fazemos?";

export function AgentexCopilot() {
  const { pathname } = useLocation();
  const basePath = pathname.split("?")[0];
  const QUICK_PROMPTS = ROUTE_QUICK_PROMPTS[basePath] || DEFAULT_QUICK_PROMPTS;
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState<boolean>(() => {
    try {
      return localStorage.getItem("agentx_copilot_minimized") === "1";
    } catch {
      return true;
    }
  });
  const toggleMinimized = (next: boolean) => {
    setIsMinimized(next);
    try {
      localStorage.setItem("agentx_copilot_minimized", next ? "1" : "0");
    } catch { /* ignore */ }
  };
  const [messages, setMessages] = useState<CopilotMessage[]>(() => {
    try {
      const saved = localStorage.getItem("agentex_copilot_history");
      if (saved) {
        const history = JSON.parse(saved) as CopilotMessage[];
        if (Array.isArray(history) && history.length) {
          return history.map((message) => message.id === "welcome" && message.text.includes("Agentex Operador")
            ? { ...message, text: greeting } : message);
        }
      }
    } catch (e) {}
    return [
      {
        id: "welcome",
        sender: "agent",
        text: greeting,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ];
  });
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pendingImageFile) {
      setPendingImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingImageFile);
    setPendingImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingImageFile]);

  // Sync with localStorage so history persists across reloads
  useEffect(() => {
    try {
      localStorage.setItem("agentex_copilot_history", JSON.stringify(messages.slice(-60)));
    } catch (e) {}
  }, [messages]);

  // Scroll to bottom on new message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  const handleSendMessage = async (textToSend?: string) => {
    const rawQuery = (textToSend ?? input).trim();
    const attachedFile = textToSend ? null : pendingImageFile;
    if ((!rawQuery && !attachedFile) || loading || uploadingImage) return;
    const query = rawQuery || "Anexei esta foto. O que queres fazer com ela (ex.: cadastrar um produto com esta foto)?";

    setLoading(true);
    let uploadedImageUrl: string | null = null;
    if (attachedFile) {
      setUploadingImage(true);
      try {
        const fd = new FormData();
        fd.append("image", attachedFile);
        const upRes = await apiFetch("/api/agent/chat/upload", {
          method: "POST",
          body: fd,
        });
        if (!upRes?.success || !upRes?.data?.url) {
          throw new Error(upRes?.error || "Não foi possível enviar a foto.");
        }
        uploadedImageUrl = String(upRes.data.url);
      } catch (upErr: any) {
        toast.error(upErr?.message || "Falha ao enviar a foto.");
        setUploadingImage(false);
        setLoading(false);
        return;
      } finally {
        setUploadingImage(false);
      }
    }

    const userMsgId = `user-${Date.now()}`;
    const userMsg: CopilotMessage = {
      id: userMsgId,
      sender: "user",
      text: query,
      imageUrl: uploadedImageUrl,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) {
      setInput("");
      setPendingImageFile(null);
      if (inputRef.current) inputRef.current.style.height = "auto";
    }

    try {
      // Build context for LLM (last 6 messages)
      const context = messages.slice(-6).map(m =>
        `${m.sender === "user" ? "Usuário" : "AgentX"}: ${m.text}${m.imageUrl ? ` [foto: ${m.imageUrl}]` : ""}`
      );

      const response = await apiFetch("/api/agent/chat", {
        method: "POST",
        body: JSON.stringify({
          message: query,
          context,
          pathname: basePath,
          ...(uploadedImageUrl ? { imageUrl: uploadedImageUrl } : {}),
        })
      });

      if (!response.success) {
        throw new Error(response.error || "Erro ao consultar o AgentX");
      }

      const agentData = response.data;
      if (agentData.tool && agentData.toolResult?.success) {
        window.dispatchEvent(new CustomEvent("agentx_data_updated", { detail: { tool: agentData.tool } }));
      }
      const agentMsgId = `agent-${Date.now()}`;
      const agentMsg: CopilotMessage = {
        id: agentMsgId,
        sender: "agent",
        text: agentData.reply || "Ação executada com sucesso!",
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        tool: agentData.tool,
        args: agentData.args,
        toolResult: agentData.toolResult
      };

      setMessages(prev => [...prev, agentMsg]);
    } catch (err: any) {
      console.error("[Copilot Web Error]:", err);
      const isMissingKey = err.message?.includes("API Key missing") || err.message?.includes("GEMINI_API_KEY");
      if (isMissingKey) {
        toast.error("Chave de API de IA não configurada.");
      } else {
        toast.error("Falha ao comunicar com o AgentX.");
      }
      const errorMsg: CopilotMessage = {
        id: `err-${Date.now()}`,
        sender: "agent",
        text: isMissingKey
          ? "⚠️ **Chave de API não configurada:**\n\nPara que eu possa analisar o sistema e executar comandos, configure a sua chave de API do Gemini (ou OpenAI/DeepSeek) no menu **Agente IA** (`/agent`) ou adicione `GEMINI_API_KEY=sua_chave` no arquivo `.env`."
          : "Desculpe, ocorreu uma instabilidade momentânea ao executar essa instrução. Verifique a conexão ou tente novamente.",
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const clearHistory = () => {
    const initial: CopilotMessage[] = [
      {
        id: "welcome",
        sender: "agent",
        text: "Histórico limpo. A minha memória de preferências aprendidas continua guardada. Como posso ajudar hoje?",
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ];
    setMessages(initial);
    localStorage.removeItem("agentex_copilot_history");
    toast.info("Histórico do Copiloto limpo.");
  };

  return (
    <>
      {/* Floating Trigger Button (Bottom-Right — minimizable to compact 48x48 icon) */}
      <div
        className={cn(
          "fixed right-4 sm:right-5 z-40 flex items-center gap-1.5",
          pathname.replace(/\/$/, "") === "/messages" ? "bottom-20" : "bottom-4 sm:bottom-5",
          isOpen && "hidden"
        )}
      >
        {!isMinimized && (
          <button
            type="button"
            onClick={() => toggleMinimized(true)}
            aria-label="Minimizar Copiloto"
            title="Minimizar para só ícone"
            className="hidden sm:flex h-7 w-7 items-center justify-center rounded-full bg-white/95 border border-slate-200 text-slate-500 hover:text-slate-900 shadow-md transition-colors cursor-pointer"
          >
            <X size={13} />
          </button>
        )}
        <button
          onClick={() => setIsOpen(true)}
          aria-label="Abrir Copiloto AgentX"
          className={cn(
            "flex items-center justify-center h-12 w-12 rounded-full",
            !isMinimized && "sm:gap-2.5 sm:h-auto sm:w-auto sm:px-4 sm:py-3 sm:rounded-2xl",
            "bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white font-bold text-xs uppercase tracking-wider",
            "shadow-xl shadow-emerald-600/30 hover:shadow-2xl hover:shadow-emerald-600/40 hover:scale-105 active:scale-95",
            "transition-all duration-300 cursor-pointer border border-emerald-400/40 backdrop-blur-sm group"
          )}
          title="Abrir Copiloto AgentX"
        >
          <div className="relative">
            <div className="h-7 w-7 rounded-full sm:rounded-xl bg-white/20 flex items-center justify-center text-white group-hover:rotate-12 transition-transform">
              <Bot size={16} />
            </div>
            <span className="absolute -top-0.5 -right-0.5 sm:-top-1 sm:-right-1 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-200"></span>
            </span>
          </div>
          {!isMinimized && (
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-[10px] text-emerald-100 font-extrabold leading-none">Copiloto IA</span>
              <span className="text-xs font-black tracking-tight text-white mt-0.5">AgentX</span>
            </div>
          )}
        </button>
      </div>

      {/* Slide-over Drawer Backdrop (Mobile) */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-50 lg:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Slide-over Drawer Window */}
      <div
        className={cn(
          "fixed right-0 top-0 bottom-0 z-50 w-full sm:w-[420px] lg:w-[440px] bg-white shadow-2xl border-l border-slate-200 flex flex-col transition-all duration-300 ease-out transform",
          isOpen ? "translate-x-0" : "translate-x-full pointer-events-none"
        )}
      >
        {/* Drawer Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-inner">
              <Bot size={22} />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-bold text-sm text-white tracking-tight">AgentX Operador</h3>
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-medium">Controle executivo da sua plataforma</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-400 hover:text-white hover:bg-white/10 rounded-lg"
              onClick={clearHistory}
              title="Limpar histórico do chat"
            >
              <Trash2 size={14} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-400 hover:text-white hover:bg-white/10 rounded-lg"
              onClick={() => setIsOpen(false)}
              title="Fechar janela"
            >
              <X size={18} />
            </Button>
          </div>
        </div>

        {/* Quick Suggestion Prompts */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 overflow-x-auto no-scrollbar flex items-center gap-2 shrink-0">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1 shrink-0">
            <Sparkles size={11} className="text-amber-500" /> Sugestões:
          </span>
          {QUICK_PROMPTS.map((qp, idx) => (
            <button
              key={idx}
              type="button"
              disabled={loading}
              onClick={() => handleSendMessage(qp.query)}
              className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-slate-700 hover:border-emerald-300 hover:text-emerald-700 hover:bg-emerald-50/50 transition-all shrink-0 cursor-pointer shadow-2xs"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {/* Chat Messages Stream */}
        <div className="flex-1 p-4 overflow-y-auto space-y-4 custom-scrollbar bg-slate-50/50">
          {messages.map((msg) => {
            const isUser = msg.sender === "user";
            return (
              <div
                key={msg.id}
                className={cn(
                  "flex flex-col max-w-[88%]",
                  isUser ? "ml-auto items-end" : "mr-auto items-start"
                )}
              >
                <div
                  className={cn(
                    "p-3.5 rounded-2xl text-xs sm:text-[13px] leading-relaxed shadow-xs whitespace-pre-line",
                    isUser
                      ? "bg-slate-900 text-white rounded-br-xs font-medium"
                      : "bg-white text-slate-800 border border-slate-200/80 rounded-bl-xs"
                  )}
                >
                  {msg.imageUrl && (
                    <img
                      src={msg.imageUrl}
                      alt="Foto anexada"
                      className="mb-2 max-h-44 w-auto rounded-xl object-cover border border-white/10"
                    />
                  )}
                  {msg.text}
                </div>

                {/* Tool Execution Card (if triggered) */}
                {!isUser && msg.tool && (
                  <div className="mt-1.5 p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/90 text-left w-full space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-800">
                      <Zap size={11} className="text-emerald-600" />
                      <span>Ação no Sistema: {msg.tool}</span>
                    </div>
                    {msg.toolResult && (
                      <p className="text-[11px] font-medium text-emerald-900 leading-normal">
                        {msg.toolResult.message || "Executado com sucesso."}
                      </p>
                    )}
                  </div>
                )}

                <span className="text-[9px] text-slate-400 mt-1 px-1 font-medium">
                  {msg.timestamp}
                </span>
              </div>
            );
          })}

          {/* Typing Loading Indicator */}
          {loading && (
            <div className="flex flex-col mr-auto items-start max-w-[80%]">
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200/80 rounded-bl-xs shadow-xs flex items-center gap-2">
                <div className="flex gap-1 items-center">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce"></span>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.2s]"></span>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.4s]"></span>
                </div>
                <span className="text-[11px] font-bold text-slate-500">AgentX está a consultar a base...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-3 border-t border-slate-200 bg-white shrink-0 space-y-2">
          {pendingImagePreview && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2">
              <img src={pendingImagePreview} alt="Pré-visualização" className="h-12 w-12 rounded-lg object-cover border border-emerald-200" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold text-emerald-900 truncate">{pendingImageFile?.name}</p>
                <p className="text-[10px] text-emerald-700">Pronta para enviar (ex.: foto do produto)</p>
              </div>
              <button
                type="button"
                onClick={() => setPendingImageFile(null)}
                className="h-7 w-7 rounded-full flex items-center justify-center text-emerald-700 hover:bg-emerald-100"
                aria-label="Remover foto"
              >
                <X size={14} />
              </button>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-end gap-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (f.size > 5 * 1024 * 1024) {
                  toast.error("A foto deve ter no máximo 5 MB.");
                  return;
                }
                setPendingImageFile(f);
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={loading || uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              className="h-10 w-10 p-0 rounded-xl border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300 shrink-0"
              title="Anexar foto (ex.: imagem de produto)"
              aria-label="Anexar foto"
            >
              <ImagePlus size={16} />
            </Button>

            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
              }}
              onKeyDown={handleKeyDown}
              disabled={loading}
              placeholder="Escreve ao AgentX... (Shift+Enter pula linha)"
              className="flex-1 min-h-[40px] max-h-[120px] py-2.5 px-3.5 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50/50 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all resize-none overflow-y-auto"
            />

            <Button
              type="submit"
              disabled={loading || uploadingImage || (!input.trim() && !pendingImageFile)}
              className="h-10 w-10 p-0 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 flex items-center justify-center shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
              title="Enviar instrução"
            >
              <Send size={15} />
            </Button>
          </form>
          <div className="flex items-center justify-between px-1">
            <span className="text-[9px] text-slate-400 font-medium">Enter envia · Shift+Enter nova linha</span>
            <span className="text-[9px] text-emerald-600 font-bold uppercase tracking-wider flex items-center gap-1">
              <Sparkles size={10} /> Aprende & Executa
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
