import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";

export const OPERATOR_MODE_KEY = "agentx_operator_mode";
export const OPERATOR_PIN_HASH_KEY = "agentx_operator_pin_hash";
const UNLOCKED_SESSION_KEY = "agentx_operator_unlocked";

const RESTRICTED_PREFIXES = ["/settings", "/plans", "/billing", "/admin", "/team", "/activate"];

export async function hashOperatorPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(`agentx-pin:${pin.trim()}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function isOperatorRestricted(pathname: string): boolean {
  try {
    const enabled = localStorage.getItem(OPERATOR_MODE_KEY) === "1";
    const hasPin = Boolean(localStorage.getItem(OPERATOR_PIN_HASH_KEY));
    if (!enabled || !hasPin) return false;
    if (sessionStorage.getItem(UNLOCKED_SESSION_KEY) === "1") return false;
    return RESTRICTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  } catch {
    return false;
  }
}

export function lockOperatorSession() {
  try {
    sessionStorage.removeItem(UNLOCKED_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function OperatorPinGate({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [, forceUpdate] = useState(0);

  if (!isOperatorRestricted(location.pathname)) {
    return <>{children}</>;
  }

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const storedHash = localStorage.getItem(OPERATOR_PIN_HASH_KEY);
    if (!storedHash) return;
    const enteredHash = await hashOperatorPin(pin);
    if (enteredHash === storedHash) {
      sessionStorage.setItem(UNLOCKED_SESSION_KEY, "1");
      setPin("");
      forceUpdate((n) => n + 1);
    } else {
      setError("PIN incorreto. Tenta novamente.");
    }
  };

  return (
    <div className="mx-auto max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-sm text-center space-y-4 my-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400">
        <Lock size={22} />
      </div>
      <div>
        <h2 className="text-lg font-bold text-slate-900">Área protegida</h2>
        <p className="text-xs text-slate-500 mt-1">
          O Modo Operador está ativo. Introduz o PIN para aceder a esta secção.
        </p>
      </div>
      <form onSubmit={handleUnlock} className="space-y-3">
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          placeholder="PIN (4–6 dígitos)"
          className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-center text-lg font-bold tracking-[0.4em] focus:border-emerald-500 focus:outline-none"
          autoFocus
        />
        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
        <button
          type="submit"
          className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 transition-colors"
        >
          Desbloquear
        </button>
        <button
          type="button"
          onClick={() => navigate("/pos")}
          className="w-full rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
        >
          Voltar ao PDV
        </button>
      </form>
    </div>
  );
}
