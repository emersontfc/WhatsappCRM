import { useEffect, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";
import { Link } from "react-router-dom";

interface NetworkStatusBannerProps {
  hasPosAccess: boolean;
}

export function NetworkStatusBanner({ hasPosAccess }: NetworkStatusBannerProps) {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    let hideTimer: number | undefined;

    const handleOffline = () => {
      if (hideTimer) window.clearTimeout(hideTimer);
      setShowBackOnline(false);
      setOnline(false);
    };

    const handleOnline = () => {
      setOnline(true);
      setShowBackOnline(true);
      if (hideTimer) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setShowBackOnline(false), 3000);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      if (hideTimer) window.clearTimeout(hideTimer);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (online && !showBackOnline) return null;

  if (!online) {
    return (
      <div
        role="status"
        className="bg-slate-900 text-white px-3 sm:px-8 py-2 flex items-center justify-between gap-3 text-xs shrink-0 z-20"
      >
        <div className="flex items-center gap-2 min-w-0">
          <WifiOff size={14} className="text-amber-400 shrink-0" />
          <span className="truncate font-medium">
            Sem ligação — modo offline ativo.
          </span>
        </div>
        {hasPosAccess && (
          <Link
            to="/pos"
            className="font-bold text-emerald-400 hover:text-emerald-300 underline underline-offset-2 shrink-0"
          >
            Abrir PDV
          </Link>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      className="bg-emerald-600 text-white px-3 sm:px-8 py-1.5 flex items-center justify-center gap-2 text-xs font-medium shrink-0 z-20"
    >
      <Wifi size={14} className="shrink-0" />
      <span>Ligação restabelecida.</span>
    </div>
  );
}
