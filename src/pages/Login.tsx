import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Zap, LogIn, UserPlus, Mail, Lock, User, Eye, EyeOff, ArrowLeft, Sparkles, CheckCircle2, RefreshCw } from "lucide-react";
import { supabase, supabaseConfigured } from "../supabase";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { apiFetch } from "../lib/api";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import AgentXLogo from "../components/AgentXLogo";

export default function Login() {
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "verify_sent" | "forgot_sent">("login");
  const isRegistering = mode === "register";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [verifiedBanner, setVerifiedBanner] = useState(false);
  const [resending, setResending] = useState(false);
  const verifiedOnce = useRef(false);

  useEffect(() => {
    const tokenHash = searchParams.get("token_hash");
    const type = searchParams.get("type");
    if (tokenHash && type === "signup") {
      if (verifiedOnce.current) return;
      verifiedOnce.current = true;
      setLoading(true);
      supabase.auth
        .verifyOtp({ token_hash: tokenHash, type: "signup" })
        .then(({ error: verifyErr }) => {
          if (verifyErr) {
            setError("Este link de confirmação expirou ou já foi utilizado.");
          } else {
            setVerifiedBanner(true);
            setError(null);
            window.history.replaceState({}, document.title, window.location.pathname + "?verified=1");
            toast.success("Email confirmado com sucesso! Já podes usar a tua conta.");
          }
        })
        .finally(() => setLoading(false));
      return;
    }
    if (searchParams.get("verified") === "1") {
      setVerifiedBanner(true);
      toast.success("Email confirmado com sucesso! Já podes iniciar sessão.");
    }
  }, [searchParams]);

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    if (!email.trim() || !email.includes("@")) {
      setError("Indica um endereço de email válido.");
      return;
    }
    setLoading(true);
    try {
      await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        authenticate: false,
        timeout: 15_000,
        body: JSON.stringify({ email: email.trim() }),
      });
      setMode("forgot_sent");
    } catch (err: any) {
      setError(err?.message || "Não foi possível enviar o email de recuperação.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (resending || !email.trim()) return;
    setResending(true);
    try {
      await apiFetch("/api/auth/resend-verification", {
        method: "POST",
        authenticate: false,
        timeout: 15_000,
        body: JSON.stringify({ email: email.trim(), password }),
      });
      toast.success("Reenviámos o email de confirmação. Verifica a caixa de entrada e o spam.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível reenviar o email agora.");
    } finally {
      setResending(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);

    if (!supabaseConfigured) {
      setError("O AgentX ainda não tem uma ligação válida ao serviço de autenticação.");
      return;
    }

    // Basic Validation
    if (!email || !password) {
      setError("Por favor, preenche todos os campos.");
      return;
    }
    if (isRegistering && !name.trim()) {
      setError("Por favor, indica o teu nome.");
      return;
    }
    if (password.length < 6) {
      setError("A palavra-passe deve ter pelo menos 6 caracteres.");
      return;
    }
    if (isRegistering && password !== confirmPassword) {
      setError("As palavras-passe não coincidem.");
      return;
    }

    setLoading(true);
    try {
      if (isRegistering) {
        const res = await apiFetch("/api/auth/register", {
          method: "POST",
          authenticate: false,
          timeout: 15_000,
          body: JSON.stringify({ email: email.trim(), password, name: name.trim() }),
        });
        if (res?.requiresEmailConfirmation) {
          setMode("verify_sent");
          toast.success("Conta criada! Confirma o teu email para ativar o acesso.");
          return;
        }
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError?.code === "email_not_confirmed" || /email not confirmed/i.test(signInError?.message || "")) {
        setError("O teu email ainda não foi confirmado. Abre o link que enviámos para a tua caixa de entrada (ou spam).");
        return;
      }
      if (signInError?.code === "invalid_credentials" || signInError?.message === "Invalid login credentials") {
        throw new Error("E-mail ou palavra-passe incorretos.");
      }
      if (signInError) throw signInError;

      toast.success(isRegistering ? "Conta criada com sucesso!" : "Sessão iniciada.");
    } catch (err: any) {
      const raw = String(err?.message || err || "");
      const lower = raw.toLowerCase();
      if (
        err?.name === "AuthRetryableFetchError" ||
        lower.includes("failed to fetch") ||
        lower.includes("networkerror") ||
        lower.includes("network request failed") ||
        lower.includes("load failed")
      ) {
        setError("Não foi possível contactar o serviço de autenticação. Tenta novamente em instantes.");
      } else {
        setError(raw || "Falha na autenticação. Tenta novamente.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex flex-col lg:flex-row overflow-x-hidden">
      {/* Left Side - Visual/Branding */}
      <div className="hidden lg:flex lg:w-1/2 lg:flex-col relative bg-white justify-between p-10 xl:p-12 overflow-hidden border-r border-slate-200">
        <div className="absolute top-0 left-0 w-full h-full opacity-10">
          <div className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] bg-emerald-500 blur-[120px] rounded-full"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-blue-500 blur-[120px] rounded-full"></div>
        </div>
        
        <motion.div 
          initial={{ y: 8 }}
          animate={{ y: 0 }}
          transition={{ duration: 0.25 }}
          className="relative z-10 my-auto space-y-6 xl:space-y-8 max-w-lg"
        >
          <Link to="/" className="flex items-center gap-4 group mb-6 xl:mb-10">
            <AgentXLogo size="lg" />
          </Link>
          
          <h2 className="text-6xl font-black uppercase italic tracking-tighter leading-none text-slate-900">
            Domina o <br />
            <span className="text-emerald-600 text-7xl">WhatsApp</span> <br />
            em Moçambique.
          </h2>
          
          <p className="text-xl text-slate-600 font-medium leading-relaxed">
            A plataforma definitiva para automação, CRM e Inteligência Artificial. Feita para empresas moçambicanas que não aceitam limites.
          </p>

          <div className="grid grid-cols-2 gap-6 pt-8">
            <div className="p-6 bg-slate-50 rounded-2xl border border-slate-200 backdrop-blur-sm">
              <Sparkles className="w-6 h-6 text-emerald-600 mb-3" />
              <p className="text-sm font-bold uppercase tracking-widest text-slate-400">IA Nativa</p>
            </div>
            <div className="p-6 bg-slate-50 rounded-2xl border border-slate-200 backdrop-blur-sm">
              <Zap className="w-6 h-6 text-blue-600 mb-3" />
              <p className="text-sm font-bold uppercase tracking-widest text-slate-400">Ultra Rápido</p>
            </div>
          </div>

          {/* Benefits List */}
          <div className="space-y-3 pt-8 border-t border-slate-200">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <span className="text-sm text-slate-600 font-medium">Acesso imediato ao Plano Free</span>
            </div>
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <span className="text-sm text-slate-600 font-medium">Sem cartão de crédito necessário</span>
            </div>
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              <span className="text-sm text-slate-600 font-medium">Upgrade quando estiveres pronto</span>
            </div>
          </div>
        </motion.div>

        {/* Decorative elements */}
        <div className="relative z-10 pt-10 text-[10px] uppercase tracking-[0.5em] text-slate-300 font-black italic">
          AgentX · CRM para WhatsApp
        </div>
      </div>

      {/* Right Side - Form */}
      <div className="flex-1 flex flex-col bg-slate-50 relative">
        <div className="lg:hidden p-6">
          <Link to="/" className="flex items-center gap-3">
            <AgentXLogo size="md" />
          </Link>
        </div>

        <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md space-y-8"
          >
            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl font-black uppercase italic tracking-tighter text-slate-900">
                {mode === "register"
                  ? "Criar Conta"
                  : mode === "forgot"
                    ? "Recuperar Acesso"
                    : mode === "verify_sent"
                      ? "Verifica o teu email"
                      : mode === "forgot_sent"
                        ? "Email enviado"
                        : "Bem-vindo de volta"}
              </h1>
              <p className="text-sm sm:text-base text-slate-500 font-medium">
                {mode === "register"
                  ? "Começa a tua jornada de automação agora. Plano Free incluído!"
                  : mode === "forgot"
                    ? "Indica o teu email e enviamos-te um link seguro para criar uma nova palavra-passe."
                    : mode === "verify_sent"
                      ? `Enviámos um link de confirmação para ${email}.`
                      : mode === "forgot_sent"
                        ? `Se ${email} estiver registado, vais receber um link de recuperação dentro de instantes.`
                        : "Acede à tua conta para gerir o teu negócio."}
              </p>
            </div>

            {verifiedBanner && mode === "login" && (
              <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-sm font-semibold border border-emerald-200 flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                Email confirmado! Já podes iniciar sessão abaixo.
              </div>
            )}

            <AnimatePresence mode="wait">
              {mode === "verify_sent" ? (
                <motion.div
                  key="verify_sent"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 space-y-5 shadow-sm"
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Mail size={24} />
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Abre o email enviado por <strong>AgentX &lt;alertas@agentx.kazix.site&gt;</strong> e clica em <strong>Confirmar o meu email</strong>. Verifica também a pasta de spam ou promoções.
                  </p>
                  <Button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resending}
                    variant="outline"
                    className="w-full h-12 rounded-xl font-bold"
                  >
                    <RefreshCw className={`w-4 h-4 mr-2 ${resending ? "animate-spin" : ""}`} />
                    {resending ? "A reenviar..." : "Reenviar email de confirmação"}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode("login");
                    }}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white h-12 rounded-xl font-bold"
                  >
                    Ir para iniciar sessão
                  </Button>
                </motion.div>
              ) : mode === "forgot_sent" ? (
                <motion.div
                  key="forgot_sent"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 space-y-5 shadow-sm"
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <CheckCircle2 size={24} />
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Abre a tua caixa de entrada (e o spam) e clica no link seguro do AgentX. O link é válido por <strong>1 hora</strong>.
                  </p>
                  <Button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode("login");
                    }}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white h-12 rounded-xl font-bold"
                  >
                    Voltar ao início de sessão
                  </Button>
                </motion.div>
              ) : mode === "forgot" ? (
                <motion.form
                  key="forgot"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  onSubmit={handleForgotPassword}
                  className="space-y-5"
                >
                  {error && (
                    <motion.div
                      role="alert"
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-4 rounded-xl bg-red-50 text-red-600 text-sm font-bold border border-red-100"
                    >
                      {error}
                    </motion.div>
                  )}

                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">E-mail</label>
                    <div className="relative">
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <input
                        type="email"
                        required
                        className="w-full bg-white border border-slate-200 rounded-2xl px-12 py-4 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                        placeholder="teu@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white h-14 text-base font-black uppercase tracking-widest rounded-2xl shadow-lg shadow-emerald-500/20"
                    disabled={loading}
                  >
                    {loading ? "A enviar..." : "Enviar link de recuperação"}
                  </Button>
                </motion.form>
              ) : (
              <motion.form 
                key={isRegistering ? "register" : "login"}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                onSubmit={handleAuth} 
                className="space-y-5"
              >
                {error && (
                    <motion.div
                      role="alert"
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-4 rounded-xl bg-red-50 text-red-600 text-sm font-bold border border-red-100"
                    >
                    {error}
                  </motion.div>
                )}

                {isRegistering && (
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">Nome Completo</label>
                    <div className="relative">
                      <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <input
                        type="text"
                        required
                        className="w-full bg-white border border-slate-200 rounded-2xl px-12 py-4 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                        placeholder="O teu nome"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">E-mail</label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <input
                      type="email"
                      required
                      className="w-full bg-white border border-slate-200 rounded-2xl px-12 py-4 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      placeholder="teu@email.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <div className="flex justify-between items-center ml-1">
                    <label className="text-xs font-black uppercase tracking-widest text-slate-400">Palavra-passe</label>
                    {!isRegistering && (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setMode("forgot");
                        }}
                        className="text-[10px] font-black uppercase tracking-widest text-emerald-600 hover:text-emerald-500"
                      >
                        Esqueceste-te?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      className="w-full bg-white border border-slate-200 rounded-2xl px-12 py-4 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                {isRegistering && (
                  <div className="space-y-2">
                    <label className="text-xs font-black uppercase tracking-widest text-slate-400 ml-1">
                      Confirmar Palavra-passe
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        className="w-full bg-white border border-slate-200 rounded-2xl px-12 py-4 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                        placeholder="••••••••"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <Button 
                  type="submit"
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white h-16 text-lg font-black uppercase tracking-widest rounded-2xl shadow-lg shadow-emerald-500/20 mt-4" 
                  disabled={loading}
                >
                  <span className="flex items-center justify-center gap-3">
                    {loading ? (
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white"></div>
                    ) : (
                      <>
                        {isRegistering ? <UserPlus size={20} /> : <LogIn size={20} />}
                        {isRegistering ? "CRIAR CONTA" : "ENTRAR AGORA"}
                      </>
                    )}
                  </span>
                </Button>
              </motion.form>
              )}
            </AnimatePresence>

            {(mode === "login" || mode === "register" || mode === "forgot") && (
              <div className="pt-4 text-center">
                <button 
                  type="button"
                  className="text-sm font-bold text-slate-500 hover:text-emerald-600 transition-colors uppercase tracking-widest"
                  onClick={() => {
                    setError(null);
                    setMode(mode === "register" || mode === "forgot" ? "login" : "register");
                  }}
                >
                  {mode === "forgot"
                    ? "Voltar ao início de sessão"
                    : mode === "register"
                      ? "Já tens uma conta? Entra aqui"
                      : "Não tens uma conta? Cria conta agora"}
                </button>
              </div>
            )}

            <div className="pt-8 flex items-center justify-center gap-6">
              <Link to="/" className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-400 hover:text-slate-600 flex items-center gap-2">
                <ArrowLeft size={12} /> Voltar ao início
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
