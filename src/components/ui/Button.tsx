import * as React from "react";
import { cn } from "../../lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "glow" | "gradient" | "default";
  size?: "sm" | "md" | "lg" | "icon";
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => {
    const variants: Record<string, string> = {
      default: "bg-emerald-500 text-white hover:bg-emerald-600 shadow-xs",
      primary: "bg-emerald-500 text-white hover:bg-emerald-600 shadow-xs",
      secondary: "bg-slate-900 text-white hover:bg-slate-800 shadow-xs",
      outline: "border border-slate-200 bg-white hover:bg-slate-50 text-slate-800",
      ghost: "bg-transparent hover:bg-slate-100 text-slate-600 hover:text-slate-900",
      danger: "bg-rose-600 text-white hover:bg-rose-700 shadow-xs",
      glow: "bg-emerald-500 text-white shadow-[0_6px_18px_-6px_rgba(16,185,129,0.55)] hover:bg-emerald-600",
      gradient: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs",
    };

    const sizes: Record<string, string> = {
      sm: "h-8 px-3 text-xs",
      md: "h-9 px-4 py-2 text-xs sm:text-sm",
      lg: "h-11 px-6 text-sm",
      icon: "h-9 w-9 p-0",
    };

    return (
      <button
        ref={ref}
        type={props.type || "button"}
        className={cn(
          "inline-flex items-center justify-center rounded-xl font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] cursor-pointer",
          variants[variant] || variants.primary,
          sizes[size] || sizes.md,
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";

export { Button };
