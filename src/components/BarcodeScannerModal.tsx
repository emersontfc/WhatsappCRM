import { useEffect, useId, useRef, useState } from "react";
import { Camera, Keyboard, ScanBarcode, X, AlertCircle } from "lucide-react";
import type { Html5Qrcode } from "html5-qrcode";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { playScanBeep } from "../hooks/useBarcodeScanner";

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
  subtitle = "Aponta a câmara do telemóvel para o código de barras ou usa o leitor USB / Bluetooth.",
  continuous = false,
}: BarcodeScannerModalProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const containerId = `agentx-barcode-reader-${reactId}`;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const [manualCode, setManualCode] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [lastDetected, setLastDetected] = useState<string | null>(null);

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
    onDetectedRef.current(code);
    setManualCode("");
    if (!continuous) {
      onCloseRef.current();
    }
  };

  useEffect(() => {
    if (!open) {
      setCameraActive(false);
      setCameraError(null);
      setLastDetected(null);
      return;
    }

    let cancelled = false;
    const focusTimer = setTimeout(() => {
      // Focus manual field only on non-touch desktop screens so the mobile keyboard doesn't cover the camera
      if (window.matchMedia?.("(pointer: fine)").matches) {
        inputRef.current?.focus();
      }
    }, 150);

    const stopScanner = async () => {
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (!instance) return;
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors
      }
    };

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError(
            "O navegador não disponibilizou a câmara. Abre o site por HTTPS no Chrome/Safari ou digita o código abaixo.",
          );
          return;
        }

        const mod = await import("html5-qrcode");
        if (cancelled) return;

        const { Html5Qrcode: Html5QrcodeClass, Html5QrcodeSupportedFormats } = mod;
        const formatsToSupport = [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.CODE_93,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.CODABAR,
          Html5QrcodeSupportedFormats.QR_CODE,
        ];

        const scanner = new Html5QrcodeClass(containerId, {
          formatsToSupport,
          verbose: false,
        });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 12,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
              const width = Math.max(200, Math.min(340, Math.floor(viewfinderWidth * 0.85)));
              const height = Math.max(110, Math.min(180, Math.floor(viewfinderHeight * 0.45)));
              return { width, height };
            },
            aspectRatio: 4 / 3,
          },
          (decodedText: string) => {
            if (cancelled) return;
            emitCode(decodedText);
          },
          () => {
            // Transient frame without barcode — ignore
          },
        );

        if (cancelled) {
          await stopScanner();
          return;
        }
        setCameraActive(true);
        setCameraError(null);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err || "");
        if (/permission|denied|notallowed/i.test(msg)) {
          setCameraError(
            "Permissão da câmara recusada. Permite o acesso à câmara nas definições do navegador e tenta novamente.",
          );
        } else if (/notfound|no camera|requested device/i.test(msg)) {
          setCameraError("Nenhuma câmara detetada neste dispositivo. Usa o leitor USB/Bluetooth ou digita o código abaixo.");
        } else {
          setCameraError("Não foi possível iniciar a câmara. Verifica se estás em HTTPS ou usa o campo abaixo.");
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      clearTimeout(focusTimer);
      void stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, containerId, continuous]);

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
            <div
              id={containerId}
              className={`w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-cover ${
                cameraActive ? "opacity-100" : "opacity-0"
              }`}
            />
            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 gap-2 pointer-events-none">
                <Camera size={28} className="animate-pulse" />
                <span className="text-xs">A iniciar câmara do telemóvel…</span>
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
