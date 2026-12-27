import { useEffect, useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { Button } from "./ui/Button";

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "default";
}

type Resolver = (value: boolean) => void;

let listener: ((opts: ConfirmOptions | null, resolve: Resolver | null) => void) | null = null;

/**
 * Abre um modal de confirmação moderno do AgentX em vez de `window.confirm()`.
 * Exemplo:
 *   if (!(await confirmAction({ title: "Eliminar contacto?", description: "Esta ação não pode ser revertida.", variant: "danger" }))) return;
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (!listener) {
    return Promise.resolve(window.confirm(options.description || options.title));
  }
  return new Promise<boolean>((resolve) => {
    listener?.(options, resolve);
  });
}

export function ConfirmDialogHost() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [resolver, setResolver] = useState<Resolver | null>(null);

  useEffect(() => {
    listener = (nextOpts, nextResolve) => {
      setOptions(nextOpts);
      setResolver(() => nextResolve);
    };
    return () => {
      listener = null;
    };
  }, []);

  const close = (result: boolean) => {
    const cb = resolver;
    setOptions(null);
    setResolver(null);
    cb?.(result);
  };

  useEffect(() => {
    if (!options) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [options]);

  if (!options) return null;

  const isDanger = options.variant !== "default";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      onClick={() => close(false)}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isDanger ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-600"
              }`}
            >
              {isDanger ? <Trash2 size={19} /> : <AlertTriangle size={19} />}
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 leading-snug">{options.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{options.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => close(false)}
            className="text-slate-400 hover:text-slate-600 shrink-0"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={() => close(false)}
            className="rounded-xl"
          >
            {options.cancelLabel || "Cancelar"}
          </Button>
          <Button
            type="button"
            onClick={() => close(true)}
            className={`rounded-xl font-bold text-white ${
              isDanger
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {options.confirmLabel || (isDanger ? "Eliminar" : "Confirmar")}
          </Button>
        </div>
      </div>
    </div>
  );
}
