import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, ImagePlus, Keyboard, ScanBarcode, X, AlertCircle, RotateCw } from "lucide-react";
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
  subtitle = "Aponta a câmara para o código ou tira uma foto nítida.",
  continuous = false,
}: BarcodeScannerModalProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const containerId = `agentx-barcode-reader-${reactId}`;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
  const [retryTick, setRetryTick] = useState(0);
  const [decodingPhoto, setDecodingPhoto] = useState(false);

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

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    let cancelled = false;
    const focusTimer = setTimeout(() => {
      if (window.matchMedia?.("(pointer: fine)").matches) {
        inputRef.current?.focus();
      }
    }, 180);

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
          setCameraError("A câmara ao vivo não está disponível neste navegador. Usa 'Tirar foto do código' abaixo.");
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
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
              const width = Math.max(180, Math.floor(viewfinderWidth * 0.9));
              const height = Math.max(96, Math.floor(viewfinderHeight * 0.48));
              return { width, height };
            },
            disableFlip: true,
          },
          (decodedText: string) => {
            if (cancelled) return;
            emitCode(decodedText);
          },
          () => {
            // Frame without barcode — keep scanning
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
          setCameraError("Permissão da câmara recusada. Permite o acesso ou usa 'Tirar foto do código' abaixo.");
        } else if (/notfound|no camera|requested device/i.test(msg)) {
          setCameraError("Nenhuma câmara detetada. Usa 'Tirar foto do código' ou o leitor USB / Bluetooth.");
        } else {
          setCameraError("Não foi possível iniciar a câmara ao vivo. Tenta 'Tirar foto do código' abaixo.");
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      void stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, containerId, continuous, retryTick]);

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setDecodingPhoto(true);
    setCameraError(null);
    try {
      const mod = await import("html5-qrcode");
      const { Html5Qrcode: Html5QrcodeClass, Html5QrcodeSupportedFormats } = mod;
      const tempId = `${containerId}-file`;
      let tempEl = document.getElementById(tempId);
      if (!tempEl) {
        tempEl = document.createElement("div");
        tempEl.id = tempId;
        tempEl.style.display = "none";
        document.body.appendChild(tempEl);
      }
      const decoder = new Html5QrcodeClass(tempId, {
        formatsToSupport: [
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
        ],
        verbose: false,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
      const decoded = await decoder.scanFile(file, false);
      try {
        decoder.clear();
      } catch {
        // ignore
      }
      tempEl.remove();
      if (decoded) {
        emitCode(decoded);
      }
    } catch {
      playScanBeep(false);
      setCameraError("Não consegui ler o código na foto. Tira uma foto mais perto, reta e com boa luz.");
    } finally {
      setDecodingPhoto(false);
    }
  };

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[95vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white border-b border-slate-100">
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
            className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
            aria-label="Fechar leitor"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="relative w-full min-h-[240px] rounded-2xl bg-slate-950 overflow-hidden flex items-center justify-center">
            <div
              id={containerId}
              className={`w-full [&_video]:w-full [&_video]:h-auto [&_video]:max-h-[340px] [&_video]:block [&_img]:hidden ${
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
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 gap-3 text-slate-200">
                <AlertCircle size={26} className="text-amber-400" />
                <p className="text-xs leading-relaxed">{cameraError}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRetryTick((n) => n + 1)}
                  className="bg-white/10 border-white/20 text-white hover:bg-white/20"
                >
                  <RotateCw size={13} className="mr-1.5" /> Tentar novamente
                </Button>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handlePhotoCapture}
          />
          <Button
            type="button"
            variant="outline"
            disabled={decodingPhoto}
            onClick={() => fileInputRef.current?.click()}
            className="w-full h-11 rounded-xl border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 font-semibold"
          >
            <ImagePlus size={16} className="mr-2" />
            {decodingPhoto ? "A ler código da foto…" : "Tirar foto do código (mais preciso)"}
          </Button>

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
    </div>,
    document.body,
  );
}
