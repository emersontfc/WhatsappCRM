import { useState, useEffect } from "react";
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
  Sparkles,
  CalendarCheck,
  LayoutDashboard,
  BookOpen,
  SlidersHorizontal,
  Plug,
  ArrowRight,
  Package,
  MessageSquareText,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "../components/ui/Card";
import { cn } from "../lib/utils";
import { useActivation } from "../lib/useActivation";

type AgentTab = "resumo" | "conhecimento" | "personalidade" | "api";

interface AgentConfig {
  id?: string;
  is_active: boolean;
  provider:
    | "gemini"
    | "openai"
    | "openrouter"
    | "deepseek"
    | "huggingface"
    | "custom";
  api_key: string;
  api_url: string;
  model: string;
  instructions: string;
  specialization?:
    | "atendimento"
    | "vendas"
    | "pagamentos"
    | "marketing"
    | "leads"
    | "agendamentos"
    | "suporte"
    | "administracao"
    | "multifuncional";
  autonomy_level?: "reply_only" | "low_risk" | "hybrid" | "full_autonomous";
  risk_tolerance?: "low" | "moderate" | "high";
  enabled_tools?: string[];
  financial_limit?: number;
}

const AGENT_TABS: {
  id: AgentTab;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "resumo", label: "Resumo e Estado", icon: LayoutDashboard },
  { id: "conhecimento", label: "Conhecimento", icon: BookOpen },
  { id: "personalidade", label: "Personalidade", icon: SlidersHorizontal },
  { id: "api", label: "Ligação e API", icon: Plug },
];

const WHATSAPP_MENUS = [
  {
    number: "1",
    title: "Catálogo",
    desc: "Mostra os produtos e serviços disponíveis no teu catálogo.",
    icon: Package,
  },
  {
    number: "2",
    title: "Pedido",
    desc: "Recolhe dados do pedido e orienta o pagamento (M-Pesa/e-Mola).",
    icon: ShoppingCart,
  },
  {
    number: "3",
    title: "Agendar",
    desc: "Permite marcar, confirmar, remarcar ou cancelar serviços.",
    icon: CalendarCheck,
  },
  {
    number: "4",
    title: "Equipa",
    desc: "Encaminha a conversa para atendimento humano quando necessário.",
    icon: Users,
  },
];

export default function Agent() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { isActivated, planDetails, loading: activationLoading } =
    useActivation();
  const [activeTab, setActiveTab] = useState<AgentTab>("resumo");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMessage, setTestMessage] = useState("");
  const [testResponse, setTestResponse] = useState("");
  const [models, setModels] = useState<Record<string, string[]>>({});
  const [sharedGeminiConfigured, setSharedGeminiConfigured] = useState<
    boolean | null
  >(null);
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
    instructions:
      "Você é o AgentX, assistente autônomo e prestativo. Consulte o catálogo, forneça instruções de pagamento (M-Pesa/e-Mola) e registre pedidos reais.",
  });

  useEffect(() => {
    if (!activationLoading) {
      Promise.all([fetchConfig(), fetchModels()]).finally(() =>
        setLoading(false)
      );
    }
  }, [activationLoading]);

  const fetchModels = async () => {
    try {
      const response = await apiFetch("/api/agent/providers/models");
      if (response.success) {
        setModels(response.data);
        if (typeof response.sharedGeminiConfigured === "boolean")
          setSharedGeminiConfigured(response.sharedGeminiConfigured);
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
          enabled_tools: response.data.enabled_tools || [
            "crm",
            "sales",
            "payments",
            "marketing",
            "scheduling",
          ],
          financial_limit: response.data.financial_limit || 5000,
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
    const requiresOwnKey =
      config.provider !== "gemini" ||
      (config.is_active && sharedGeminiConfigured === false);
    if (requiresOwnKey && !config.api_key.trim()) {
      toast.error("Por favor, insere a chave API do provedor selecionado.");
      setActiveTab("api");
      return;
    }

    if (config.provider === "custom" && !config.api_url) {
      toast.error("Por favor, insere o URL do endpoint para o provedor Custom.");
      setActiveTab("api");
      return;
    }

    setSaving(true);
    try {
      const configToSave = {
        ...config,
        api_url: config.api_url.trim(),
      };
      console.log("Saving agent config...", config.provider);
      const response = await apiFetch("/api/agent/create-or-update", {
        method: "POST",
        body: JSON.stringify(configToSave),
      });

      if (response?.success !== true || !response.data?.id)
        throw new Error("A API não confirmou a gravação do agente.");
      setConfig((prev) => ({
        ...prev,
        ...response.data,
        api_key: response.data.api_key || "",
      }));

      toast.success("Configurações do agente guardadas com sucesso!");
    } catch (err: any) {
      console.error("Error saving agent config:", err);
      toast.error(err.message || "Erro ao guardar configurações.");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!testMessage.trim()) {
      toast.error("Por favor, escreve uma mensagem para testar.");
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
    setConfig((prev) => ({ ...prev, is_active: newState }));

    try {
      const response = await apiFetch("/api/agent/toggle", {
        method: "POST",
        body: JSON.stringify({ is_active: newState }),
      });

      if (response?.success && response?.data) {
        setConfig((prev) => ({ ...prev, is_active: response.data.is_active }));
      }
      toast.success(newState ? "Agente IA ativado!" : "Agente IA em pausa.");
    } catch (err: any) {
      // Revert optimistic update
      setConfig((prev) => ({ ...prev, is_active: currentActive }));
      console.error("Error toggling agent:", err);
      toast.error(err.message || "Erro ao alterar estado do agente.");
    }
  };

  useEffect(() => {
    if (
      !loading &&
      !activationLoading &&
      params.get("focus") === "specialization"
    ) {
      setActiveTab("resumo");
      requestAnimationFrame(() => {
        document
          .getElementById("especializacao")
          ?.scrollIntoView({ block: "start" });
      });
    }
  }, [loading, activationLoading, params]);

  const hasOwnKey =
    config.api_key === "********" || Boolean(config.api_key.trim());
  const hasProviderCredentials =
    config.provider === "gemini"
      ? hasOwnKey || sharedGeminiConfigured === true
      : config.provider === "custom"
        ? Boolean(config.api_url.trim())
        : hasOwnKey;

  const statusBadge = !config.is_active
    ? {
        label: "Em pausa",
        dot: "bg-slate-400",
        classes: "bg-slate-100 text-slate-700 border-slate-200",
        detail: "Agente em pausa — não responde automaticamente.",
      }
    : hasProviderCredentials
      ? {
          label: "Ativo e pronto",
          dot: "bg-emerald-500 animate-pulse",
          classes: "bg-emerald-50 text-emerald-800 border-emerald-200",
          detail: "A operar em tempo real com ligação configurada.",
        }
      : {
          label:
            config.provider === "custom"
              ? "Ativo · Sem endpoint"
              : "Ativo · Sem chave",
          dot: "bg-amber-500 animate-pulse",
          classes: "bg-amber-50 text-amber-800 border-amber-200",
          detail:
            config.provider === "custom"
              ? "O agente está ativo, mas falta o URL do endpoint Custom."
              : "O agente está ativo, mas falta configurar a chave API.",
        };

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
            <h3 className="text-xl font-bold text-amber-900">
              Conta não ativada
            </h3>
            <p className="text-amber-700 max-w-md mx-auto">
              Precisas de ativar a tua conta com um código de licença para usar
              o Agente IA.
            </p>
            <Button
              onClick={() => navigate("/activate")}
              className="bg-amber-600 hover:bg-amber-700"
            >
              Ativar agora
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
            <h3 className="text-xl font-bold text-amber-900">
              Recurso indisponível
            </h3>
            <p className="text-amber-700 max-w-md mx-auto">
              O Agente de IA não está disponível no teu plano atual. Faz um
              upgrade para utilizar este recurso.
            </p>
            <Button
              onClick={() => navigate("/activate")}
              className="bg-amber-600 hover:bg-amber-700"
            >
              Fazer upgrade
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24">
      {/* Cabeçalho com estado honesto e ações sempre acessíveis */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Bot className="text-emerald-600" />
              Modo Agente IA
            </h2>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                statusBadge.classes
              )}
            >
              <span className={cn("h-2 w-2 rounded-full", statusBadge.dot)} />
              {statusBadge.label}
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Configura o teu assistente inteligente para responder aos teus
            clientes no WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant={config.is_active ? "primary" : "ghost"}
            className={cn(
              "gap-2 h-10 px-4 rounded-xl font-bold transition-all",
              config.is_active
                ? "bg-emerald-600 shadow-lg shadow-emerald-200"
                : "bg-slate-200 text-slate-700 hover:bg-slate-300"
            )}
            onClick={handleToggle}
          >
            <Power size={18} />
            {config.is_active ? "Agente ativo" : "Ativar agente"}
          </Button>
          <Button
            className="gap-2 h-10 px-5 rounded-xl"
            onClick={handleSave}
            disabled={saving}
          >
            <Save size={16} />
            {saving ? "A guardar..." : "Guardar"}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center gap-x-2 gap-y-1">
        <Sparkles size={14} className="text-emerald-600 shrink-0" />
        <span>
          <strong>Integrado ao sistema:</strong> o agente lê automaticamente o teu <strong>modo de negócio</strong>, <strong>dados da empresa</strong>, <strong>catálogo/stock</strong>, <strong>pedidos/marcações do cliente</strong> e as <strong>últimas 10 mensagens</strong> (incluindo respostas manuais).
        </span>
      </div>

      {/* Navegação em 4 separadores */}
      <div
        role="tablist"
        aria-label="Secções de configuração do Agente IA"
        className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100/80 p-1.5"
      >
        {AGENT_TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all",
                isSelected
                  ? "bg-white text-emerald-700 shadow-sm ring-1 ring-slate-200/80"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
              )}
            >
              <tab.icon
                size={16}
                className={isSelected ? "text-emerald-600" : "text-slate-400"}
              />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Separador 1: Resumo e Estado */}
      {activeTab === "resumo" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="bg-emerald-900 text-white border-none overflow-hidden relative lg:col-span-2">
              <div className="absolute top-0 right-0 p-4 opacity-10 pointer-events-none">
                <Bot size={120} />
              </div>
              <CardHeader className="pb-3">
                <CardTitle className="text-white text-lg">
                  Estado do Agente
                </CardTitle>
                <CardDescription className="text-emerald-200">
                  {statusBadge.detail}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4 relative z-10">
                <div className="rounded-xl bg-white/10 p-3.5">
                  <p className="text-[10px] text-emerald-300 uppercase font-bold">
                    Estado atual
                  </p>
                  <p className="text-sm font-semibold mt-1 flex items-center gap-2">
                    <span
                      className={cn(
                        "h-2.5 w-2.5 rounded-full shrink-0",
                        !config.is_active
                          ? "bg-slate-400"
                          : hasProviderCredentials
                            ? "bg-emerald-400"
                            : "bg-amber-400"
                      )}
                    />
                    {statusBadge.label}
                  </p>
                </div>
                <div className="rounded-xl bg-white/10 p-3.5">
                  <p className="text-[10px] text-emerald-300 uppercase font-bold">
                    Provedor ativo
                  </p>
                  <p className="text-sm font-semibold capitalize mt-1">
                    {config.provider}
                  </p>
                </div>
                <div className="rounded-xl bg-white/10 p-3.5">
                  <p className="text-[10px] text-emerald-300 uppercase font-bold">
                    Modelo
                  </p>
                  <p className="text-sm font-semibold mt-1 truncate">
                    {config.model || "N/A"}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Controlo rápido</CardTitle>
                <CardDescription>
                  Ativa ou coloca o agente em pausa a qualquer momento.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button
                  variant={config.is_active ? "primary" : "ghost"}
                  className={cn(
                    "w-full gap-2 h-11 rounded-xl font-bold transition-all",
                    config.is_active
                      ? "bg-emerald-600 shadow-md shadow-emerald-200"
                      : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                  )}
                  onClick={handleToggle}
                >
                  <Power size={18} />
                  {config.is_active ? "Pausar agente" : "Ativar agente"}
                </Button>
                {config.is_active && !hasProviderCredentials && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("api")}
                    className="w-full rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-left text-xs text-amber-800 hover:bg-amber-100 transition-colors flex items-center justify-between gap-2"
                  >
                    <span>Falta ligar a API</span>
                    <ArrowRight size={14} className="shrink-0" />
                  </button>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Visão geral de como o agente trabalha com os menus numerados */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                Como o agente trabalha com os menus do WhatsApp
              </CardTitle>
              <CardDescription>
                Os teus clientes podem navegar rapidamente pelos números abaixo
                ou escrever livremente para o agente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {WHATSAPP_MENUS.map((item) => (
                  <div
                    key={item.number}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-600 text-white text-xs font-bold">
                        {item.number}
                      </span>
                      <p className="text-sm font-bold text-slate-900">
                        {item.title}
                      </p>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Especialização do Agente */}
          <Card id="especializacao" className="scroll-mt-4">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Sparkles className="text-emerald-600" size={20} />
                Especialização do Agente
              </CardTitle>
              <CardDescription>
                Seleciona a função principal e as competências comerciais ativas
                do teu agente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {[
                  {
                    id: "multifuncional",
                    name: "Multifuncional",
                    desc: "Universal: vendas, pagamentos, suporte e CRM",
                    icon: Sparkles,
                  },
                  {
                    id: "vendas",
                    name: "Agente de Vendas",
                    desc: "Catálogo, pedidos e fecho comercial",
                    icon: ShoppingCart,
                  },
                  {
                    id: "pagamentos",
                    name: "Agente de Pagamentos",
                    desc: "Recebe comprovativos e encaminha para revisão humana",
                    icon: DollarSign,
                  },
                  {
                    id: "agendamentos",
                    name: "Receção e marcações",
                    desc: "Apresenta serviços e partilha o link de marcação",
                    icon: CalendarCheck,
                  },
                  {
                    id: "leads",
                    name: "Gestão de Leads",
                    desc: "Qualificação, pontuação e funil CRM",
                    icon: Target,
                  },
                  {
                    id: "marketing",
                    name: "Agente de Marketing",
                    desc: "Disparos e campanhas segmentadas",
                    icon: Megaphone,
                  },
                  {
                    id: "atendimento",
                    name: "Atendimento & SAC",
                    desc: "Dúvidas frequentes e suporte ao cliente",
                    icon: Bot,
                  },
                ].map((spec) => (
                  <button
                    key={spec.id}
                    type="button"
                    aria-pressed={config.specialization === spec.id}
                    onClick={() =>
                      setConfig({ ...config, specialization: spec.id as any })
                    }
                    className={cn(
                      "p-3.5 rounded-xl border-2 text-left transition-all hover:border-emerald-300",
                      config.specialization === spec.id
                        ? "border-emerald-500 bg-emerald-50/50"
                        : "border-slate-100 bg-white"
                    )}
                  >
                    <spec.icon
                      className={cn(
                        "mb-1.5",
                        config.specialization === spec.id
                          ? "text-emerald-600"
                          : "text-slate-400"
                      )}
                      size={20}
                    />
                    <p className="font-bold text-xs text-slate-900">
                      {spec.name}
                    </p>
                    <p className="text-[10px] text-slate-500 leading-tight mt-0.5">
                      {spec.desc}
                    </p>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Separador 2: Conhecimento */}
      {activeTab === "conhecimento" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <BookOpen className="text-emerald-600" size={20} />
                Fontes de conhecimento do agente
              </CardTitle>
              <CardDescription>
                O agente consulta automaticamente os teus dados reais do CRM
                quando responde aos clientes no WhatsApp.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <Package className="text-emerald-600" size={20} />
                    <h3 className="text-sm font-bold text-slate-900">
                      Catálogo de produtos
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Preços, stock e descrições enviadas automaticamente para o
                      contexto do agente e no menu 1.
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="justify-between px-3 h-9 text-xs border border-slate-200"
                    onClick={() => navigate("/seller")}
                  >
                    Gerir catálogo
                    <ArrowRight size={14} />
                  </Button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <CalendarCheck className="text-emerald-600" size={20} />
                    <h3 className="text-sm font-bold text-slate-900">
                      Serviços e horários
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Disponibilidade e marcações ligadas diretamente ao fluxo
                      guiado do menu 3.
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="justify-between px-3 h-9 text-xs border border-slate-200"
                    onClick={() => navigate("/appointments")}
                  >
                    Abrir marcações
                    <ArrowRight size={14} />
                  </Button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <MessageSquareText className="text-emerald-600" size={20} />
                    <h3 className="text-sm font-bold text-slate-900">
                      Respostas rápidas
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Modelos prontos para apoiar a tua equipa no atendimento
                      manual do dia a dia.
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="justify-between px-3 h-9 text-xs border border-slate-200"
                    onClick={() => navigate("/quick-replies")}
                  >
                    Ver respostas rápidas
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </div>

              <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex gap-3">
                  <Info className="text-blue-600 shrink-0 mt-0.5" size={18} />
                  <p className="text-xs text-blue-900 leading-relaxed">
                    Para incluir a descrição do teu negócio, localização,
                    horário, regras de entrega e perguntas frequentes (FAQ),
                    escreve esses detalhes diretamente no campo{" "}
                    <strong>Instruções do Agente</strong> no separador{" "}
                    <strong>Personalidade</strong>.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  className="shrink-0 bg-white border border-blue-200 text-blue-700 hover:bg-blue-100 h-9 px-3 text-xs gap-1.5"
                  onClick={() => setActiveTab("personalidade")}
                >
                  Editar instruções
                  <ArrowRight size={14} />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Separador 3: Personalidade */}
      {activeTab === "personalidade" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                Instruções do Agente (Prompt)
              </CardTitle>
              <CardDescription>
                Define o tom de voz, as regras do teu negócio e como o agente
                deve responder aos clientes.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <textarea
                className="w-full min-h-[220px] p-4 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none text-sm leading-relaxed text-slate-900"
                placeholder="Ex.: És o assistente de vendas da nossa empresa. Ajuda os clientes a marcar reuniões..."
                value={config.instructions}
                onChange={(e) =>
                  setConfig({ ...config, instructions: e.target.value })
                }
              />
            </CardContent>
            <CardFooter className="bg-slate-50/50 border-t border-slate-100 py-3">
              <p className="text-[11px] text-slate-500">
                Dica: Sê específico sobre o tom de voz, localização, horários,
                entregas e o que o agente pode confirmar.
              </p>
            </CardFooter>
          </Card>

          {/* Autonomia & Limites de Segurança */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <ShieldCheck className="text-emerald-600" size={20} />
                Autonomia e Governança Comercial
              </CardTitle>
              <CardDescription>
                Define o nível de liberdade operacional e os limites financeiros
                da IA antes de passar para validação humana.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">
                  Nível de Autonomia
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      id: "reply_only",
                      label: "Apenas responder",
                      desc: "Responde dúvidas sem acionar ações",
                    },
                    {
                      id: "hybrid",
                      label: "Híbrido (Recomendado)",
                      desc: "Cria pedidos e exige aprovação humana para entrega",
                    },
                    {
                      id: "full_autonomous",
                      label: "Autónomo total",
                      desc: "Executa e entrega pedidos automaticamente",
                    },
                  ].map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() =>
                        setConfig({ ...config, autonomy_level: lvl.id as any })
                      }
                      className={cn(
                        "p-3 rounded-xl border text-left transition-all",
                        config.autonomy_level === lvl.id
                          ? "border-emerald-500 bg-emerald-50 font-bold"
                          : "border-slate-200 text-slate-600"
                      )}
                    >
                      <p className="text-xs text-slate-900">{lvl.label}</p>
                      <p className="text-[10px] text-slate-400 leading-tight mt-0.5">
                        {lvl.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="text-xs font-bold text-slate-700">
                    Limite financeiro por pedido (MT)
                  </label>
                  <Input
                    type="number"
                    value={config.financial_limit || 5000}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        financial_limit: Number(e.target.value) || 0,
                      })
                    }
                    className="mt-1"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Transações acima deste valor exigem sempre validação humana.
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700">
                    Tolerância a risco
                  </label>
                  <select
                    className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm mt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    value={config.risk_tolerance || "moderate"}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        risk_tolerance: e.target.value as any,
                      })
                    }
                  >
                    <option value="low">
                      Baixa — Confirmação estrita em cada passo
                    </option>
                    <option value="moderate">
                      Moderada — Equilíbrio entre agilidade e segurança
                    </option>
                    <option value="high">
                      Alta — Máxima autonomia comercial
                    </option>
                  </select>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Regras de Segurança</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex gap-3">
                <AlertCircle className="text-amber-500 shrink-0" size={16} />
                <p className="text-[11px] text-slate-600">
                  O agente aguarda entre 5 a 15 segundos antes de responder para
                  parecer mais natural.
                </p>
              </div>
              <div className="flex gap-3">
                <AlertCircle className="text-amber-500 shrink-0" size={16} />
                <p className="text-[11px] text-slate-600">
                  Mensagens curtas como "ok", "sim" ou "não" são ignoradas para
                  evitar loops.
                </p>
              </div>
              <div className="flex gap-3">
                <AlertCircle className="text-amber-500 shrink-0" size={16} />
                <p className="text-[11px] text-slate-600">
                  O agente mantém o contexto das últimas 5 mensagens da
                  conversa.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Separador 4: Ligação e API */}
      {activeTab === "api" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                Configuração do Provedor
              </CardTitle>
              <CardDescription>
                Escolhe qual inteligência artificial vai processar as tuas
                mensagens.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">
                  Provedor de IA
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        provider: "gemini",
                        model: "gemini-3-flash-preview",
                        api_key: "",
                      })
                    }
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "gemini"
                        ? "border-emerald-500 bg-emerald-50"
                        : "border-slate-100 bg-white"
                    )}
                  >
                    <Zap
                      className={cn(
                        "mb-2",
                        config.provider === "gemini"
                          ? "text-emerald-600"
                          : "text-slate-400"
                      )}
                      size={24}
                    />
                    <p className="font-bold text-sm">Gemini</p>
                    <p className="text-[10px] text-slate-500">
                      Google AI Studio (Recomendado)
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        provider: "openai",
                        model: "gpt-3.5-turbo",
                        api_key: "",
                      })
                    }
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "openai"
                        ? "border-emerald-500 bg-emerald-50"
                        : "border-slate-100 bg-white"
                    )}
                  >
                    <Bot
                      className={cn(
                        "mb-2",
                        config.provider === "openai"
                          ? "text-emerald-600"
                          : "text-slate-400"
                      )}
                      size={24}
                    />
                    <p className="font-bold text-sm">OpenAI</p>
                    <p className="text-[10px] text-slate-500">
                      ChatGPT (Requer chave API)
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        provider: "openrouter",
                        model: "google/gemini-2.0-flash-001",
                        api_key: "",
                      })
                    }
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "openrouter"
                        ? "border-emerald-500 bg-emerald-50"
                        : "border-slate-100 bg-white"
                    )}
                  >
                    <Zap
                      className={cn(
                        "mb-2",
                        config.provider === "openrouter"
                          ? "text-emerald-600"
                          : "text-slate-400"
                      )}
                      size={24}
                    />
                    <p className="font-bold text-sm">OpenRouter</p>
                    <p className="text-[10px] text-slate-500">
                      Acesso a múltiplos modelos
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        provider: "deepseek",
                        model: "deepseek-chat",
                        api_key: "",
                      })
                    }
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "deepseek"
                        ? "border-emerald-500 bg-emerald-50"
                        : "border-slate-100 bg-white"
                    )}
                  >
                    <Bot
                      className={cn(
                        "mb-2",
                        config.provider === "deepseek"
                          ? "text-emerald-600"
                          : "text-slate-400"
                      )}
                      size={24}
                    />
                    <p className="font-bold text-sm">DeepSeek</p>
                    <p className="text-[10px] text-slate-500">DeepSeek API</p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        provider: "huggingface",
                        model: "mistralai/Mistral-7B-Instruct-v0.2",
                        api_key: "",
                      })
                    }
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "huggingface"
                        ? "border-emerald-500 bg-emerald-50"
                        : "border-slate-100 bg-white"
                    )}
                  >
                    <Bot
                      className={cn(
                        "mb-2",
                        config.provider === "huggingface"
                          ? "text-emerald-600"
                          : "text-slate-400"
                      )}
                      size={24}
                    />
                    <p className="font-bold text-sm">Hugging Face</p>
                    <p className="text-[10px] text-slate-500">
                      Modelos Open Source
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        provider: "custom",
                        model: "",
                        api_key: "",
                      })
                    }
                    className={cn(
                      "p-4 rounded-xl border-2 text-left transition-all hover:border-emerald-200",
                      config.provider === "custom"
                        ? "border-emerald-500 bg-emerald-50"
                        : "border-slate-100 bg-white"
                    )}
                  >
                    <Globe
                      className={cn(
                        "mb-2",
                        config.provider === "custom"
                          ? "text-emerald-600"
                          : "text-slate-400"
                      )}
                      size={24}
                    />
                    <p className="font-bold text-sm">Custom API</p>
                    <p className="text-[10px] text-slate-500">
                      URL personalizado
                    </p>
                  </button>
                </div>
              </div>

              {config.provider === "gemini" && (
                <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                  {sharedGeminiConfigured === false &&
                    config.api_key !== "********" &&
                    !(config.api_key ?? "").trim() && (
                      <div className="bg-amber-50 p-4 rounded-xl border border-amber-100 flex gap-3">
                        <Info
                          className="text-amber-600 shrink-0"
                          size={20}
                        />
                        <p className="text-xs text-amber-800 leading-relaxed">
                          <strong>Atenção:</strong> O sistema não tem uma chave
                          partilhada configurada. <strong>Precisas</strong> de
                          inserir a tua própria Gemini API Key para usar a IA.
                        </p>
                      </div>
                    )}
                  {sharedGeminiConfigured === true && (
                    <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 flex gap-3">
                      <Info className="text-blue-600 shrink-0" size={20} />
                      <p className="text-xs text-blue-800 leading-relaxed">
                        <strong>Dica:</strong> Por omissão, o sistema usa uma
                        chave partilhada. Se encontrares erros de limite, insere
                        a tua própria <strong>Gemini API Key</strong> abaixo.
                      </p>
                    </div>
                  )}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      Chave Gemini{" "}
                      {sharedGeminiConfigured === true
                        ? "(opcional)"
                        : sharedGeminiConfigured === false
                          ? "(obrigatória)"
                          : ""}
                    </label>
                    <div className="relative">
                      <Key
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        size={18}
                      />
                      <Input
                        type="password"
                        placeholder={
                          config.api_key === "********"
                            ? "Chave guardada (escreve para alterar)"
                            : "A tua chave do Google AI Studio"
                        }
                        className="pl-10"
                        value={
                          config.api_key === "********" ? "" : config.api_key
                        }
                        onChange={(e) =>
                          setConfig({ ...config, api_key: e.target.value })
                        }
                      />
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Obtém a tua chave no{" "}
                      <a
                        href="https://aistudio.google.com/app/apikey"
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-600 underline"
                      >
                        Google AI Studio
                      </a>
                      .
                    </p>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      Modelo
                    </label>
                    <select
                      className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      value={config.model}
                      onChange={(e) =>
                        setConfig({ ...config, model: e.target.value })
                      }
                    >
                      {(models[config.provider] || []).map((model) => (
                        <option key={model} value={model}>
                          {model}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {["openai", "openrouter", "deepseek", "huggingface"].includes(
                config.provider
              ) && (
                <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      {config.provider === "openai"
                        ? "OpenAI API Key"
                        : config.provider === "openrouter"
                          ? "OpenRouter API Key"
                          : config.provider === "deepseek"
                            ? "DeepSeek API Key"
                            : "Hugging Face API Token"}
                    </label>
                    <div className="relative">
                      <Key
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        size={18}
                      />
                      <Input
                        type="password"
                        placeholder={
                          config.api_key === "********"
                            ? "Chave guardada (escreve para alterar)"
                            : config.provider === "huggingface"
                              ? "hf_..."
                              : "sk-..."
                        }
                        className="pl-10"
                        value={
                          config.api_key === "********" ? "" : config.api_key
                        }
                        onChange={(e) =>
                          setConfig({ ...config, api_key: e.target.value })
                        }
                      />
                    </div>
                    <p className="text-[10px] text-slate-500">
                      A tua chave é encriptada e nunca fica exposta.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      Modelo
                    </label>
                    <select
                      className="flex h-10 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      value={config.model}
                      onChange={(e) =>
                        setConfig({ ...config, model: e.target.value })
                      }
                    >
                      {(models[config.provider] || []).map((model) => (
                        <option key={model} value={model}>
                          {model}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {config.provider === "custom" && (
                <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      Endpoint URL
                    </label>
                    <div className="relative">
                      <Globe
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        size={18}
                      />
                      <Input
                        placeholder="https://a-tua-api.com/v1/chat/completions"
                        className="pl-10"
                        value={config.api_url}
                        onChange={(e) =>
                          setConfig({ ...config, api_url: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      Modelo (opcional para algumas APIs)
                    </label>
                    <div className="relative">
                      <Bot
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        size={18}
                      />
                      <Input
                        placeholder="ex: mistral-tiny, gpt-4o, etc."
                        className="pl-10"
                        value={config.model}
                        onChange={(e) =>
                          setConfig({ ...config, model: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">
                      API Key (opcional)
                    </label>
                    <div className="relative">
                      <Key
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        size={18}
                      />
                      <Input
                        type="password"
                        placeholder={
                          config.api_key === "********"
                            ? "Chave guardada (escreve para alterar)"
                            : "A tua chave de acesso"
                        }
                        className="pl-10"
                        value={
                          config.api_key === "********" ? "" : config.api_key
                        }
                        onChange={(e) =>
                          setConfig({ ...config, api_key: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-emerald-100 bg-emerald-50/30">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Zap className="text-emerald-600" size={20} />
                Testar ligação e resposta
              </CardTitle>
              <CardDescription>
                Envia uma mensagem de teste para confirmar que o teu agente
                responde corretamente.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  placeholder="Escreve uma mensagem de teste..."
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleTest()}
                />
                <Button
                  className="shrink-0"
                  onClick={handleTest}
                  disabled={testing || !config.id}
                >
                  {testing ? "A testar..." : "Testar agora"}
                </Button>
              </div>

              {testResponse && (
                <div className="p-4 rounded-xl bg-white border border-emerald-100 animate-in fade-in slide-in-from-top-2">
                  <p className="text-[10px] font-bold text-emerald-600 uppercase mb-1">
                    Resposta do Agente:
                  </p>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {testResponse}
                  </p>
                </div>
              )}

              {!config.id && (
                <p className="text-xs text-amber-600 flex items-center gap-1">
                  <AlertCircle size={14} />
                  Guarda as configurações antes de testar.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Rodapé consistente com margem para não sobrepor o botão flutuante do Copilot */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:pr-4">
        <p className="text-xs text-slate-500">
          As alterações só entram em vigor depois de guardares.
        </p>
        <Button
          size="lg"
          className="gap-2 px-6 w-full sm:w-auto"
          onClick={handleSave}
          disabled={saving}
        >
          <Save size={18} />
          {saving ? "A guardar..." : "Guardar configurações"}
        </Button>
      </div>
    </div>
  );
}
