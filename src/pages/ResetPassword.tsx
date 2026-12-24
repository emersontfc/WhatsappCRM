import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Lock, Eye, EyeOff, CheckCircle2, ArrowLeft, ShieldCheck, AlertCircle } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { supabase } from "../supabase";
import { Button } from "../components/ui/Button";
import AgentXLogo from "../components/AgentXLogo";

export default function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verifiedOnce = useRef(false);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get("token_hash");
    const type = params.get("type");

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || session) {
        setHasRecoverySession(true);
        setError(null);
        setCheckingSession(false);
      }
    });

    if (tokenHash && type === "recovery") {
      if (verifiedOnce.current) return;
      verifiedOnce.current = true;

      supabase.auth
        .verifyOtp({ token_hash: tokenHash, type: "recovery" })
        .then(({ data, error: verifyErr }) => {
          if (!active) return;
          if (!verifyErr && data.session) {
            setHasRecoverySession(true);
            setError(null);
            // Clean token from URL so refreshes don't re-verify a consumed one-time token
            window.history.replaceState({}, document.title, window.location.pathname);
            setCheckingSession(false);
          } else {
            // Check if a session was already established (e.g., StrictMode / previous click)
            supabase.auth.getSession().then(({ data: existing }) => {
              if (!active) return;
              if (existing.session) {
                setHasRecoverySession(true);
                setError(null);
                window.history.replaceState({}, document.title, window.location.pathname);
              } else {
                setError("Este link de recuperação expirou ou já foi utilizado.");
              }
              setCheckingSession(false);
            });
          }
        });
    } else {
      supabase.auth.getSession().then(({ data }) => {
        if (!active) return;
        if (data.session) {
          setHasRecoverySession(true);
          setError(null);
        }
        setCheckingSession(false);
      });
    }

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError("A nova palavra-passe deve ter pelo menos 6 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("As palavras-passe não coincidem.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) throw updateErr;
      setDone(true);
      toast.success("Palavra-passe atualizada com sucesso!");
      setTimeout(() => navigate("/dashboard", { replace: true }), 1800);
    } catch (err: any) {
      setError(err?.message || "Não foi possível atualizar a palavra-passe. Pede um novo link.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex flex-col items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-8 shadow-sm space-y-6"
      >
        <Link to="/" className="inline-flex">
          <AgentXLogo size="md" />
        </Link>

        {done ? (
          <div className="space-y-4 text-center py-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 size={30} />
            </div>
            <h1 className="text-2xl font-black text-slate-900">Palavra-passe alterada!</h1>
            <p className="text-sm text-slate-600">
              A tua conta já está atualizada. Estamos a redirecionar-te para o painel...
            </p>
            <Button
              onClick={() => navigate("/dashboard", { replace: true })}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white h-12 rounded-xl font-bold"
            >
              Ir para o painel
            </Button>
          </div>
        ) : checkingSession ? (
          <div className="py-10 text-center space-y-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-600 mx-auto" />
            <p className="text-sm text-slate-500">A validar o link de recuperação...</p>
          </div>
        ) : !hasRecoverySession ? (
          <div className="space-y-4 py-2">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <AlertCircle size={26} />
            </div>
            <h1 className="text-2xl font-black text-slate-900">Link expirado ou inválido</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Este link de recuperação já foi usado ou expirou. Pede um novo link na página de início de sessão.
            </p>
            <Link
              to="/login"
              className="inline-flex items-center justify-center w-full bg-emerald-600 hover:bg-emerald-500 text-white h-12 rounded-xl font-bold transition-colors"
            >
              Voltar ao início de sessão
            </Link>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold uppercase tracking-wider">
                <ShieldCheck size={13} /> Recuperação Segura
              </div>
              <h1 className="text-2xl font-black text-slate-900">Criar nova palavra-passe</h1>
              <p className="text-sm text-slate-500">
                Escolhe uma nova palavra-passe com pelo menos 6 caracteres.
              </p>
            </div>

            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-red-50 text-red-600 text-sm font-semibold border border-red-100">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-widest text-slate-400">
                  Nova palavra-passe
                </label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white border border-slate-200 rounded-xl pl-11 pr-11 py-3.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-widest text-slate-400">
                  Confirmar palavra-passe
                </label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white border border-slate-200 rounded-xl pl-11 pr-4 py-3.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white h-12 rounded-xl font-bold shadow-lg shadow-emerald-500/20"
              >
                {loading ? "A guardar..." : "Guardar nova palavra-passe"}
              </Button>
            </form>
          </>
        )}

        <div className="pt-2 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-slate-600"
          >
            <ArrowLeft size={12} /> Voltar ao início de sessão
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
