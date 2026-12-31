import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  return /iphone|ipad|ipod/i.test(ua) && /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
}

export function PwaInstallButton() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandaloneMode());
  const [showIosTip, setShowIosTip] = useState(false);

  useEffect(() => {
    if (isStandaloneMode()) {
      setInstalled(true);
      return;
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
      setShowIosTip(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const showIosOption = !promptEvent && isIosSafari();
  if (!promptEvent && !showIosOption) return null;

  const handleInstall = async () => {
    if (promptEvent) {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "accepted") {
        setInstalled(true);
      }
      setPromptEvent(null);
      return;
    }
    setShowIosTip((prev) => !prev);
  };

  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={handleInstall}
        className="flex w-full items-center gap-3 rounded-xl px-4 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50/80 hover:bg-emerald-100/80 transition-colors"
      >
        <Download size={15} className="shrink-0" />
        <span>Instalar App</span>
      </button>
      {showIosTip && (
        <div className="mt-2 rounded-xl border border-emerald-200 bg-white p-3 text-[11px] leading-relaxed text-slate-600 shadow-sm relative">
          <button
            type="button"
            onClick={() => setShowIosTip(false)}
            aria-label="Fechar dica"
            className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
          >
            <X size={13} />
          </button>
          No iPhone/iPad: toca em <strong>Partilhar</strong> e escolhe{" "}
          <strong>Adicionar ao Ecrã Inicial</strong>.
        </div>
      )}
    </div>
  );
}
