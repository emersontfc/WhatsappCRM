import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

export function AxPageHeader({
  title,
  subtitle,
  badge,
  actions,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:items-center justify-between gap-3",
        className
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {title}
          </h2>
          {badge}
        </div>
        {subtitle && (
          <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}

export function AxStatCard({
  label,
  value,
  hint,
  hintTone = "muted",
  icon: Icon,
  footer,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  hintTone?: "emerald" | "amber" | "muted";
  icon?: LucideIcon;
  footer?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-2.5 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
        {Icon && (
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-50 text-emerald-600 shrink-0">
            <Icon size={15} />
          </span>
        )}
      </div>
      <div className="space-y-1">
        <p className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 leading-none tabular-nums truncate">
          {value}
        </p>
        {hint && (
          <p
            className={cn(
              "text-[11px] font-medium truncate",
              hintTone === "emerald"
                ? "text-emerald-600"
                : hintTone === "amber"
                  ? "text-amber-600"
                  : "text-slate-400"
            )}
          >
            {hint}
          </p>
        )}
      </div>
      {footer}
    </div>
  );
}

export function AxSectionCard({
  title,
  subtitle,
  action,
  children,
  className,
  contentClassName,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className={cn("p-5", contentClassName)}>{children}</div>
    </section>
  );
}

export function AxEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center gap-2">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-400">
        <Icon size={18} />
      </span>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description && (
        <p className="text-xs text-slate-500 max-w-xs">{description}</p>
      )}
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
