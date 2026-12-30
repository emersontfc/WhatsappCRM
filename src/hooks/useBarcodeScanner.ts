import { useEffect, useRef } from "react";

export function playScanBeep(success = true) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = success ? 1046 : 310;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.09 : 0.18));
    osc.onended = () => void ctx.close().catch(() => {});
  } catch {
    // Ignore audio errors on locked devices
  }
}

interface UseBarcodeScannerOptions {
  enabled: boolean;
  onScan: (code: string) => void;
  minLength?: number;
  maxIntervalMs?: number;
  /** Allow scans even when focus is inside a search input (but still ignore regular typing) */
  allowInInputs?: boolean;
}

/**
 * Listens for rapid HID keyboard bursts from USB/Bluetooth barcode readers
 * (typically <55ms between characters ending with Enter).
 */
export function useBarcodeScanner({
  enabled,
  onScan,
  minLength = 4,
  maxIntervalMs = 65,
  allowInInputs = false,
}: UseBarcodeScannerOptions) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = "";
    let lastKeyTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable);

      if (isEditable && !allowInInputs) return;

      const now = Date.now();
      if (now - lastKeyTime > maxIntervalMs) {
        buffer = "";
      }
      lastKeyTime = now;

      if (e.key === "Enter") {
        const code = buffer.trim();
        buffer = "";
        if (code.length >= minLength) {
          e.preventDefault();
          onScanRef.current(code);
        }
        return;
      }

      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, minLength, maxIntervalMs, allowInInputs]);
}
