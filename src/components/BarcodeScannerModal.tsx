import { useEffect, useRef, useState } from "react";
import { Camera, Keyboard, ScanBarcode, X, AlertCircle } from "lucide-react";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { playScanBeep } from "../hooks/useBarcodeScanner";

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

const SUPPORTED_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "code_93",
  "itf",
  "qr_code",
];

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
  subtitle?: string;
  /** Keep modal open after a successful scan (useful in POS for rapid multi-item checkout) */
  continuous?: boolean;
}

export default function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = "Ler código de barras",
  subtitle = "Aponta a câmara para o código de barras ou usa o leitor USB / Bluetooth.",
  continuous = false,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const [manualCode, setManualCode] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [lastDetected, setLastDetected] = useState<string | null>(null);

  const hasNativeDetector =
    typeof window !== "undefined" &&
    "BarcodeDetector" in window &&
    typeof (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector === "function";

  const emitCode = (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const now = Date.now();
    if (continuous && lastScanRef.current.code === code && now - lastScanRef.current.at < 1500) {
      return;
    }
    lastScanRef.current = { code, at: now };
    setLastDetected(code);
    playScanBeep(true);
    try {
      navigator.vibrate?.(70);
    } catch {
      // Ignore
    }
    onDetected(code);
    if (!continuous) {
      setManualCode("");
      onClose();
    } else {
      setManualCode("");
    }
  };

  useEffect(() => {
    if (!open) {
      setCameraActive(false);
      setCameraError(null);
      setLastDetected(null);
      return;
    }

    const focusTimer = setTimeout(() => inputRef.current?.focus(), 120);

    if (!hasNativeDetector || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "A leitura direta pela câmara não está disponível neste navegador. Usa o leitor USB/Bluetooth ou digita o código abaixo.",
      );
      return () => clearTimeout(focusTimer);
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafTimer: number | null = null;

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setCameraActive(true);
        setCameraError(null);

        const Detector = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
        const detector = new Detector({ formats: SUPPORTED_FORMATS });

        const tick = async () => {
          if (cancelled) return;
          try {
            if (video.readyState >= 2) {
              const results = await detector.detect(video);
              const raw = results.find((r) => r.rawValue && r.rawValue.trim().length >= 3)?.rawValue;
              if (raw) {
                emitCode(raw);
                if (!continuous) return;
              }
            }
          } catch {
            // Keep scanning on transient frames
          }
          rafTimer = window.setTimeout(() => void tick(), 220);
        };
        void tick();
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "";
        if (/permission|denied|notallowed/i.test(msg)) {
          setCameraError("Permissão da câmara recusada. Permite o acesso ou usa o leitor USB / campo abaixo.");
        } else {
          setCameraError("Não foi possível abrir a câmara. Usa o leitor USB / Bluetooth ou digita o código abaixo.");
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      clearTimeout(focusTimer);
      if (rafTimer) window.clearTimeout(rafTimer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasNativeDetector, continuous]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <ScanBarcode size={19} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">{title}</h2>
              <p className="text-xs text-slate-500 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Fechar leitor"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative aspect-[4/3] w-full rounded-2xl bg-slate-950 overflow-hidden flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? "opacity-100" : "opacity-0"}`}
            />
            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-4/5 h-24 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_999px_rgba(15,23,42,0.45)] relative">
                  <div className="absolute left-2 right-2 top-1/2 h-0.5 bg-emerald-400 animate-pulse" />
                </div>
              </div>
            )}
            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 gap-2">
                <Camera size={28} className="animate-pulse" />
                <span className="text-xs">A iniciar câmara…</span>
              </div>
            )}
            {cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 gap-2 text-slate-200">
                <AlertCircle size={26} className="text-amber-400" />
                <p className="text-xs leading-relaxed">{cameraError}</p>
              </div>
            )}
          </div>

          {continuous && lastDetected && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center justify-between">
              <span>Último código lido:</span>
              <span className="font-mono font-bold">{lastDetected}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              emitCode(manualCode);
            }}
            className="space-y-2"
          >
            <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Keyboard size={14} className="text-slate-400" />
              Leitor USB / Bluetooth ou digitação manual
            </label>
            <div className="flex gap-2">
              <Input
                ref={inputRef}
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Ex.: 5601234567890"
                className="font-mono h-11 rounded-xl"
                autoComplete="off"
                inputMode="text"
              />
              <Button
                type="submit"
                disabled={!manualCode.trim()}
                className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
              >
                Usar
              </Button>
            </div>
          </form>

          {continuous && (
            <Button type="button" variant="outline" onClick={onClose} className="w-full rounded-xl">
              Concluir leitura
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
