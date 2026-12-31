import { useState } from "react";
import { Bell, Lock, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/Button";
import { apiFetch } from "../lib/api";
import {
  hashOperatorPin,
  lockOperatorSession,
  OPERATOR_MODE_KEY,
  OPERATOR_PIN_HASH_KEY,
} from "./OperatorPinGate";
import { usePlanAccess } from "../lib/usePlanAccess";

export const PWA_START_ROUTE_KEY = "agentx_pwa_start_route";
export const PWA_PUSH_ENABLED_KEY = "agentx_push_enabled";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function syncPushSubscription() {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    const cfg = await apiFetch("/api/push/config", { timeout: 6_000 }).catch(() => null);
    if (!cfg?.enabled || !cfg?.publicKey) return;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(cfg.publicKey) as unknown as BufferSource,
      });
    }
    await apiFetch("/api/push/subscribe", {
      method: "POST",
      body: JSON.stringify({ subscription: sub.toJSON() }),
      timeout: 8_000,
    });
  } catch {
    // Soft-fail: local notifications still work even without VAPID push
  }
}

async function clearPushSubscription() {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await apiFetch("/api/push/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint: sub.endpoint }),
      timeout: 6_000,
    }).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
  } catch {
    // ignore
  }
}

export async function showPwaNotification(title: string, body: string, url = "/dashboard") {
  try {
    if (typeof window === "undefined" || !("Notification" in window)) return false;
    if (Notification.permission !== "granted") return false;
    if (localStorage.getItem(PWA_PUSH_ENABLED_KEY) === "0") return false;
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body,
        icon: "/pwa-192.png",
        badge: "/pwa-192.png",
        data: { url },
      });
      return true;
    }
    new Notification(title, { body, icon: "/pwa-192.png" });
    return true;
  } catch {
    return false;
  }
}

export function PwaSettingsCard() {
  const { hasFeature, isAdmin } = usePlanAccess();
  const hasPos = isAdmin || hasFeature("pos");

  const [startRoute, setStartRoute] = useState<string>(() => {
    try {
      return localStorage.getItem(PWA_START_ROUTE_KEY) || "/dashboard";
    } catch {
      return "/dashboard";
    }
  });
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => {
    try {
      return (
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        localStorage.getItem(PWA_PUSH_ENABLED_KEY) !== "0"
      );
    } catch {
      return false;
    }
  });
  const [operatorMode, setOperatorMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(OPERATOR_MODE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [hasPin, setHasPin] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(OPERATOR_PIN_HASH_KEY));
    } catch {
      return false;
    }
  });
  const [pinInput, setPinInput] = useState("");

  const handleStartRouteChange = (value: string) => {
    setStartRoute(value);
    try {
      localStorage.setItem(PWA_START_ROUTE_KEY, value);
      toast.success("Ecrã inicial da app atualizado.");
    } catch {
      // ignore
    }
  };

  const handleTogglePush = async () => {
    if (typeof Notification === "undefined") {
      toast.error("Este navegador não suporta notificações.");
      return;
    }
    if (pushEnabled) {
      localStorage.setItem(PWA_PUSH_ENABLED_KEY, "0");
      setPushEnabled(false);
      void clearPushSubscription();
      toast.info("Alertas desativados.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      localStorage.setItem(PWA_PUSH_ENABLED_KEY, "1");
      setPushEnabled(true);
      await syncPushSubscription();
      await showPwaNotification("AgentX", "Notificações ativadas com sucesso!");
      toast.success("Notificações ativadas.");
    } else {
      toast.error("Permissão de notificações recusada no navegador.");
    }
  };

  const handleSavePin = async () => {
    const clean = pinInput.replace(/\D/g, "");
    if (clean.length < 4 || clean.length > 6) {
      toast.error("O PIN deve ter entre 4 e 6 dígitos.");
      return;
    }
    const hash = await hashOperatorPin(clean);
    localStorage.setItem(OPERATOR_PIN_HASH_KEY, hash);
    localStorage.setItem(OPERATOR_MODE_KEY, "1");
    lockOperatorSession();
    setHasPin(true);
    setOperatorMode(true);
    setPinInput("");
    toast.success("Modo Operador ativado com PIN.");
  };

  const handleToggleOperator = () => {
    if (!hasPin) {
      toast.info("Define primeiro um PIN de 4 a 6 dígitos.");
      return;
    }
    const next = !operatorMode;
    localStorage.setItem(OPERATOR_MODE_KEY, next ? "1" : "0");
    if (next) lockOperatorSession();
    setOperatorMode(next);
    toast.success(next ? "Modo Operador ativado." : "Modo Operador desativado.");
  };

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
          <Smartphone size={19} />
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900">App Instalada (PWA)</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Escolhe o ecrã inicial, ativa notificações no dispositivo e protege áreas sensíveis com PIN no balcão.
          </p>
        </div>
      </div>

      {/* Start screen selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-100">
        <div>
          <p className="text-sm font-semibold text-slate-900">Ecrã inicial ao abrir a app</p>
          <p className="text-xs text-slate-500">Aplicado quando abres o ícone instalado no telemóvel ou PC.</p>
        </div>
        <select
          value={startRoute}
          onChange={(e) => handleStartRouteChange(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
        >
          <option value="/dashboard">Início (Painel)</option>
          <option value="/messages">Mensagens</option>
          <option value="/orders">Pedidos</option>
          {hasPos && <option value="/pos">PDV / Balcão</option>}
        </select>
      </div>

      {/* Notifications */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
        <div className="flex items-start gap-2.5">
          <Bell size={16} className="text-slate-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-slate-900">Notificações no dispositivo</p>
            <p className="text-xs text-slate-500">Alertas rápidos quando o WhatsApp cai ou ocorrem eventos importantes.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {pushEnabled && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => void showPwaNotification("AgentX", "Este é um alerta de teste da app!")}
            >
              Testar
            </Button>
          )}
          <Button
            type="button"
            variant={pushEnabled ? "outline" : "default"}
            size="sm"
            className="text-xs"
            onClick={() => void handleTogglePush()}
          >
            {pushEnabled ? "Desativar" : "Ativar"}
          </Button>
        </div>
      </div>

      {/* Operator PIN mode */}
      <div className="pt-3 border-t border-slate-100 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Lock size={16} className="text-slate-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Modo Operador (PIN no balcão)</p>
              <p className="text-xs text-slate-500">
                Protege Configurações, Planos, Equipa e Faturação com PIN em dispositivos partilhados.
              </p>
            </div>
          </div>
          {hasPin && (
            <Button type="button" variant="outline" size="sm" className="text-xs shrink-0" onClick={handleToggleOperator}>
              {operatorMode ? "Desativar" : "Ativar"}
            </Button>
          )}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
            placeholder={hasPin ? "Novo PIN (4–6 dígitos)" : "Definir PIN (4–6 dígitos)"}
            className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold focus:border-emerald-500 focus:outline-none"
          />
          <Button type="button" size="sm" variant="outline" className="text-xs shrink-0" onClick={() => void handleSavePin()}>
            {hasPin ? "Atualizar PIN" : "Guardar PIN"}
          </Button>
        </div>
      </div>
    </div>
  );
}
