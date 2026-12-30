import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, ImagePlus, Keyboard, ScanBarcode, X, AlertCircle, RotateCw } from "lucide-react";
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

const QUAGGA_READERS = [
  "ean_reader",
  "ean_8_reader",
  "upc_reader",
  "upc_e_reader",
  "code_128_reader",
  "code_39_reader",
  "i2of5_reader",
];

function getAverageError(decodedCodes?: Array<{ error?: number }>): number {
  if (!decodedCodes || !decodedCodes.length) return 1;
  const errs = decodedCodes
    .map((c) => c.error)
    .filter((e): e is number => typeof e === "number" && Number.isFinite(e));
  if (!errs.length) return 1;
  return errs.reduce((a, b) => a + b, 0) / errs.length;
}

async function fileToResizedDataUrl(file: File, maxWidth = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read_error"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("img_error"));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("canvas_error"));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.9));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = "Ler código de barras",
  subtitle = "Aponta a câmara do telemóvel para as barras pretas.",
  continuous = false,
}: BarcodeScannerModalProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const streakRef = useRef<{ code: string; count: number }>({ code: "", count: 0 });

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
      streakRef.current = { code: "", count: 0 };
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    let cancelled = false;
    let quaggaMod: any = null;

    const focusTimer = setTimeout(() => {
      if (window.matchMedia?.("(pointer: fine)").matches) {
        inputRef.current?.focus();
      }
    }, 180);

    const stopQuagga = () => {
      if (!quaggaMod) return;
      try {
        quaggaMod.offDetected();
      } catch {
        // ignore
      }
      try {
        quaggaMod.stop();
      } catch {
        // ignore
      }
    };

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError("A câmara ao vivo não está disponível neste navegador. Usa o leitor USB ou digita o código.");
          return;
        }
        const target = viewportRef.current;
        if (!target) return;

        const mod = await import("@ericblade/quagga2");
        if (cancelled) return;
        const Quagga = (mod as any).default || mod;
        quaggaMod = Quagga;

        await new Promise<void>((resolve, reject) => {
          Quagga.init(
            {
              inputStream: {
                type: "LiveStream",
                target,
                constraints: {
                  facingMode: "environment",
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
              },
              locator: {
                patchSize: "medium",
                halfSample: true,
              },
              numOfWorkers: navigator.hardwareConcurrency ? Math.min(2, navigator.hardwareConcurrency) : 1,
              frequency: 10,
              decoder: {
                readers: QUAGGA_READERS,
              },
              locate: true,
            },
            (err: any) => {
              if (err) reject(err);
              else resolve();
            },
          );
        });

        if (cancelled) {
          stopQuagga();
          return;
        }

        Quagga.onDetected((result: any) => {
          if (cancelled) return;
          const code = String(result?.codeResult?.code || "").trim();
          if (code.length < 4) return;
          const avgErr = getAverageError(result?.codeResult?.decodedCodes);
          if (avgErr > 0.25) return;

          // Require 2 consistent reads to avoid misreading random digits
          if (streakRef.current.code === code) {
            streakRef.current.count += 1;
          } else {
            streakRef.current = { code, count: 1 };
          }
          if (streakRef.current.count >= 2 || avgErr < 0.1) {
            streakRef.current = { code: "", count: 0 };
            emitCode(code);
          }
        });

        Quagga.start();
        setCameraActive(true);
        setCameraError(null);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err || "");
        if (/permission|denied|notallowed/i.test(msg)) {
          setCameraError("Permissão da câmara recusada. Permite o acesso ou usa 'Tirar foto do código'.");
        } else if (/notfound|no camera|requested device/i.test(msg)) {
          setCameraError("Nenhuma câmara detetada. Usa o leitor USB/Bluetooth ou digita o código abaixo.");
        } else {
          setCameraError("Não foi possível iniciar a câmara ao vivo. Tenta novamente ou tira uma foto.");
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      stopQuagga();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, continuous, retryTick]);

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setDecodingPhoto(true);
    setCameraError(null);
    try {
      const dataUrl = await fileToResizedDataUrl(file, 1024);
      const mod = await import("@ericblade/quagga2");
      const Quagga = (mod as any).default || mod;

      const decoded = await new Promise<string | null>((resolve) => {
        Quagga.decodeSingle(
          {
            src: dataUrl,
            numOfWorkers: 0,
            inputStream: { size: 1024 },
            locator: { patchSize: "large", halfSample: false },
            decoder: { readers: QUAGGA_READERS },
            locate: true,
          },
          (result: any) => {
            const code = result?.codeResult?.code;
            resolve(code && String(code).trim().length >= 4 ? String(code).trim() : null);
          },
        );
      });

      if (decoded) {
        emitCode(decoded);
      } else {
        playScanBeep(false);
        setCameraError("Não encontrei as barras nessa foto. Aproxima mais, foca bem nas linhas pretas e evita reflexo.");
      }
    } catch {
      playScanBeep(false);
      setCameraError("Erro ao processar a foto. Tenta novamente ou digita o número abaixo.");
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

        <div className="p-4 sm:p-5 space-y-3.5">
          <div className="relative w-full min-h-[240px] rounded-2xl bg-slate-950 overflow-hidden flex items-center justify-center">
            <div
              ref={viewportRef}
              className={`w-full relative [&_video]:w-full [&_video]:h-auto [&_video]:max-h-[320px] [&_video]:block [&_canvas]:absolute [&_canvas]:inset-0 [&_canvas]:w-full [&_canvas]:h-full ${
                cameraActive ? "opacity-100" : "opacity-0"
              }`}
            />
            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-[86%] h-20 rounded-xl border-2 border-emerald-400/90 relative">
                  <div className="absolute left-2 right-2 top-1/2 h-0.5 bg-emerald-400 animate-pulse" />
                </div>
              </div>
            )}
            {!cameraActive && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 gap-2 pointer-events-none">
                <Camera size={28} className="animate-pulse" />
                <span className="text-xs">A iniciar câmara do telemóvel…</span>
              </div>
            )}
            {cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 gap-3 text-slate-200 bg-slate-950/90">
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
            className="w-full h-10 rounded-xl border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 font-semibold text-xs"
          >
            <ImagePlus size={15} className="mr-1.5" />
            {decodingPhoto ? "A ler barras da foto…" : "Alternativa: tirar foto do código"}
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
