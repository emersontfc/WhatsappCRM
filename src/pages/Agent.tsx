import { WhatsAppOperatorCard } from "../components/WhatsAppOperatorCard";
import { useState, useEffect } from "react";
import { CalendarCheck } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { 
  Bot, 
  Zap, 
  Key, 
  Globe, 
  Save, 
  Power, 
  AlertCircle, 
  Info,
  ShoppingCart,
  DollarSign,
  Target,
  Megaphone,
  ShieldCheck,
  CheckSquare,
  Sparkles,
  Users
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "../components/ui/Card";
import { cn } from "../lib/utils";
import { useActivation } from "../lib/useActivation";

interface AgentConfig {
  id?: string;
  is_active: boolean;
  provider: "gemini" | "openai" | "openrouter" | "deepseek" | "huggingface" | "custom";
  api_key: string;
  api_url: string;
  model: string;
  instructions: string;
  specialization?: "atendimento" | "vendas" | "pagamentos" | "marketing" | "leads" | "agendamentos" | "suporte" | "administracao" | "multifuncional";
  autonomy_level?: "reply_only" | "low_risk" | "hybrid" | "full_autonomous";
  risk_tolerance?: "low" | "moderate" | "high";
  enabled_tools?: string[];
  financial_limit?: number;
}

export default function Agent() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { isActivated, planDetails, loading: activationLoading } = useActivation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMessage, setTestMessage] = useState("");
  const [testResponse, setTestResponse] = useState("");
  const [models, setModels] = useState<Record<string, string[]>>({});
  const [sharedGeminiConfigured, setSharedGeminiConfigured] = useState<boolean | null>(null);
  const [config, setConfig] = useState<AgentConfig>({
    is_active: false,
    provider: "gemini",
    api_key: "",
    api_url: "",
    model: "gemini-3-flash-preview",
    specialization: "multifuncional",
    autonomy_level: "hybrid",
    risk_tolerance: "moderate",
    enabled_tools: ["crm", "sales", "payments", "marketing", "scheduling"],
    financial_limit: 5000,
    instructions: "Você é o AgentX, assistente autônomo e prestativo. Consulte o catálogo, forneça instruções de pagamento (M-Pesa/e-Mola) e registre pedidos reais."
  });

  useEffect(() => {
    if (!activationLoading) {
      Promise.all([fetchConfig(), fetchModels()]).finally(() => setLoading(false));
    }
  }, [activationLoading]);

  const fetchModels = async () => {
    try {
      const response = await apiFetch("/api/agent/providers/models");
      if (response.success) {
        setModels(response.data);
        if (typeof response.sharedGeminiConfigured === "boolean") setSharedGeminiConfigured(response.sharedGeminiConfigured);
      }
    } catch (err: any) {
      console.error("Error fetching models:", err);
      toast.error(`Erro ao carregar modelos: ${err.message}`);
    }
  };

  const fetchConfig = async () => {
    try {
      const response = await apiFetch("/api/agent");
      if (response.success && response.data && response.data.id) {
        setConfig({
          ...response.data,
          api_key: response.data.api_key || "",
          api_url: response.data.api_url || "",
          model: response.data.model || "",
          instructions: response.data.instructions || "",
          specialization: response.data.specialization || "multifuncional",
          autonomy_level: response.data.autonomy_level || "hybrid",
          risk_tolerance: response.data.risk_tolerance || "moderate",
          enabled_tools: response.data.enabled_tools || ["crm", "sales", "payments", "marketing", "scheduling"],
          financial_limit: response.data.financial_limit || 5000
        });
      }
    } catch (err: any) {
      console.error("Error fetching agent config:", err);
      toast.error(`Erro ao carregar configuração: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    const requiresOwnKey = config.provider !== "gemini" || (config.is_active && sharedGeminiConfigured === false);
    if (requiresOwnKey && !config.api_key.trim()) {
      toast.error("Por favor, insira a API Key do provedor selecionado.");
      return;
    }

    if (config.provider === "custom" && !config.api_url) {
      toast.error("Por favor, insira a URL do endpoint para o provedor Custom.");
      return;
    }

    setSaving(true);
    try {
      const configToSave = {
        ...config,
        api_url: config.api_url.trim()
      };
      console.log("Saving agent config...", config.provider);
      const response = await apiFetch("/api/agent/create-or-update", {
        method: "POST",
        body: JSON.stringify(configToSave),
      });

      if (response?.success !== true || !response.data?.id) throw new Error("A API não confirmou a gravação do agente.");
      setConfig(prev => ({ ...prev, ...response.data, api_key: response.data.api_key || "" }));

      toast.success("Configurações do Agente salvas com sucesso!");
    } catch (err: any) {
      console.error("Error saving agent config:", err);
      toast.error(err.message || "Erro ao salvar configurações.");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!testMessage.trim()) {
      toast.error("Por favor, digite uma mensagem para testar.");
      return;
    }

    setTesting(true);
    setTestResponse("");
    try {
      const response = await apiFetch("/api/agent/test", {
        method: "POST",
        body: JSON.stringify({ message: testMessage }),
      });

      if (response.success && response.data) {
        setTestResponse(response.data.response);
      } else {
        toast.error(response.error || "Erro ao testar agente.");
      }
    } catch (err: any) {
      console.error("Error testing agent:", err);
      toast.error(err.message || "Erro ao testar agente.");
    } finally {
      setTesting(false);
    }
  };

  const handleToggle = async () => {
    const currentActive = Boolean(config.is_active);
    const newState = !currentActive;

    // Optimistic UI update
    setConfig(prev => ({ ...prev, is_active: newState }));

    try {
      const response = await apiFetch("/api/agent/toggle", {
        method: "POST",
        body: JSON.stringify({ is_active: newState })
      });

      if (response?.success && response?.data) {
        setConfig(prev => ({ ...prev, is_active: response.data.is_active }));
      }
      toast.success(newState ? "Agente IA ativado!" : "Agente IA desativado.");
    } catch (err: any) {
      // Revert optimistic update
      setConfig(prev => ({ ...prev, is_active: currentActive }));
      console.error("Error toggling agent:", err);
      toast.error(err.message || "Erro ao alterar status do agente.");
    }
  };

  useEffect(() => {
    if (!loading && !activationLoading && params.get("focus") === "specialization") {
      document.getElementById("especializacao")?.scrollIntoView({ block: "start" });
    }
  }, [loading, activationLoading, params]);

  if (activationLoading || loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent"></div>
      </div>
    );
  }

  if (!isActivated) {
    return (
      <div className="max-w-4xl mx-auto space-y-8">
        <Card className="bg-amber-50 border-amber-200">
          <CardContent className="py-12 text-center space-y-4">
            <Bot size={48} className="mx-auto text-amber-400" />
            <h3 className="text-xl font-bold text-amber-900">Conta não Ativada</h3>
            <p className="text-amber-700 max-w-md mx-auto">
              Você precisa ativar sua conta com um código de licença para usar o Agente IA.
            </p>
            <Button onClick={() => navigate("/activate")} className="bg-amber-600 hover:bg-amber-700">
              Ativar Agora
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (planDetails && !planDetails.ai_enabled) {
    return (
      <div className="max-w-4xl mx-auto space-y-8">
        <Card className="bg-amber-50 border-amber-200">
          <CardContent className="py-12 text-center space-y-4">
            <Bot size={48} className="mx-auto text-amber-400" />
            <h3 className="text-xl font-bold text-amber-900">Recurso Indisponível</h3>
            <p className="text-amber-700 max-w-md mx-auto">
              O Agente de IA não está disponível no seu plano atual. Faça um upgrade para utilizar este recurso.
            </p>
            <Button onClick={() => navigate("/activate")} className="bg-amber-600 hover:bg-amber-700">
              Fazer Upgrade
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Bot className="text-emerald-600" />
            Modo Agente IA
          </h2>
          <p className="text-slate-500">Configure um assistente inteligente para responder seus clientes automaticamente.</p>
        </div>
        <Button 
          variant={config.is_active ? "primary" : "ghost"}
          className={cn(
            "gap-2 h-12 px-6 rounded-xl font-bold transition-all",
            config.is_active ? "bg-emerald-600 shadow-lg shadow-emerald-200" : "bg-slate-200 text-slate-600"
          )}
          onClick={handleToggle}
        >
          <Power size={20} />
          {config.is_active ? "Agente Ativado" : "Ativar Agente"}
        </Button>
      </div>

      <WhatsAppOperatorCard />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Configuração do Provedor</CardTitle>
              <CardDescription>Escolha qual inteligência artificial irá processar suas mensagens.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Provedor de IA</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    onClick={() => setConfig({ ...config, provider: "gemini", model: "gemini-3-flash-preview", api_key: "" })}
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "gemini" ? "border-emerald-500 bg-emerald-50" : "border-slate-100 bg-white"
                    )}
                  >
                    <Zap className={cn("mb-2", config.provider === "gemini" ? "text-emerald-600" : "text-slate-400")} size={24} />
                    <p className="font-bold text-sm">Gemini</p>
                    <p className="text-[10px] text-slate-500">Google AI Studio (Recomendado)</p>
                  </button>
                  <button
                    onClick={() => setConfig({ ...config, provider: "openai", model: "gpt-3.5-turbo", api_key: "" })}
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "openai" ? "border-emerald-500 bg-emerald-50" : "border-slate-100 bg-white"
                    )}
                  >
                    <Bot className={cn("mb-2", config.provider === "openai" ? "text-emerald-600" : "text-slate-400")} size={24} />
                    <p className="font-bold text-sm">OpenAI</p>
                    <p className="text-[10px] text-slate-500">ChatGPT (Requer API Key)</p>
                  </button>
                  <button
                    onClick={() => setConfig({ ...config, provider: "openrouter", model: "google/gemini-2.0-flash-001", api_key: "" })}
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "openrouter" ? "border-emerald-500 bg-emerald-50" : "border-slate-100 bg-white"
                    )}
                  >
                    <Zap className={cn("mb-2", config.provider === "openrouter" ? "text-emerald-600" : "text-slate-400")} size={24} />
                    <p className="font-bold text-sm">OpenRouter</p>
                    <p className="text-[10px] text-slate-500">Acesso a múltiplos modelos</p>
                  </button>
                  <button
                    onClick={() => setConfig({ ...config, provider: "deepseek", model: "deepseek-chat", api_key: "" })}
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "deepseek" ? "border-emerald-500 bg-emerald-50" : "border-slate-100 bg-white"
                    )}
                  >
                    <Bot className={cn("mb-2", config.provider === "deepseek" ? "text-emerald-600" : "text-slate-400")} size={24} />
                    <p className="font-bold text-sm">DeepSeek</p>
                    <p className="text-[10px] text-slate-500">DeepSeek API</p>
                  </button>
                  <button
                    onClick={() => setConfig({ ...config, provider: "huggingface", model: "mistralai/Mistral-7B-Instruct-v0.2", api_key: "" })}
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "huggingface" ? "border-emerald-500 bg-emerald-50" : "border-slate-100 bg-white"
                    )}
                  >
                    <Bot className={cn("mb-2", config.provider === "huggingface" ? "text-emerald-600" : "text-slate-400")} size={24} />
                    <p className="font-bold text-sm">Hugging Face</p>
                    <p className="text-[10px] text-slate-500">Modelos Open Source</p>
                  </button>
                  <button
                    onClick={() => setConfig({ ...config, provider: "custom", model: "", api_key: "" })}
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "custom" ? "border-emerald-500 bg-emerald-50" : "border-slate-100 bg-white"
                    )}
                  >
                    <Globe className={cn("mb-2", config.provider === "custom" ? "text-emerald-600" : "text-slate-400")} size={24} />
                    <p className="font-bold text-sm">Custom API</p>
                    <p className="text-[10px] text-slate-500">URL Personalizada</p>
                  </button>
                </div>
              </div>

              {config.provider === "gemini" && (
                <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                  {sharedGeminiConfigured === false && config.api_key !== "********" && !(config.api_key ?? "").trim() && (
                    <div className="bg-amber-50 p-4 rounded-xl border border-amber-100 flex gap-3">
                      <Info className="text-amber-600 shrink-0" size={20} />
                      <p className="text-xs text-amber-800 leading-relaxed">
                        <strong>Atenção:</strong> O sistema não possui uma chave compartilhada configurada. Você <strong>precisa</strong> inserir sua própria Gemini API Key para usar a IA.
                      </p>
                    </div>
                  )}
                  {sharedGeminiConfigured === true && (
                    <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 flex gap-3">
                      <Info className="text-blue-600 shrink-0" size={20} />
                      <p className="text-xs text-blue-800 leading-relaxed">
                        <strong>Dica:</strong> Por padrão, o sistema usa uma chave compartilhada. Se você estiver enfrentando erros de limite, insira sua própria <strong>Gemini API Key</strong> abaixo.
                      </p>
                    </div>
                  )}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      Chave Gemini {sharedGeminiConfigured === true ? "(opcional)" : sharedGeminiConfigured === false ? "(obrigatória)" : ""}
                    </label>
                    <div className="relative">
                      <Key className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <Input 
                        type="password"
                        placeholder={config.api_key === "********" ? "Chave salva (digite para alterar)" : "Sua chave do Google AI Studio"} 
                        className="pl-10"
                        value={config.api_key === "********" ? "" : config.api_key}
                        onChange={e => setConfig({ ...config, api_key: e.target.value })}
                      />
                    </div>
                    <p className="text-[10px] text-slate-500">Obtenha sua chave em <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-emerald-600 underline">Google AI Studio</a>.</p>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">Modelo</label>
                    <select 
                      className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      value={config.model}
                      onChange={e => setConfig({ ...config, model: e.target.value })}
                    >
                      {(models[config.provider] || []).map(model => (
                        <option key={model} value={model}>{model}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {["openai", "openrouter", "deepseek", "huggingface"].includes(config.provider) && (
                <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      {config.provider === "openai" ? "OpenAI API Key" : 
                       config.provider === "openrouter" ? "OpenRouter API Key" :
                       config.provider === "deepseek" ? "DeepSeek API Key" : 
                       "Hugging Face API Token"}
                    </label>
                    <div className="relative">
                      <Key className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <Input 
                        type="password"
                        placeholder={config.api_key === "********" ? "Chave salva (digite para alterar)" : (config.provider === "huggingface" ? "hf_..." : "sk-...")}
                        className="pl-10"
                        value={config.api_key === "********" ? "" : config.api_key}
                        onChange={e => setConfig({ ...config, api_key: e.target.value })}
                      />
                    </div>
                    <p className="text-[10px] text-slate-500">Sua chave é criptografada e nunca será exposta.</p>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">Modelo</label>
                    <select 
                      className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      value={config.model}
                      onChange={e => setConfig({ ...config, model: e.target.value })}
                    >
                      {(models[config.provider] || []).map(model => (
                        <option key={model} value={model}>{model}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {config.provider === "custom" && (
                <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">Endpoint URL</label>
                    <div className="relative">
                      <Globe className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <Input 
                        placeholder="https://sua-api.com/v1/chat/completions" 
                        className="pl-10"
                        value={config.api_url}
                        onChange={e => setConfig({ ...config, api_url: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">Modelo (Opcional para algumas APIs)</label>
                    <div className="relative">
                      <Bot className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <Input 
                        placeholder="ex: mistral-tiny, gpt-4o, etc." 
                        className="pl-10"
                        value={config.model}
                        onChange={e => setConfig({ ...config, model: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">API Key (Opcional)</label>
                    <div className="relative">
                      <Key className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <Input 
                        type="password"
                        placeholder={config.api_key === "********" ? "Chave salva (digite para alterar)" : "Sua chave de acesso"} 
                        className="pl-10"
                        value={config.api_key === "********" ? "" : config.api_key}
                        onChange={e => setConfig({ ...config, api_key: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Especialização do Agente */}
          <Card id="especializacao" className="scroll-mt-4">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Sparkles className="text-emerald-600" size={20} />
                Especialização do Agente
              </CardTitle>
              <CardDescription>Selecione a função principal e habilidades comerciais ativas do agente.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {[
                  { id: "multifuncional", name: "Multifuncional", desc: "Universal: Vendas, pagamentos, suporte e CRM", icon: Sparkles },
                  { id: "vendas", name: "Agente de Vendas", desc: "Catálogo, pedidos e fechamento comercial", icon: ShoppingCart },
                  { id: "pagamentos", name: "Agente de Pagamentos", desc: "Recebe comprovativos e encaminha para revisão humana", icon: DollarSign },
                  { id: "agendamentos", name: "Receção e marcações", desc: "Apresenta serviços e partilha o link de marcação", icon: CalendarCheck },
                  { id: "leads", name: "Gestão de Leads", desc: "Qualificação, pontuação e funil CRM", icon: Target },
                  { id: "marketing", name: "Agente de Marketing", desc: "Disparos e campanhas segmentadas", icon: Megaphone },
                  { id: "atendimento", name: "Atendimento & SAC", desc: "Dúvidas frequentes e suporte ao cliente", icon: Bot },
                ].map(spec => (
                  <button
                    key={spec.id}
                    type="button"
                    aria-pressed={config.specialization === spec.id}
                    onClick={() => setConfig({ ...config, specialization: spec.id as any })}
                    className={cn(
                      "p-3.5 rounded-xl border-2 text-left transition-all hover:border-emerald-300",
                      config.specialization === spec.id ? "border-emerald-500 bg-emerald-50/50" : "border-slate-100 bg-white"
                    )}
                  >
                    <spec.icon className={cn("mb-1.5", config.specialization === spec.id ? "text-emerald-600" : "text-slate-400")} size={20} />
                    <p className="font-bold text-xs text-slate-900">{spec.name}</p>
                    <p className="text-[10px] text-slate-500 leading-tight mt-0.5">{spec.desc}</p>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Autonomia & Limites de Segurança */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <ShieldCheck className="text-emerald-600" size={20} />
                Autonomia e Governança Comercial
              </CardTitle>
              <CardDescription>Defina o nível de liberdade operacional e regras financeiras da IA.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">Nível de Autonomia</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: "reply_only", label: "Apenas Responder", desc: "Responde dúvidas sem acionar ações" },
                    { id: "hybrid", label: "Híbrido (Recomendado)", desc: "Cria pedidos e exige aprovação humana para entrega" },
                    { id: "full_autonomous", label: "Autônomo Total", desc: "Executa e entrega pedidos automaticamente" }
                  ].map(lvl => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setConfig({ ...config, autonomy_level: lvl.id as any })}
                      className={cn(
                        "p-3 rounded-xl border text-left transition-all",
                        config.autonomy_level === lvl.id ? "border-emerald-500 bg-emerald-50 font-bold" : "border-slate-200 text-slate-600"
                      )}
                    >
                      <p className="text-xs text-slate-900">{lvl.label}</p>
                      <p className="text-[10px] text-slate-400 leading-tight mt-0.5">{lvl.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="text-xs font-bold text-slate-700">Limite Financeiro por Pedido (MT)</label>
                  <Input
                    type="number"
                    value={config.financial_limit || 5000}
                    onChange={e => setConfig({ ...config, financial_limit: Number(e.target.value) || 0 })}
                    className="mt-1"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Transações acima deste valor exigem sempre validação humana.</p>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700">Tolerância a Risco</label>
                  <select
                    className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm mt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    value={config.risk_tolerance || "moderate"}
                    onChange={e => setConfig({ ...config, risk_tolerance: e.target.value as any })}
                  >
                    <option value="low">Baixa — Confirmação estrita em cada passo</option>
                    <option value="moderate">Moderada — Equilíbrio entre agilidade e segurança</option>
                    <option value="high">Alta — Máxima autonomia comercial</option>
                  </select>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Instruções do Agente (Prompt)</CardTitle>
              <CardDescription>Defina como o agente deve se comportar e o que ele deve responder.</CardDescription>
            </CardHeader>
            <CardContent>
              <textarea
                className="w-full min-h-[200px] p-4 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none text-sm leading-relaxed text-slate-900"
                placeholder="Ex.: És o assistente de vendas da nossa empresa. Ajuda os clientes a marcar reuniões..."
                value={config.instructions}
                onChange={e => setConfig({ ...config, instructions: e.target.value })}
              />
            </CardContent>
            <CardFooter className="bg-slate-50/50 border-t border-slate-100 py-3">
              <p className="text-[10px] text-slate-500">Dica: Seja específico sobre o tom de voz e as informações que o agente pode fornecer.</p>
            </CardFooter>
          </Card>

          <div className="flex justify-end">
            <Button 
              size="lg" 
              className="gap-2 px-8" 
              onClick={handleSave}
              disabled={saving}
            >
              <Save size={18} />
              {saving ? "Salvando..." : "Salvar Configurações"}
            </Button>
          </div>

          <Card className="border-emerald-100 bg-emerald-50/30">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Zap className="text-emerald-600" size={20} />
                Testar Agente
              </CardTitle>
              <CardDescription>Envie uma mensagem de teste para ver como o agente responde.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input 
                  placeholder="Digite uma mensagem de teste..." 
                  value={testMessage}
                  onChange={e => setTestMessage(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleTest()}
                />
                <Button onClick={handleTest} disabled={testing || !config.id}>
                  {testing ? "Testando..." : "Testar"}
                </Button>
              </div>
              
              {testResponse && (
                <div className="p-4 rounded-xl bg-white border border-emerald-100 animate-in fade-in slide-in-from-top-2">
                  <p className="text-[10px] font-bold text-emerald-600 uppercase mb-1">Resposta do Agente:</p>
                  <p className="text-sm text-slate-700 leading-relaxed">{testResponse}</p>
                </div>
              )}
              
              {!config.id && (
                <p className="text-xs text-amber-600 flex items-center gap-1">
                  <AlertCircle size={14} />
                  Salve as configurações antes de testar.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="bg-emerald-900 text-white border-none overflow-hidden relative">
            <div className="absolute top-0 right-0 p-4 opacity-10">
              <Bot size={120} />
            </div>
            <CardHeader>
              <CardTitle className="text-white">Status do Agente</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <div className={cn(
                  "h-3 w-3 rounded-full animate-pulse",
                  config.is_active ? "bg-emerald-400" : "bg-slate-400"
                )} />
                <span className="text-sm font-medium">
                  {config.is_active ? "Operando em tempo real" : "Agente em repouso"}
                </span>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] text-emerald-300 uppercase font-bold">Provedor Ativo</p>
                <p className="text-sm capitalize">{config.provider}</p>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] text-emerald-300 uppercase font-bold">Modelo</p>
                <p className="text-sm">{config.model || "N/A"}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Regras de Segurança</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-3">
                <AlertCircle className="text-amber-500 shrink-0" size={16} />
                <p className="text-[11px] text-slate-600">O agente aguarda entre 5 a 15 segundos antes de responder para parecer humano.</p>
              </div>
              <div className="flex gap-3">
                <AlertCircle className="text-amber-500 shrink-0" size={16} />
                <p className="text-[11px] text-slate-600">Mensagens curtas como "ok", "sim", "não" são ignoradas para evitar loops.</p>
              </div>
              <div className="flex gap-3">
                <AlertCircle className="text-amber-500 shrink-0" size={16} />
                <p className="text-[11px] text-slate-600">O agente mantém o contexto das últimas 5 mensagens da conversa.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
