export type SignatureStyle = "smallcaps" | "mono" | "italic" | "script";

export interface AttendantSignatureConfig {
  enabled: boolean;
  name: string;
  style: SignatureStyle;
}

const STORAGE_KEY = "agentx_attendant_signature_cfg";

const SMALL_CAPS: Record<string, string> = {
  a: "ᴀ", b: "ʙ", c: "ᴄ", d: "ᴅ", e: "ᴇ", f: "ꜰ", g: "ɢ", h: "ʜ",
  i: "ɪ", j: "ᴊ", k: "ᴋ", l: "ʟ", m: "ᴍ", n: "ɴ", o: "ᴏ", p: "ᴘ",
  q: "ǫ", r: "ʀ", s: "ꜱ", t: "ᴛ", u: "ᴜ", v: "ᴠ", w: "ᴡ", x: "x",
  y: "ʏ", z: "ᴢ",
  á: "á", à: "à", ã: "ã", â: "â", é: "é", ê: "ê", í: "í", ó: "ó",
  ô: "ô", õ: "õ", ú: "ú", ç: "ᴄ̧",
};

function toSmallCaps(input: string): string {
  return Array.from(input.toLowerCase())
    .map((ch) => SMALL_CAPS[ch] ?? ch)
    .join("");
}

function toMathItalic(input: string): string {
  let out = "";
  for (const ch of input) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 65 && code <= 90) {
      out += String.fromCodePoint(0x1d434 + (code - 65));
    } else if (code >= 97 && code <= 122) {
      // 'h' in Mathematical Italic Small H is U+210E
      out += code === 104 ? "ℎ" : String.fromCodePoint(0x1d44e + (code - 97));
    } else {
      out += ch;
    }
  }
  return out;
}

export function formatAttendantSignature(name: string, style: SignatureStyle): string {
  const clean = name.trim().slice(0, 48);
  if (!clean) return "";
  switch (style) {
    case "mono":
      return `\`— ${clean}\``;
    case "italic":
      return `_— ${clean}_`;
    case "script":
      return `— ${toMathItalic(clean)}`;
    case "smallcaps":
    default:
      return `— ${toSmallCaps(clean)}`;
  }
}

export function applyAttendantSignature(
  messageText: string,
  config: AttendantSignatureConfig,
): string {
  const trimmed = messageText.trim();
  if (!trimmed || !config.enabled) return trimmed;
  const sig = formatAttendantSignature(config.name, config.style);
  if (!sig) return trimmed;
  if (trimmed.endsWith(sig)) return trimmed;
  return `${trimmed}\n\n${sig}`;
}

export function loadSignatureConfig(fallbackName = ""): AttendantSignatureConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AttendantSignatureConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        name: typeof parsed.name === "string" ? parsed.name : fallbackName,
        style:
          parsed.style === "mono" ||
          parsed.style === "italic" ||
          parsed.style === "script" ||
          parsed.style === "smallcaps"
            ? parsed.style
            : "smallcaps",
      };
    }
  } catch {
    // ignore storage errors
  }
  return { enabled: false, name: fallbackName, style: "smallcaps" };
}

export function saveSignatureConfig(config: AttendantSignatureConfig) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export const SIGNATURE_STYLE_OPTIONS: Array<{ id: SignatureStyle; label: string; sample: (name: string) => string }> = [
  { id: "smallcaps", label: "Pequenas", sample: (n) => formatAttendantSignature(n || "Atendente", "smallcaps") },
  { id: "script", label: "Elegante", sample: (n) => formatAttendantSignature(n || "Atendente", "script") },
  { id: "mono", label: "Monoespaçada", sample: (n) => formatAttendantSignature(n || "Atendente", "mono") },
  { id: "italic", label: "Itálico WA", sample: (n) => formatAttendantSignature(n || "Atendente", "italic") },
];
