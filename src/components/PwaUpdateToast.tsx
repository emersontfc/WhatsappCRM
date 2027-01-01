import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";

export function PwaUpdateToast() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    let cleanup: (() => void) | undefined;
    navigator.serviceWorker.ready
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(registration.waiting);
        }

        const checkUpdate = () => {
          if (typeof navigator !== "undefined" && !navigator.onLine) return;
          void registration.update().catch(() => undefined);
        };

        // Actively check for new deploys (critical for long-running desktop PWAs)
        checkUpdate();
        const interval = window.setInterval(checkUpdate, 5 * 60_000);
        const onVisible = () => {
          if (document.visibilityState === "visible") checkUpdate();
        };
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("online", checkUpdate);

        const onUpdateFound = () => {
          const installing = registration.installing;
          if (!installing) return;
          const onStateChange = () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              setWaitingWorker(installing);
              setDismissed(false);
            }
          };
          installing.addEventListener("statechange", onStateChange);
        };

        registration.addEventListener("updatefound", onUpdateFound);
        cleanup = () => {
          window.clearInterval(interval);
          document.removeEventListener("visibilitychange", onVisible);
          window.removeEventListener("online", checkUpdate);
          registration.removeEventListener("updatefound", onUpdateFound);
        };
      })
      .catch(() => undefined);

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      cleanup?.();
    };
  }, []);

  if (!waitingWorker || dismissed) return null;

  const applyUpdate = () => {
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  };

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-[120] flex items-center gap-3 rounded-2xl border border-emerald-200 bg-slate-900 px-4 py-2.5 text-xs text-white shadow-2xl max-w-[calc(100vw-2rem)]"
    >
      <RefreshCw size={14} className="text-emerald-400 shrink-0" />
      <span className="font-medium truncate">Nova versão disponível</span>
      <button
        type="button"
        onClick={applyUpdate}
        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 transition-colors shrink-0"
      >
        Atualizar
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Fechar aviso"
        className="text-slate-400 hover:text-white shrink-0"
      >
        <X size={14} />
      </button>
    </div>
  );
}
