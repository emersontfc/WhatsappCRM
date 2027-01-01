import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Clock, LogOut } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "../supabase";

const STORAGE_KEY = "agentx_last_activity_at";
const STORAGE_USER_KEY = "agentx_last_activity_user";
const WARNING_WINDOW_MS = 60_000; // 60 segundos de aviso antes de terminar sessão
const USER_IDLE_LIMIT_MS = 4 * 60 * 60 * 1000; // 4 horas para utilizadores normais
const ADMIN_IDLE_LIMIT_MS = 60 * 60 * 1000; // 60 minutos para admin/superadmin
const THROTTLE_MS = 5_000;

function isAdminUser(user: User): boolean {
  const appRole = String((user.app_metadata as any)?.role || "").toLowerCase();
  const userRole = String((user.user_metadata as any)?.role || "").toLowerCase();
  return appRole === "admin" || appRole === "superadmin" || userRole === "admin" || userRole === "superadmin";
}

function readLastActivity(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : Date.now();
  } catch {
    return Date.now();
  }
}

function readLastActivityUser(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_USER_KEY);
  } catch {
    return null;
  }
}

function writeLastActivity(ts: number, userId: string) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(ts));
    window.localStorage.setItem(STORAGE_USER_KEY, userId);
  } catch {
    // ignore storage errors
  }
}

function clearLastActivity() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(STORAGE_USER_KEY);
  } catch {
    // ignore storage errors
  }
}

export function IdleSessionGuard({ user }: { user: User | null }) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const lastWriteRef = useRef<number>(0);
  const signingOutRef = useRef<boolean>(false);
  const prevUserIdRef = useRef<string | null>(null);

  const performSignOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSecondsLeft(null);
    clearLastActivity();
    try {
      await supabase.auth.signOut();
    } catch {}
    toast.info("Sessão encerrada por inatividade.");
    signingOutRef.current = false;
  }, []);

  const continueSession = useCallback(() => {
    if (!user) return;
    const now = Date.now();
    lastWriteRef.current = now;
    writeLastActivity(now, user.id);
    setSecondsLeft(null);
  }, [user]);

  useEffect(() => {
    if (!user) {
      prevUserIdRef.current = null;
      setSecondsLeft(null);
      clearLastActivity();
      return;
    }

    const idleLimitMs = isAdminUser(user) ? ADMIN_IDLE_LIMIT_MS : USER_IDLE_LIMIT_MS;
    const isFreshLogin = prevUserIdRef.current !== user.id && readLastActivityUser() !== user.id;
    prevUserIdRef.current = user.id;

    // Reset activity immediately on fresh login or different user — never kick out a user who just signed in
    if (isFreshLogin) {
      const now = Date.now();
      writeLastActivity(now, user.id);
      lastWriteRef.current = now;
    } else {
      const stored = readLastActivity();
      if (Date.now() - stored >= idleLimitMs) {
        // Reload after long inactivity: reset cleanly instead of trapping the user in a logout loop
        const now = Date.now();
        writeLastActivity(now, user.id);
        lastWriteRef.current = now;
      } else {
        writeLastActivity(Date.now(), user.id);
        lastWriteRef.current = Date.now();
      }
    }

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        const now = Date.now();
        lastWriteRef.current = now;
        writeLastActivity(now, user.id);
        setSecondsLeft(null);
      } else if (event === "SIGNED_OUT") {
        clearLastActivity();
        setSecondsLeft(null);
      }
    });

    const bumpActivity = () => {
      // Do not auto-dismiss the warning modal on passive mousemove
      const now = Date.now();
      if (now - lastWriteRef.current < THROTTLE_MS) return;
      const elapsed = now - readLastActivity();
      if (elapsed >= idleLimitMs - WARNING_WINDOW_MS) return;
      lastWriteRef.current = now;
      writeLastActivity(now, user.id);
    };

    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "scroll", "touchstart", "mousemove"];
    for (const ev of events) {
      window.addEventListener(ev, bumpActivity, { passive: true });
    }

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - readLastActivity();
      const remaining = idleLimitMs - elapsed;
      if (remaining <= 0) {
        void performSignOut();
        return;
      }
      if (remaining <= WARNING_WINDOW_MS) {
        setSecondsLeft(Math.max(1, Math.ceil(remaining / 1000)));
      } else {
        setSecondsLeft((prev) => (prev === null ? null : null));
      }
    }, 1000);

    return () => {
      authSub?.subscription?.unsubscribe();
      for (const ev of events) {
        window.removeEventListener(ev, bumpActivity);
      }
      window.clearInterval(interval);
    };
  }, [user, performSignOut]);

  if (!user || secondsLeft === null) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white border border-slate-200 shadow-2xl p-6 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <Clock size={22} />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-black text-slate-900">A tua sessão vai expirar</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Por segurança, detetámos inatividade. A sessão será encerrada em{" "}
            <strong className="text-slate-900">{secondsLeft}s</strong>.
          </p>
        </div>
        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void performSignOut()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 h-10 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <LogOut size={14} /> Sair agora
          </button>
          <button
            type="button"
            onClick={continueSession}
            className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white"
          >
            Continuar sessão
          </button>
        </div>
      </div>
    </div>
  );
}
