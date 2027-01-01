import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Key, Plus, Trash2, ShieldCheck, Zap, Building2, Check, Sparkles, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { supabase, getUserId, getUser } from "../supabase";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { cn } from "../lib/utils";
import { NicheReportsCard } from "../components/NicheReportsCard";
import { ReceiptSettingsCard } from "../components/ReceiptSettingsCard";
import { confirmAction } from "../components/ConfirmDialog";
import { apiFetch } from "../lib/api";
import { BusinessNiche, NICHE_CONFIGS, getStoredNiche, setStoredNiche, fetchBusinessProfile, saveBusinessProfile } from "../lib/niches";
import { WhatsAppOperatorCard } from "../components/WhatsAppOperatorCard";
import { CallAutoReplyCard } from "../components/CallAutoReplyCard";
import { PwaSettingsCard } from "../components/PwaSettingsCard";

const PLAN_LABELS: Record<string, string> = {
  free: "Gratuito",
  gratuito: "Gratuito",
  starter: "Essencial",
  essential: "Essencial",
  essencial: "Essencial",
  pro: "Crescimento",
  growth: "Crescimento",
  crescimento: "Crescimento",
  premium: "Pacote Coletivo",
  team: "Pacote Coletivo",
  coletivo: "Pacote Coletivo",
  enterprise: "Enterprise",
};

interface LicenseKey {
  id: string;
  code: string;
  duration_days: number;
  plan: string;
  is_used: boolean;
  used_by?: string;
}

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  plan: string;
  expires_at: string | null;
  created_at: string;
  phone?: string;
  admin_phones?: string;
}

export default function Settings() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isAdmin, setIsAdmin] = useState(false);
  const [keys, setKeys] = useState<LicenseKey[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const tabParam = searchParams.get("tab");
  const initialTab = tabParam === "niche" ? "niche" : tabParam === "company" ? "company" : "profile";
  const [activeTab, setActiveTab] = useState<"profile" | "company" | "niche" | "reports" | "keys" | "users" | "plans" | "settings">(initialTab);
  const [companyForm, setCompanyForm] = useState({
    name: "",
    description: "",
    business_hours: "",
    address: "",
    delivery_info: "",
    faq: "",
  });
  const [savingCompany, setSavingCompany] = useState(false);
  const [testingReport, setTestingReport] = useState(false);

  useEffect(() => {
    apiFetch("/api/company/profile")
      .then((res) => {
        if (!res?.success || !res.data) return;
        const s = res.data.settings || {};
        setCompanyForm({
          name: res.data.name || "",
          description: res.data.description || "",
          business_hours: s.business_hours || "",
          address: s.address || "",
          delivery_info: s.delivery_info || "",
          faq: s.faq || "",
        });
      })
      .catch(() => {});
  }, []);

  const handleSaveCompany = async () => {
    setSavingCompany(true);
    try {
      const res = await apiFetch("/api/company/profile", {
        method: "PUT",
        body: JSON.stringify({
          name: companyForm.name.trim() || "Minha Empresa",
          description: companyForm.description.trim(),
          settings: {
            business_hours: companyForm.business_hours.trim(),
            address: companyForm.address.trim(),
            delivery_info: companyForm.delivery_info.trim(),
            faq: companyForm.faq.trim(),
          },
        }),
      });
      if (res?.success) toast.success("Dados da empresa guardados!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao guardar dados da empresa.");
    } finally {
      setSavingCompany(false);
    }
  };

  const handleSendTestReport = async () => {
    setTestingReport(true);
    try {
      const res = await apiFetch("/api/analytics/niche/send-report", {
        method: "POST",
        body: JSON.stringify({ period: "day", niche: currentNiche }),
      });
      if (res?.success) toast.success("Relatório de teste enviado para o teu WhatsApp!");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar o relatório.");
    } finally {
      setTestingReport(false);
    }
  };
  const [currentNiche, setCurrentNiche] = useState<BusinessNiche>(getStoredNiche);
  const [isSavingNiche, setIsSavingNiche] = useState(false);
  const [timeZone, setTimeZone] = useState("Africa/Maputo");
  const [savingTimeZone, setSavingTimeZone] = useState(false);
  const [newKey, setNewKey] = useState({ duration: "30", plan: "growth" });
  const [plans, setPlans] = useState<any[]>([]);
  const [agentxPlan, setAgentxPlan] = useState<{ name: string; tier: string; monthly_price_mt: number | null } | null>(null);
  const [globalSettings, setGlobalSettings] = useState<any>({
    maintenance_mode: false,
    welcome_message: "",
    support_contact: ""
  });

  useEffect(() => {
    fetchBusinessProfile().then(profile => {
      if (profile?.type) {
        setCurrentNiche(profile.type);
        setTimeZone(profile.timezone);
      }
    });
  }, []);

  async function saveTimeZone(event: React.FormEvent) {
    event.preventDefault();
    const next = timeZone.trim();
    try {
      if (!next) throw new Error("Empty time zone");
      new Intl.DateTimeFormat("pt-MZ", { timeZone: next }).format();
    } catch {
      toast.error("Indica um fuso válido, por exemplo Africa/Maputo.");
      return;
    }
    setSavingTimeZone(true);
    try {
      if (!await saveBusinessProfile(currentNiche, undefined, next)) throw new Error("Profile write failed");
      setTimeZone(next);
      toast.success("Fuso do negócio guardado.");
    } catch {
      toast.error("Não foi possível guardar o fuso. Tenta novamente.");
    } finally {
      setSavingTimeZone(false);
    }
  }

  const handleSelectNiche = async (nKey: BusinessNiche) => {
    setIsSavingNiche(true);
    setCurrentNiche(nKey);
    const success = await saveBusinessProfile(nKey);
    setIsSavingNiche(false);
    if (success) {
      toast.success(`Modo alterado para: ${NICHE_CONFIGS[nKey].label}`);
    } else {
      toast.error("Falha ao salvar no servidor. Usando cache local.");
    }
  };

  const fetchPlans = async () => {
    try {
      const response = await apiFetch("/api/admin/plans");
      if (response.success) {
        setPlans(response.data);
      }
    } catch (err) {
      console.error("Error fetching plans:", err);
    }
  };

  const updatePlan = async (id: string, updates: any) => {
    try {
      const response = await apiFetch(`/api/admin/plans/${id}`, {
        method: "PUT",
        body: JSON.stringify(updates),
      });
      if (response.success) {
        toast.success("Plano atualizado com sucesso!");
        fetchPlans();
      } else {
        toast.error(response.error || "Erro ao atualizar plano");
      }
    } catch (err) {
      toast.error("Erro ao atualizar plano");
    }
  };
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (hash === "#whatsapp-comandos" && activeTab === "profile" && !pageLoading && profile?.id) {
      const section = document.getElementById("whatsapp-comandos");
      section?.scrollIntoView({ block: "start" });
      section?.focus({ preventScroll: true });
    }
  }, [hash, activeTab, pageLoading, profile?.id]);

  const fetchKeys = async () => {
    try {
      const response = await apiFetch("/api/admin/keys");
      if (response.success) {
        setKeys(response.data);
      }
    } catch (err) {
      console.error("Error fetching keys:", err);
    }
  };

  const fetchUsers = async () => {
    try {
      const response = await apiFetch("/api/admin/users");
      if (response.success) {
        setUsers(response.data);
      }
    } catch (err) {
      console.error("Error fetching users:", err);
    }
  };

  const fetchGlobalSettings = async () => {
    try {
      const response = await apiFetch("/api/admin/settings");
      if (response.success && response.data) {
        setGlobalSettings(response.data);
      }
    } catch (err) {
      console.error("Error fetching global settings:", err);
    }
  };

  const updateGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await apiFetch("/api/admin/settings", {
        method: "POST",
        body: JSON.stringify(globalSettings),
      });
      if (response.success) {
        toast.success("Configurações globais atualizadas!");
      } else {
        toast.error(response.error || "Erro ao atualizar configurações");
      }
    } catch (err) {
      toast.error("Erro ao atualizar configurações");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      setPageLoading(true);
      // Check if user is admin via backend
      const checkAdmin = async () => {
        try {
          apiFetch("/api/plans/me")
            .then((planRes) => {
              if (planRes?.success && planRes.data?.plan) {
                setAgentxPlan({
                  name: planRes.data.plan.name,
                  tier: planRes.data.tier,
                  monthly_price_mt: planRes.data.plan.monthly_price_mt ?? null,
                });
              }
            })
            .catch(() => {});
          const response = await apiFetch("/api/ai/subscription");
          if (response.success && response.data) {
            setProfile(response.data);
            if (response.data.role === "admin" || response.data.role === "superadmin") {
              setIsAdmin(true);
              await Promise.all([
                fetchKeys(),
                fetchUsers(),
                fetchPlans(),
                fetchGlobalSettings()
              ]);
            } else {
              setIsAdmin(false);
            }
          }
        } catch (err) {
          console.error("Error checking admin status:", err);
          setIsAdmin(false);
        } finally {
          setPageLoading(false);
        }
      };
      await checkAdmin();
    };

    init();
  }, []);

  useEffect(() => {
    // Real-time subscription for keys (only if admin)
    let keysSubscription: any;
    let usersSubscription: any;

    if (isAdmin) {
      keysSubscription = supabase
        .channel('public:license_keys')
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'license_keys'
        }, async () => {
          await fetchKeys();
        })
        .subscribe();

      usersSubscription = supabase
        .channel('public:users')
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'users'
        }, async () => {
          await fetchUsers();
        })
        .subscribe();
    }

    return () => {
      if (keysSubscription) supabase.removeChannel(keysSubscription);
      if (usersSubscription) supabase.removeChannel(usersSubscription);
    };
  }, [isAdmin]);

  const generateKey = async () => {
    setLoading(true);
    try {
      const code = Math.random().toString(36).substring(2, 10).toUpperCase() + "-" + 
                   Math.random().toString(36).substring(2, 10).toUpperCase();
      
      const response = await apiFetch("/api/admin/keys", {
        method: "POST",
        body: JSON.stringify({
          code,
          duration_days: parseInt(newKey.duration),
          plan: newKey.plan
        }),
      });

      // apiFetch already throws on !response.ok, but we check success just in case
      if (!response.success) {
        throw new Error(response.error || "Erro desconhecido ao gerar senha.");
      }
      
      await fetchKeys();
      toast.success("Senha gerada com sucesso!");
    } catch (err: any) {
      console.error("Error generating key:", err);
      toast.error(err.message || "Erro ao gerar senha.");
    } finally {
      setLoading(false);
    }
  };

  const deleteKey = async (id: string) => {
    try {
      const response = await apiFetch(`/api/admin/keys/${id}`, {
        method: "DELETE"
      });
      
      if (!response.success) {
        throw new Error(response.error || "Erro ao apagar senha.");
      }
      
      setKeys(prev => prev.filter(k => k.id !== id));
      toast.success("Senha apagada com sucesso!");
    } catch (err: any) {
      console.error("Error deleting key:", err);
      toast.error(err.message || "Erro ao apagar senha.");
    }
  };

  const deleteUser = async (id: string) => {
    try {
      const response = await apiFetch(`/api/admin/users/${id}`, {
        method: "DELETE"
      });
      
      if (!response.success) {
        throw new Error(response.error || "Erro ao apagar usuário.");
      }
      
      setUsers(prev => prev.filter(u => u.id !== id));
      toast.success("Usuário apagado com sucesso!");
    } catch (err: any) {
      console.error("Error deleting user:", err);
      toast.error(err.message || "Erro ao apagar usuário.");
    }
  };

  const updateUserRole = async (id: string, role: string) => {
    try {
      const response = await apiFetch(`/api/admin/users/${id}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      
      if (!response.success) {
        throw new Error(response.error || "Erro ao atualizar cargo.");
      }
      
      setUsers(prev => prev.map(u => u.id === id ? { ...u, role } : u));
      toast.success("Cargo atualizado com sucesso!");
    } catch (err: any) {
      console.error("Error updating user role:", err);
      toast.error(err.message || "Erro ao atualizar cargo.");
    }
  };

  const updateUserSubscription = async (id: string, plan: string, expires_at: string | null) => {
    try {
      const response = await apiFetch(`/api/admin/users/${id}/subscription`, {
        method: "PATCH",
        body: JSON.stringify({ plan, expires_at }),
      });
      
      if (!response.success) {
        throw new Error(response.error || "Erro ao atualizar subscrição.");
      }
      
      setUsers(prev => prev.map(u => u.id === id ? { ...u, plan, expires_at } : u));
      toast.success("Subscrição atualizada com sucesso!");
    } catch (err: any) {
      console.error("Error updating user subscription:", err);
      toast.error(err.message || "Erro ao atualizar subscrição.");
    }
  };

  const updateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setLoading(true);
    try {
      // Update via backend to avoid RLS issues
      const response = await apiFetch("/api/ai/profile", {
        method: "POST",
        body: JSON.stringify({ 
          name: profile.name,
          phone: profile.phone || "",
          admin_phones: profile.admin_phones || ""
        })
      });
      
      if (!response.success) throw new Error(response.error || "Erro ao atualizar perfil.");
      
      // Also update auth metadata for consistency
      await supabase.auth.updateUser({
        data: { full_name: profile.name }
      });
      
      toast.success("Perfil atualizado com sucesso!");
    } catch (err: any) {
      console.error("Error updating profile:", err);
      toast.error(err.message || "Erro ao atualizar perfil.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetStats = async () => {
    if (!(await confirmAction({
      title: "Zerar estatísticas?",
      description: "ATENÇÃO: Isto vai apagar permanentemente o teu histórico de mensagens, leads e atividades. Esta ação não pode ser revertida.",
      confirmLabel: "Zerar tudo",
      variant: "danger",
    }))) return;
    setLoading(true);
    try {
      const userId = await getUserId();
      if (!userId) return;
      await Promise.all([
        supabase.from("messages").delete().eq("user_id", userId),
        supabase.from("leads").delete().eq("user_id", userId),
        supabase.from("agent_logs").delete().eq("user_id", userId),
        supabase.from("logs").delete().eq("user_id", userId)
      ]);
      toast.success("Estatísticas e histórico zerados com sucesso!");
    } catch (err: any) {
      toast.error("Erro ao zerar estatísticas.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {pageLoading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>
        </div>
      ) : (
        <>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1 p-1 bg-white border border-slate-200 rounded-2xl w-full lg:w-fit shadow-xs">
              <Button 
                variant={activeTab === "profile" ? "primary" : "ghost"} 
                onClick={() => { setActiveTab("profile"); setSearchParams({ tab: "profile" }); }}
                className="h-8 text-xs whitespace-nowrap shrink-0 rounded-xl"
              >
                Meu Perfil
              </Button>
              <Button 
                variant={activeTab === "company" ? "primary" : "ghost"} 
                onClick={() => { setActiveTab("company"); setSearchParams({ tab: "company" }); }}
                className="h-8 text-xs whitespace-nowrap shrink-0 rounded-xl"
              >
                Negócio
              </Button>
              <Button 
                variant={activeTab === "niche" ? "primary" : "ghost"} 
                onClick={() => { setActiveTab("niche"); setSearchParams({ tab: "niche" }); }}
                className="h-8 text-xs whitespace-nowrap shrink-0 rounded-xl gap-1.5"
              >
                <Building2 size={13} />
                Modo do Negócio
              </Button>
              <Button 
                variant={activeTab === "reports" ? "primary" : "ghost"} 
                onClick={() => { setActiveTab("reports"); setSearchParams({ tab: "reports" }); }}
                className="h-8 text-xs whitespace-nowrap shrink-0 rounded-xl"
              >
                Notificações & Relatórios
              </Button>
            </div>
            {isAdmin && (
              <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1 p-1 bg-slate-900/5 border border-slate-200 rounded-2xl w-full lg:w-fit">
                <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                  Admin
                </span>
                <Button 
                  variant={activeTab === "keys" ? "primary" : "ghost"} 
                  onClick={() => { setActiveTab("keys"); setSearchParams({ tab: "keys" }); }}
                  className="h-8 text-xs whitespace-nowrap shrink-0 rounded-xl"
                >
                  Chaves de Acesso
                </Button>
                <Button 
                  variant={activeTab === "users" ? "primary" : "ghost"} 
                  onClick={() => { setActiveTab("users"); setSearchParams({ tab: "users" }); }}
                  className="h-8 text-xs whitespace-nowrap shrink-0 rounded-xl"
                >
                  Utilizadores
                </Button>
                <Button 
                  variant={activeTab === "settings" ? "primary" : "ghost"} 
                  onClick={() => { setActiveTab("settings"); setSearchParams({ tab: "settings" }); }}
                  className="h-8 text-xs whitespace-nowrap shrink-0 rounded-xl"
                >
                  Config. Globais
                </Button>
              </div>
            )}
          </div>

          {activeTab === "profile" ? (
            profile ? (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle>Configurações de Perfil</CardTitle>
                    <CardDescription>Gere as tuas informações pessoais.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={updateProfile} className="space-y-4">
                      <div className="space-y-2">
                        <label className="text-sm font-medium">Nome Completo</label>
                        <Input 
                          value={profile.name || ""}
                          onChange={e => setProfile({...profile, name: e.target.value})}
                          placeholder="Seu Nome"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-medium">E-mail</label>
                        <Input 
                          value={profile.email || ""}
                          disabled
                          className="bg-slate-50"
                        />
                        <p className="text-[10px] text-slate-500">O e-mail não pode ser alterado.</p>
                      </div>

                      <section id="whatsapp-comandos" aria-labelledby="whatsapp-comandos-title" tabIndex={-1}
                        className="scroll-mt-4 space-y-4 border-t border-slate-100 pt-4 focus:outline-none">
                        <h2 id="whatsapp-comandos-title" className="font-semibold text-slate-900">Comandos e avisos pelo WhatsApp</h2>
                        <div className="space-y-1.5">
                          <label htmlFor="whatsapp-admin-phone" className="text-sm font-medium text-slate-900">Número WhatsApp do administrador</label>
                          <Input id="whatsapp-admin-phone" type="tel" aria-describedby="whatsapp-admin-phone-help"
                            value={profile.phone || ""} onChange={e => setProfile({ ...profile, phone: e.target.value })}
                            placeholder="+258 84 123 4567" />
                          <p id="whatsapp-admin-phone-help" className="text-xs text-slate-600">Indica um número com indicativo do país para enviar comandos ao AgentX e receber avisos de atendimento humano.</p>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="whatsapp-admin-phones" className="text-sm font-medium text-slate-900">Números adicionais autorizados <span className="font-normal text-slate-500">(opcional)</span></label>
                          <Input id="whatsapp-admin-phones" aria-describedby="whatsapp-admin-phones-help"
                            value={profile.admin_phones || ""} onChange={e => setProfile({ ...profile, admin_phones: e.target.value })}
                            placeholder="+258 85 123 4567, +258 86 123 4567" />
                          <p id="whatsapp-admin-phones-help" className="text-xs text-slate-600">Separa os números por vírgula e inclui o indicativo do país em cada um. Se o número principal não puder ser usado para um aviso de atendimento, o AgentX tenta o primeiro número adicional elegível.</p>
                        </div>
                        <div className="space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3 text-sm text-slate-700">
                          <p>Depois de guardar, abre no teu WhatsApp uma conversa individual com o número ligado ao AgentX e envia <code className="font-semibold text-emerald-900">/agentx</code>.</p>
                          <p>Em Vendedor, o campo <strong>WhatsApp para avisos</strong> recebe notificações de pagamento. A aprovação é feita no painel.</p>
                          <div className="flex flex-wrap gap-x-4 gap-y-2">
                            <Link to="/docs#whatsapp-commands" className="font-semibold text-emerald-800 underline underline-offset-2">Ver comandos e exemplos</Link>
                            <Link to="/docs#messages-inbox" className="font-semibold text-emerald-800 underline underline-offset-2">Como assumir uma conversa</Link>
                          </div>
                        </div>
                      </section>

                      <Button type="submit" disabled={loading}>
                        {loading ? "A guardar…" : "Guardar alterações"}
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Zap className="text-amber-500" />
                      Minha Subscrição
                    </CardTitle>
                    <CardDescription>Detalhes do seu plano atual.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {(() => {
                      const isAdminRole = profile.role === "admin" || profile.role === "superadmin";
                      const rawPlanKey = String(profile.plan || "").trim().toLowerCase();
                      const isFreePlan = !isAdminRole && (rawPlanKey === "" || rawPlanKey === "free" || rawPlanKey === "gratuito");
                      const expMs = profile.expires_at ? new Date(profile.expires_at).getTime() : NaN;
                      const isExpired = !isAdminRole && !isFreePlan && Number.isFinite(expMs) && expMs < Date.now();
                      const effectivePlanName =
                        agentxPlan?.name ||
                        (isAdminRole ? "Enterprise" : PLAN_LABELS[rawPlanKey] || profile.plan || "Gratuito");
                      const daysLeft = Number.isFinite(expMs)
                        ? Math.max(0, Math.ceil((expMs - Date.now()) / (1000 * 60 * 60 * 24)))
                        : null;

                      return (
                        <>
                          <div className="space-y-1">
                            <p className="text-xs font-bold uppercase text-slate-500">Plano Atual</p>
                            <div
                              className={cn(
                                "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase",
                                isAdminRole
                                  ? "bg-emerald-100 text-emerald-700"
                                  : isExpired
                                    ? "bg-rose-100 text-rose-700"
                                    : isFreePlan
                                      ? "bg-slate-100 text-slate-700"
                                      : "bg-amber-100 text-amber-700"
                              )}
                            >
                              {effectivePlanName}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <p className="text-xs font-bold uppercase text-slate-500">Status</p>
                            <p className="text-sm font-medium">
                              {isAdminRole ? (
                                <span className="text-emerald-600">Ativo (Administrador)</span>
                              ) : isExpired ? (
                                <span className="text-rose-600">Expirado</span>
                              ) : isFreePlan ? (
                                <span className="text-slate-600">Ativo (Plano Gratuito)</span>
                              ) : (
                                <span className="text-emerald-600">Ativo</span>
                              )}
                            </p>
                          </div>

                          <div className="space-y-1">
                            <p className="text-xs font-bold uppercase text-slate-500">Data de Expiração</p>
                            <p className="text-sm font-medium text-slate-900">
                              {isAdminRole || isFreePlan
                                ? "Perpétuo"
                                : profile.expires_at
                                  ? new Date(profile.expires_at).toLocaleDateString("pt-MZ", {
                                      day: "2-digit",
                                      month: "2-digit",
                                      year: "numeric",
                                    })
                                  : "N/A"}
                            </p>
                            {!isAdminRole && !isFreePlan && daysLeft !== null && (
                              <p className={cn("text-[10px]", isExpired ? "text-rose-600 font-semibold" : "text-slate-500")}>
                                {isExpired ? "Plano expirado — renova para reativar" : `${daysLeft} dias restantes`}
                              </p>
                            )}
                          </div>

                          <div className="space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/70 p-3">
                            <p className="text-[11px] font-bold uppercase text-emerald-800">AgentX 2.0</p>
                            <p className="text-sm font-semibold text-slate-900">
                              {isExpired
                                ? `O teu plano ${effectivePlanName} expirou.`
                                : `Estás no plano ${effectivePlanName}.`}
                            </p>
                      <div className="flex flex-col gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full justify-between border-emerald-200 text-emerald-800 hover:bg-emerald-100/70"
                          onClick={() => navigate("/plans")}
                        >
                          <span>Ver planos e limites</span>
                          <ArrowRight size={14} />
                        </Button>
                        {isAdmin && (
                          <Button
                            type="button"
                            className="w-full justify-between"
                            onClick={() => navigate("/admin/plans")}
                          >
                            <span>Editar catálogo de planos</span>
                            <ArrowRight size={14} />
                          </Button>
                        )}
                      </div>
                    </div>
                        </>
                      );
                    })()}
                
                <div className="pt-6 border-t border-slate-100">
                  <div className="space-y-1 mb-4">
                    <p className="text-xs font-bold uppercase text-red-500 flex items-center gap-1">
                      <Trash2 size={14} /> Zona de Perigo
                    </p>
                    <p className="text-[10px] text-slate-500">Zerar todas as estatísticas e histórico do dashboard.</p>
                  </div>
                  <Button 
                    type="button"
                    variant="outline" 
                    className="w-full border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                    onClick={handleResetStats}
                    disabled={loading}
                  >
                    {loading ? "A reiniciar..." : "Reiniciar Estatísticas"}
                  </Button>
                </div>
                  </CardContent>
                </Card>
                <div className="lg:col-span-3 space-y-6">
                  {/* Atalhos rápidos + Alertas e Relatórios */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                      <h3 className="text-sm font-bold text-slate-900">Atalhos rápidos de configuração</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => navigate("/seller")} className="justify-between text-xs">
                          <span>Pagamentos</span><ArrowRight size={13} />
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => navigate("/connectors")} className="justify-between text-xs">
                          <span>Webhooks</span><ArrowRight size={13} />
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => navigate("/plans")} className="justify-between text-xs">
                          <span>Planos</span><ArrowRight size={13} />
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">Alertas e Relatório Diário</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Configura horários, canal e envia testes na aba <strong>Notificações &amp; Relatórios</strong>.
                        </p>
                      </div>
                      <Button type="button" variant="outline" size="sm" onClick={() => { setActiveTab("reports"); setSearchParams({ tab: "reports" }); }} className="text-xs shrink-0 self-start sm:self-center">
                        Abrir Relatórios
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
                    <CallAutoReplyCard />
                    <PwaSettingsCard />
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-12">
                <p className="text-slate-500">Não foi possível carregar o perfil. Tente recarregar a página.</p>
                <Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>
                  Recarregar
                </Button>
              </div>
            )
          ) : activeTab === "company" ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Perfil do Negócio</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Fonte única para o Agente IA, Recibos PDF e AgentX Pages (nome, morada, logótipo e WhatsApp comercial).
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Nome da empresa</label>
                    <Input value={companyForm.name} onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })} placeholder="Ex: Loja Kazix" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Horário de atendimento</label>
                    <Input value={companyForm.business_hours} onChange={(e) => setCompanyForm({ ...companyForm, business_hours: e.target.value })} placeholder="Ex: Seg–Sáb 08:00–18:00" />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-700">Localização / Morada</label>
                    <Input value={companyForm.address} onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })} placeholder="Ex: Av. Julius Nyerere, Maputo" />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-700">Política de entregas</label>
                    <Input value={companyForm.delivery_info} onChange={(e) => setCompanyForm({ ...companyForm, delivery_info: e.target.value })} placeholder="Ex: Entregas em Maputo e Matola em 24h" />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-700">Sobre o negócio</label>
                    <textarea
                      rows={2}
                      className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      value={companyForm.description}
                      onChange={(e) => setCompanyForm({ ...companyForm, description: e.target.value })}
                      placeholder="Resume em 1–2 frases o que a tua empresa vende ou faz..."
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-700">Perguntas frequentes (FAQ)</label>
                    <textarea
                      rows={3}
                      className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      value={companyForm.faq}
                      onChange={(e) => setCompanyForm({ ...companyForm, faq: e.target.value })}
                      placeholder="Ex: Aceitam pagamento na entrega? Têm garantia de 3 meses?"
                    />
                  </div>
                </div>
                <Button onClick={() => void handleSaveCompany()} disabled={savingCompany}>
                  {savingCompany ? "A guardar..." : "Guardar alterações"}
                </Button>
              </div>
              <div className="lg:col-span-5">
                <ReceiptSettingsCard />
              </div>
            </div>
          ) : activeTab === "reports" ? (
            <NicheReportsCard />
          ) : activeTab === "niche" ? (
            <div className="space-y-6">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <div className="h-8 w-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                    <Building2 size={16} />
                  </div>
                  <h2 className="text-xl font-black text-slate-900 tracking-tight">Segmento & Modo do Negócio</h2>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 max-w-2xl">
                  O perfil do negócio sugere um percurso na página Início. A função e as instruções do agente são configuradas em Agente IA.
                </p>
              </div>

              <form onSubmit={saveTimeZone} className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:flex sm:items-end">
                <label className="grid flex-1 gap-1 text-sm font-semibold">Fuso horário do negócio
                  <input value={timeZone} onChange={(event) => setTimeZone(event.target.value)}
                    list="agentx-time-zones" required maxLength={100}
                    className="h-10 rounded-xl border border-slate-300 px-3 font-normal" />
                  <datalist id="agentx-time-zones">
                    {[...new Set(["Africa/Maputo", "Africa/Johannesburg", "Africa/Luanda", Intl.DateTimeFormat().resolvedOptions().timeZone])].map((zone) =>
                      <option value={zone} key={zone} />
                    )}
                  </datalist>
                  <span className="text-xs font-normal text-slate-600">Usado na agenda e nos lembretes.</span>
                </label>
                <Button type="submit" disabled={savingTimeZone || isSavingNiche}>
                  {savingTimeZone ? "A guardar…" : "Guardar fuso"}
                </Button>
              </form>

              {/* 4 Niche Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(Object.keys(NICHE_CONFIGS) as BusinessNiche[]).map((nKey) => {
                  const cfg = NICHE_CONFIGS[nKey];
                  const Icon = cfg.icon;
                  const isSelected = currentNiche === nKey;

                  return (
                    <div
                      key={nKey}
                      onClick={() => handleSelectNiche(nKey)}
                      className={cn(
                        "relative p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between group text-left",
                        isSelected
                          ? "bg-emerald-50/40 border-emerald-500 shadow-md shadow-emerald-500/10 ring-2 ring-emerald-500/20"
                          : "bg-white border-slate-200/80 hover:border-slate-300 hover:shadow-sm"
                      )}
                    >
                      <div className="space-y-3.5">
                        {/* Top Row: Icon, Titles and Radio Indicator */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className={cn(
                              "h-12 w-12 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-105 shadow-xs shrink-0",
                              isSelected ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
                            )}>
                              <Icon size={22} />
                            </div>
                            <div>
                              <h3 className="text-base font-black text-slate-900">{cfg.label}</h3>
                              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                                {cfg.badge}
                              </span>
                            </div>
                          </div>

                          <div className={cn(
                            "h-6 w-6 rounded-full flex items-center justify-center transition-all shrink-0",
                            isSelected
                              ? "bg-emerald-600 text-white shadow-xs"
                              : "border-2 border-slate-300 group-hover:border-slate-400"
                          )}>
                            {isSelected && <Check size={14} strokeWidth={3} />}
                          </div>
                        </div>

                        {/* Tagline & Description */}
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-slate-700">{cfg.tagline}</p>
                          <p className="text-[11px] text-slate-500 leading-relaxed">{cfg.description}</p>
                        </div>

                        {/* Features Badges */}
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {cfg.features.map((feat, idx) => (
                            <span
                              key={idx}
                              className={cn(
                                "text-[10px] font-bold px-2 py-0.5 rounded-lg border",
                                isSelected
                                  ? "bg-white text-emerald-800 border-emerald-200"
                                  : "bg-slate-50 text-slate-600 border-slate-200/80"
                              )}
                            >
                              {feat}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Bottom Status Button */}
                      <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[11px] text-slate-400 font-medium">
                          {isSelected ? "Modo ativo atualmente" : "Clique para ativar"}
                        </span>
                        <span className={cn(
                          "text-xs font-bold px-3 py-1 rounded-xl transition-all",
                          isSelected
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "bg-slate-100 text-slate-700 group-hover:bg-slate-200"
                        )}>
                          {isSelected ? "Ativo" : "Selecionar"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Active Mode Summary & Quick Action to Dashboard */}
              <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent rounded-2xl border border-emerald-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-black uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                    <Sparkles size={14} className="text-emerald-600" />
                    Modo Ativo: {NICHE_CONFIGS[currentNiche].label}
                  </p>
                  <p className="text-xs text-slate-600">
                    Abre a página Início para escolher a tarefa que queres realizar.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    onClick={() => navigate("/models")}
                    className="rounded-xl border-emerald-200 text-emerald-800 hover:bg-emerald-50 font-bold text-xs gap-2 h-10 px-4"
                  >
                    <span>Packs prontos</span>
                    <ArrowRight size={14} />
                  </Button>
                  <Button
                    onClick={() => navigate("/")}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs gap-2 h-10 px-4 shadow-sm shadow-emerald-600/20"
                  >
                    <span>Abrir Início</span>
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            </div>
          ) : activeTab === "keys" ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Key className="text-emerald-600" />
                Gerador de Chaves de Acesso
              </CardTitle>
              <CardDescription>
                Cria novas chaves de ativação para vender aos utilizadores.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="space-y-1.5 sm:col-span-4">
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Duração (Dias)</label>
                  <Input 
                    type="number" 
                    value={newKey.duration}
                    onChange={e => setNewKey({...newKey, duration: e.target.value})}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Plano</label>
                  <select 
                    className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    value={newKey.plan}
                    onChange={e => setNewKey({...newKey, plan: e.target.value})}
                  >
                    <option value="free">Gratuito</option>
                    <option value="essential">Essencial</option>
                    <option value="growth">Crescimento</option>
                    <option value="team">Pacote Coletivo</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <Button onClick={generateKey} disabled={loading} className="w-full gap-2 h-10">
                    <Plus size={16} />
                    Gerar Chave
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Chaves Geradas</CardTitle>
              <CardDescription>Lista de todas as chaves de acesso no sistema.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-sm text-left">
                  <thead className="text-xs text-slate-500 uppercase bg-slate-50">
                    <tr>
                      <th className="px-6 py-3">Senha</th>
                      <th className="px-6 py-3">Plano</th>
                      <th className="px-6 py-3">Duração</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {keys.map((key) => (
                      <tr key={key.id} className="hover:bg-slate-50/50">
                        <td className="px-6 py-4 font-mono font-bold text-emerald-600">{key.code}</td>
                        <td className="px-6 py-4">{PLAN_LABELS[String(key.plan || "").trim().toLowerCase()] || key.plan}</td>
                        <td className="px-6 py-4">{key.duration_days} dias</td>
                        <td className="px-6 py-4">
                          {key.is_used ? (
                            <span className="px-2 py-1 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold uppercase">Usado</span>
                          ) : (
                            <span className="px-2 py-1 rounded-full bg-emerald-100 text-emerald-600 text-[10px] font-bold uppercase">Disponível</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <button 
                            className="text-red-500 hover:text-red-600 hover:bg-red-50 p-2 rounded-md"
                            onClick={(e) => { e.stopPropagation(); deleteKey(key.id); }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      ) : activeTab === "users" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Utilizadores Registados</CardTitle>
            <CardDescription>Gere os utilizadores do sistema e os seus planos.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 uppercase bg-slate-50">
                  <tr>
                    <th className="px-6 py-3">Nome / Email</th>
                    <th className="px-6 py-3">Plano</th>
                    <th className="px-6 py-3">Expira em</th>
                    <th className="px-6 py-3">Cargo</th>
                    <th className="px-6 py-3">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => {
                    const daysLeft = user.expires_at 
                      ? Math.max(0, Math.ceil((new Date(user.expires_at).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)))
                      : 0;
                    
                    return (
                      <tr key={user.id} className="hover:bg-slate-50/50">
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <span className="font-bold text-slate-900">{user.name}</span>
                            <span className="text-xs text-slate-500">{user.email}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          {(() => {
                            const legacyMap: Record<string, string> = { free: "free", gratuito: "free", starter: "essential", essential: "essential", essencial: "essential", pro: "growth", growth: "growth", crescimento: "growth", premium: "team", team: "team", coletivo: "team", "pacote coletivo": "team", enterprise: "enterprise" };
                            const normalizedPlanValue = legacyMap[String(user.plan || "free").trim().toLowerCase()] || "free";
                            return (
                              <select
                                className="bg-transparent border-none text-xs font-bold uppercase focus:ring-0 cursor-pointer text-slate-700"
                                value={normalizedPlanValue}
                                onChange={(e) => updateUserSubscription(user.id, e.target.value, user.expires_at)}
                              >
                                <option value="free">Gratuito</option>
                                <option value="essential">Essencial</option>
                                <option value="growth">Crescimento</option>
                                <option value="team">Pacote Coletivo</option>
                                <option value="enterprise">Enterprise</option>
                              </select>
                            );
                          })()}
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-1">
                            {(user.role === "admin" || user.role === "superadmin" || user.plan === "Free") ? (
                              <span className="text-xs font-bold text-slate-500">Perpétuo</span>
                            ) : (
                              <>
                                {user.expires_at && (
                                  <span className="text-[11px] font-semibold text-slate-700">
                                    {new Date(user.expires_at).toLocaleDateString("pt-MZ", { day: "2-digit", month: "2-digit", year: "numeric" })}
                                  </span>
                                )}
                                <Input 
                                  type="date" lang="pt-MZ"
                                  className="h-7 text-[10px] w-32 p-1"
                                  value={user.expires_at ? new Date(user.expires_at).toISOString().split('T')[0] : ""}
                                  onChange={(e) => {
                                    const date = e.target.value ? new Date(e.target.value).toISOString() : null;
                                    updateUserSubscription(user.id, user.plan, date);
                                  }}
                                />
                                {user.expires_at && (
                                  <span className={cn(
                                    "text-[10px] font-bold",
                                    daysLeft > 0 ? "text-emerald-600" : "text-red-600"
                                  )}>
                                    {daysLeft > 0 ? `${daysLeft} dias restantes` : "Expirado"}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <select 
                            className="bg-transparent border-none text-xs font-bold uppercase focus:ring-0 cursor-pointer"
                            value={user.role}
                            onChange={(e) => updateUserRole(user.id, e.target.value)}
                          >
                            <option value="user">Utilizador</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="px-6 py-4">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            className="text-red-500 hover:text-red-600 hover:bg-red-50"
                            onClick={() => deleteUser(user.id)}
                          >
                            <Trash2 size={16} />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "plans" && isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="text-emerald-600" size={18} />
              Gerir o teu plano AgentX 2.0
            </CardTitle>
            <CardDescription>
              Os planos antigos foram substituídos pelo catálogo AgentX 2.0 sincronizado com o site e o painel.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase text-slate-500">Plano atual da tua conta</p>
              <p className="text-lg font-bold text-slate-900">
                {agentxPlan?.name || "Gratuito"}
              </p>
              <p className="text-xs text-slate-500">
                Podes consultar os limites do teu plano ou editar preços e funcionalidades do catálogo público.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => navigate("/plans")} className="gap-1.5">
                Ver planos <ArrowRight size={14} />
              </Button>
              <Button onClick={() => navigate("/admin/plans")} className="gap-1.5">
                Gerir catálogo <ArrowRight size={14} />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === "settings" && isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle>Configurações Globais do Sistema</CardTitle>
            <CardDescription>Gerencie as configurações gerais da plataforma.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={updateGlobalSettings} className="space-y-6">
              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="space-y-0.5">
                  <label className="text-sm font-bold text-slate-900">Modo de Manutenção</label>
                  <p className="text-xs text-slate-500">Impede que usuários não-admin acessem o sistema.</p>
                </div>
                <input 
                  type="checkbox" 
                  checked={globalSettings.maintenance_mode}
                  onChange={(e) => setGlobalSettings({...globalSettings, maintenance_mode: e.target.checked})}
                  className="w-5 h-5 text-emerald-600 rounded focus:ring-emerald-500"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-900">Mensagem de Boas-vindas</label>
                <textarea 
                  className="flex min-h-[100px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  placeholder="Mensagem exibida no dashboard para novos usuários..."
                  value={globalSettings.welcome_message || ""}
                  onChange={(e) => setGlobalSettings({...globalSettings, welcome_message: e.target.value})}
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-900">Contato de Suporte (WhatsApp)</label>
                <Input 
                  placeholder="Ex: 258840000000"
                  value={globalSettings.support_contact || ""}
                  onChange={(e) => setGlobalSettings({...globalSettings, support_contact: e.target.value})}
                />
              </div>

              <Button type="submit" disabled={loading} className="w-full">
                {loading ? "A guardar..." : "Guardar Configurações"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
      </>
      )}
    </div>
  );
}
