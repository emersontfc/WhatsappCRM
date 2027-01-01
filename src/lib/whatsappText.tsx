import React from "react";

/**
 * Safely renders WhatsApp-style inline formatting (*bold*, _italic_, ~strike~, `mono`)
 * as React nodes (never uses dangerouslySetInnerHTML).
 */
export function renderWhatsAppText(text: string | null | undefined): React.ReactNode {
  if (!text) return null;
  const pattern = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`)/g;
  const parts = text.split(pattern);
  if (parts.length === 1) return text;

  return parts.map((part, idx) => {
    if (part.length >= 2) {
      if (part.startsWith("*") && part.endsWith("*")) {
        return <strong key={idx} className="font-bold">{part.slice(1, -1)}</strong>;
      }
      if (part.startsWith("_") && part.endsWith("_")) {
        return <em key={idx} className="italic">{part.slice(1, -1)}</em>;
      }
      if (part.startsWith("~") && part.endsWith("~")) {
        return <s key={idx} className="line-through opacity-80">{part.slice(1, -1)}</s>;
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code key={idx} className="font-mono text-[0.92em] bg-black/10 px-1 py-0.5 rounded">
            {part.slice(1, -1)}
          </code>
        );
      }
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function formatMT(value: number | string | null | undefined, currency = "MT"): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return `0 ${currency}`;
  const formatted = num.toLocaleString("pt-MZ", {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${formatted} ${currency}`;
}

export function formatDateMZ(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat("pt-MZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Africa/Maputo",
  }).format(d);
}
