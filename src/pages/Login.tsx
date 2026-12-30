import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Zap,
  LogIn,
  UserPlus,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowLeft,
  Sparkles,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Bot,
  TrendingUp,
  ArrowRight,
  CheckCheck,
} from "lucide-react";
import { supabase, supabaseConfigured } from "../supabase";
import { Button } from "../components/ui/Button";
import { apiFetch } from "../lib/api";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import AgentXLogo from "../components/AgentXLogo";

type AuthMode = "login" | "register" | "forgot" | "verify_sent" | "forgot_sent";

const DEMO_CONVERSATION = [
  { id: 1, from: "client", text: "Olá! Têm iPhone 11 Pro?", time: "09:41" },
  { id: 2, from: "ai", text: "Olá! Sim, temos iPhone 11 Pro 256GB por 15 000 MT (3 em stock). Queres reservar?", time: "09:41" },
  { id: 3, from: "client", text: "Quero 1 por M-Pesa", time: "09:42" },
  { id: 4, from: "system", text: "Pedido #AGX-4821 criado · 15 000 MT · Reserva 30 min", time: "09:42" },
];

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: "", color: "bg-slate-200" };
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) || /[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 25, label: "Fraca", color: "bg-rose-500" };
  if (score === 2) return { score: 50, label: "Razoável", color: "bg-amber-500" };
  if (score === 3) return { score: 75, label: "Boa", color: "bg-emerald-500" };
  return { score: 100, label: "Forte", color: "bg-emerald-400" };
}

function FuturisticHeroShowcase() {
  const [visibleCount, setVisibleCount] = useState(1);

  useEffect(() => {
    const timer = setInterval(() => {
      setVisibleCount((prev) => (prev >= DEMO_CONVERSATION.length ? 1 : prev + 1));
    }, 2600);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="hidden lg:flex lg:w-[50%] xl:w-[52%] lg:sticky lg:top-0 lg:h-[100dvh] relative flex-col justify-between overflow-hidden bg-slate-950 text-white p-7 xl:p-11">
      {/* Animated futuristic grid */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(16,185,129,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.22) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      {/* Animated ambient energy orbs */}
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.18, 1], x: [0, 30, 0], y: [0, -20, 0] }}
        transition={{ duration: 11, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-emerald-500/25 blur-[110px]"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.15, 1], x: [0, -25, 0], y: [0, 25, 0] }}
        transition={{ duration: 13, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-cyan-500/20 blur-[120px]"
      />

      {/* Top brand + live status */}
      <div className="relative z-10 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center group">
          <AgentXLogo size="lg" inverted />
        </Link>
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-1.5 backdrop-blur-md">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </span>
          <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
            IA Online 24/7
          </span>
        </div>
      </div>

      {/* Center copy + animated WhatsApp AI simulation */}
      <div className="relative z-10 my-auto space-y-5 py-4 max-w-lg xl:max-w-xl">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="space-y-3"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur-md">
            <Sparkles size={13} />
            Plataforma de Vendas, IA & CRM para WhatsApp
          </div>
          <h2 className="text-3xl xl:text-4xl font-black tracking-tight leading-[1.08]">
            Transforma o teu{" "}
            <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 bg-clip-text text-transparent">
              WhatsApp
            </span>{" "}
            numa máquina de vendas.
          </h2>
          <p className="text-sm text-slate-300/90 leading-relaxed max-w-md">
            Atende clientes com IA, gere pedidos, marcações e pagamentos M-Pesa/e-Mola num único painel feito para Moçambique.
          </p>
        </motion.div>

        {/* Live animated WhatsApp chat mock */}
        <div className="relative">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-xl shadow-2xl shadow-black/40">
            <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-white/10 gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/30">
                  <Bot size={16} className="text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">Agente AgentX 2.0</p>
                  <p className="text-[10px] text-emerald-300/90 flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 inline-block" />
                    A responder automaticamente
                  </p>
                </div>
              </div>
              <div className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                <TrendingUp size={12} />
                +3.4× vendas
              </div>
            </div>

            <div className="space-y-2 min-h-[156px]">
              <AnimatePresence initial={false}>
                {DEMO_CONVERSATION.slice(0, visibleCount).map((msg) => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.28 }}
                    className={
                      msg.from === "client"
                        ? "flex justify-end"
                        : msg.from === "system"
                          ? "flex justify-center"
                          : "flex justify-start"
                    }
                  >
                    {msg.from === "system" ? (
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-200">
                        <CheckCircle2 size={12} className="text-emerald-400" />
                        {msg.text}
                      </div>
                    ) : (
                      <div
                        className={
                          msg.from === "client"
                            ? "max-w-[82%] rounded-2xl rounded-tr-sm bg-emerald-600/90 px-3.5 py-2 text-xs text-white shadow-md"
                            : "max-w-[86%] rounded-2xl rounded-tl-sm border border-white/10 bg-slate-900/80 px-3.5 py-2 text-xs text-slate-100 shadow-md"
                        }
                      >
                        <p className="leading-relaxed">{msg.text}</p>
                        <div className="mt-1 flex items-center justify-end gap-1 text-[9px] text-white/60">
                          <span>{msg.time}</span>
                          {msg.from === "client" && <CheckCheck size={11} className="text-emerald-200" />}
                        </div>
                      </div>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Bottom capability pills */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { icon: Zap, label: "Resposta em 2s", sub: "Sem espera" },
            { icon: ShieldCheck, label: "Anti-Ban", sub: "Opt-out & ritmo" },
            { icon: Sparkles, label: "M-Pesa / e-Mola", sub: "Fluxo completo" },
          ].map(({ icon: Icon, label, sub }) => (
            <div
              key={label}
              className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-3 backdrop-blur-md"
            >
              <Icon size={16} className="text-emerald-400 mb-1.5" />
              <p className="text-xs font-bold text-white leading-tight">{label}</p>
              <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Footer note */}
      <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-400">
        <span>© {new Date().getFullYear()} AgentX by Kazix</span>
        <span className="text-emerald-400/90 font-semibold">Feito para Moçambique · MT</span>
      </div>
    </div>
  );
}

export default function Login() {
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<AuthMode>("login");
  const isRegistering = mode === "register";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [verifiedBanner, setVerifiedBanner] = useState(false);
  const [resending, setResending] = useState(false);
  const verifiedOnce = useRef(false);
  const trialParam = (searchParams.get("trial") || "").trim();
  const [trialInfo, setTrialInfo] = useState<{
    checked: boolean;
    linkEnabled: boolean;
    trialPlanName?: string;
    durationDays?: number;
  }>({ checked: false, linkEnabled: false });

  const pwStrength = getPasswordStrength(password);

  useEffect(() => {
    if (!trialParam) return;
    setMode("register");
    let active = true;
    apiFetch("/api/public/trial-campaign", { authenticate: false })
      .then((res) => {
        if (!active) return;
        const d = res?.data;
        setTrialInfo({
          checked: true,
          linkEnabled: Boolean(d?.linkEnabled),
          trialPlanName: d?.trialPlanName || "Crescimento",
          durationDays: Number(d?.durationDays || 7),
        });
      })
      .catch(() => {
        if (active) setTrialInfo({ checked: true, linkEnabled: false });
      });
    return () => {
      active = false;
    };
  }, [trialParam]);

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
          body: JSON.stringify({
            email: email.trim(),
            password,
            name: name.trim(),
            ...(trialParam ? { trial: trialParam } : {}),
          }),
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
      {/* Left futuristic animated showcase (Desktop) */}
      <FuturisticHeroShowcase />

      {/* Right auth panel */}
      <div className="flex-1 flex flex-col relative bg-slate-50">
        {/* Subtle top gradient glow on mobile */}
        <div
          aria-hidden="true"
          className="lg:hidden pointer-events-none absolute top-0 left-0 right-0 h-56 bg-gradient-to-b from-emerald-500/12 via-teal-500/5 to-transparent"
        />

        {/* Mobile header */}
        <div className="lg:hidden relative z-10 flex items-center justify-between px-5 pt-6 pb-2">
          <Link to="/" className="flex items-center">
            <AgentXLogo size="md" />
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            IA 24/7
          </span>
        </div>

        <div className="relative z-10 flex-1 flex items-center justify-center px-4 py-5 sm:p-6 lg:px-8 lg:py-6 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="w-full max-w-[420px]"
          >
            {/* Segmented mode switcher (Login / Criar Conta) */}
            {(mode === "login" || mode === "register") && (
              <div className="mb-4 grid grid-cols-2 rounded-2xl bg-slate-200/70 p-1 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode("login");
                  }}
                  className={`relative rounded-xl py-2 text-xs font-extrabold uppercase tracking-wider transition-all ${
                    mode === "login"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Iniciar Sessão
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode("register");
                  }}
                  className={`relative rounded-xl py-2 text-xs font-extrabold uppercase tracking-wider transition-all ${
                    mode === "register"
                      ? "bg-white text-emerald-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Criar Conta
                </button>
              </div>
            )}

            {/* Glass card container */}
            <div className="rounded-3xl border border-slate-200/90 bg-white/95 p-5 sm:p-7 shadow-xl shadow-slate-200/60 backdrop-blur-md space-y-4">
              <div className="space-y-1">
                <h1 className="text-2xl font-black tracking-tight text-slate-900">
                  {mode === "register"
                    ? "Cria a tua conta"
                    : mode === "forgot"
                      ? "Recuperar acesso"
                      : mode === "verify_sent"
                        ? "Verifica o teu email"
                        : mode === "forgot_sent"
                          ? "Email enviado"
                          : "Bem-vindo de volta"}
                </h1>
                <p className="text-sm text-slate-500 leading-relaxed">
                  {mode === "register"
                    ? "Ativa o teu Plano Free em menos de 1 minuto — sem cartão de crédito."
                    : mode === "forgot"
                      ? "Indica o teu email e enviamos-te um link seguro para criar uma nova palavra-passe."
                      : mode === "verify_sent"
                        ? `Enviámos um link de confirmação para ${email}.`
                        : mode === "forgot_sent"
                          ? `Se ${email} estiver registado, vais receber o link dentro de instantes.`
                          : "Acede ao teu painel para gerir vendas, IA e atendimentos."}
                </p>
              </div>

              {verifiedBanner && mode === "login" && (
                <div className="p-3.5 rounded-xl bg-emerald-50 text-emerald-800 text-sm font-semibold border border-emerald-200 flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  Email confirmado! Já podes iniciar sessão abaixo.
                </div>
              )}

              {trialParam && mode === "register" && trialInfo.checked && (
                trialInfo.linkEnabled ? (
                  <div className="p-3 rounded-xl bg-emerald-50 text-emerald-900 text-xs font-semibold border border-emerald-200 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Teste grátis ativo: <strong>{trialInfo.durationDays} dias</strong> do plano{" "}
                      <strong>{trialInfo.trialPlanName}</strong> ao criar a tua conta!
                    </span>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-amber-50 text-amber-900 text-xs font-semibold border border-amber-200">
                    Esta campanha de teste grátis já encerrou — podes criar a tua conta no plano Gratuito.
                  </div>
                )
              )}

              <AnimatePresence mode="wait">
                {mode === "verify_sent" ? (
                  <motion.div
                    key="verify_sent"
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    className="space-y-4"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                      <Mail size={26} />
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
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    className="space-y-4"
                  >
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                      <CheckCircle2 size={26} />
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
                    initial={{ opacity: 0, x: 14 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -14 }}
                    transition={{ duration: 0.22 }}
                    onSubmit={handleForgotPassword}
                    className="space-y-4"
                  >
                    {error && (
                      <div role="alert" className="p-3.5 rounded-xl bg-rose-50 text-rose-700 text-sm font-semibold border border-rose-200">
                        {error}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        E-mail da conta
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-11 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 transition-all"
                          placeholder="teu@email.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </div>
                    </div>

                    <Button
                      type="submit"
                      disabled={loading}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 text-white h-12 rounded-xl font-bold shadow-lg shadow-emerald-600/20"
                    >
                      {loading ? "A enviar..." : "Enviar link de recuperação"}
                    </Button>

                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setMode("login");
                      }}
                      className="w-full text-center text-xs font-bold uppercase tracking-wider text-slate-500 hover:text-emerald-600 py-1"
                    >
                      Voltar ao início de sessão
                    </button>
                  </motion.form>
                ) : (
                  <motion.form
                    key={mode}
                    initial={{ opacity: 0, x: mode === "register" ? 14 : -14 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: mode === "register" ? -14 : 14 }}
                    transition={{ duration: 0.22 }}
                    onSubmit={handleAuth}
                    className="space-y-3.5"
                  >
                    {error && (
                      <motion.div
                        role="alert"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="p-3.5 rounded-xl bg-rose-50 text-rose-700 text-sm font-semibold border border-rose-200"
                      >
                        {error}
                      </motion.div>
                    )}

                    {isRegistering && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Nome completo
                        </label>
                        <div className="relative">
                          <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                          <input
                            type="text"
                            required
                            autoComplete="name"
                            className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-11 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 transition-all"
                            placeholder="O teu nome"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        E-mail
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-11 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 transition-all"
                          placeholder="teu@email.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Palavra-passe
                        </label>
                        {!isRegistering && (
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setMode("forgot");
                            }}
                            className="text-[11px] font-bold text-emerald-600 hover:text-emerald-500 transition-colors"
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
                          autoComplete={isRegistering ? "new-password" : "current-password"}
                          className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-11 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 transition-all"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          aria-label={showPassword ? "Esconder palavra-passe" : "Mostrar palavra-passe"}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>

                      {isRegistering && password.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full transition-all duration-300 ${pwStrength.color}`}
                              style={{ width: `${pwStrength.score}%` }}
                            />
                          </div>
                          <p className="text-[11px] font-medium text-slate-500">
                            Segurança: <span className="font-bold text-slate-700">{pwStrength.label}</span>
                          </p>
                        </div>
                      )}
                    </div>

                    {isRegistering && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Confirmar palavra-passe
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                          <input
                            type={showPassword ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            className="w-full bg-slate-50/70 border border-slate-200 rounded-xl pl-11 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 transition-all"
                            placeholder="••••••••"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                          />
                        </div>
                      </div>
                    )}

                    <Button
                      type="submit"
                      disabled={loading}
                      style={{ backgroundColor: "#059669" }}
                      className="w-full bg-emerald-600 bg-gradient-to-r from-emerald-600 to-teal-600 hover:bg-emerald-500 hover:from-emerald-500 hover:to-teal-500 text-white h-11 text-sm font-extrabold uppercase tracking-wider rounded-xl shadow-lg shadow-emerald-600/25 transition-all mt-1"
                    >
                      <span className="flex items-center justify-center gap-2.5">
                        {loading ? (
                          <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                        ) : (
                          <>
                            {isRegistering ? <UserPlus size={18} /> : <LogIn size={18} />}
                            {isRegistering ? "Criar conta grátis" : "Entrar no AgentX"}
                            <ArrowRight size={16} />
                          </>
                        )}
                      </span>
                    </Button>
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Mobile trust footer */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-center gap-4 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck size={13} className="text-emerald-600" />
                  Seguro
                </span>
                <span className="inline-flex items-center gap-1">
                  <Sparkles size={13} className="text-emerald-600" />
                  Plano Free
                </span>
                <span className="inline-flex items-center gap-1">
                  <Zap size={13} className="text-emerald-600" />
                  M-Pesa / e-Mola
                </span>
              </div>
            </div>

            {/* Bottom navigation */}
            <div className="mt-6 flex items-center justify-center gap-6 text-[11px] font-bold uppercase tracking-widest text-slate-400">
              <Link to="/" className="inline-flex items-center gap-1.5 hover:text-slate-700 transition-colors">
                <ArrowLeft size={12} /> Início
              </Link>
              <Link to="/terms" className="hover:text-slate-700 transition-colors">
                Termos
              </Link>
              <Link to="/privacy" className="hover:text-slate-700 transition-colors">
                Privacidade
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
