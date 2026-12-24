import { supabaseAdmin } from "../supabaseAdmin.ts";
import { resolveUserOrgId } from "./pacingIntegration.ts";

export type HandoffGate = "G1" | "G2" | "G3" | "G4";

export interface HandoffEvaluation {
  triggered: boolean;
  gate?: HandoffGate;
  reason?: string;
  confidence?: number | null;
}

const G1_EXPLICIT_HUMAN = /\b(?:falar|conversar|passa|passar|transfere|transferir|chama|chamar|liga|ligar)\b.{0,24}\b(?:humano|atendente|pessoa real|operador|gerente|equipa|equipe|responsavel|dono|chefe|alguem)\b|\b(?:pessoa real|atendimento humano|quero um humano)\b/i;

const G2_NEGATIVE_SENTIMENT = /\b(?:furios[oa]|indignad[oa]|horrivel|pessim[oa]|lixo|scam|burla|roubaram|ladroes|ladr[aã]o|vergonha|absurdo|enganaram|mentiros[oa]|pessimo atendimento|estou farto|estou farta|muito irritad[oa]|revoltad[oa])\b/i;

const G3_UNCERTAINTY_MARKERS = /\b(?:nao tenho certeza|nao consigo confirmar|nao tenho essa informacao|nao sei dizer com certeza|talvez seja melhor falar com a equipa|prefiro nao confirmar sem verificar)\b/i;

const G4_LEGAL_COMPLAINT_MZ = /\b(?:advogado|advogada|tribunal|policia|pol[ií]cia|inae|reclamacao formal|reclamação formal|processo judicial|queixa crime|ministerio publico|ministério público|denunciar)\b/i;

const IDEMPOTENCY_WINDOW_MS = 5_000;
const recentHandoffs = new Map<string, number>();

function fold(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

/**
 * Evaluates the 4 handoff gates:
 * - G1: explicit request for human (pt-MZ)
 * - G2: severe negative sentiment
 * - G3: measured confidence (finite number) < threshold OR uncertainty markers in AI reply
 *       (confidence === null/undefined is treated as "not measured", NEVER as 0)
 * - G4: legal / formal complaint terms in MZ (advogado, tribunal, polícia, INAE, reclamação formal, processo)
 */
export function evaluateHandoffGates(params: {
  userText: string;
  aiReply?: string | null;
  confidence?: number | null;
  confidenceThreshold?: number;
}): HandoffEvaluation {
  const threshold = params.confidenceThreshold ?? 0.55;
  const userFolded = fold(params.userText || "");
  const replyFolded = fold(params.aiReply || "");

  // G4 first (highest severity)
  if (userFolded && G4_LEGAL_COMPLAINT_MZ.test(userFolded)) {
    return {
      triggered: true,
      gate: "G4",
      reason: "Termos legais ou reclamação formal detetados (escalada imediata).",
      confidence: null,
    };
  }

  // G1 explicit human request
  if (userFolded && G1_EXPLICIT_HUMAN.test(userFolded)) {
    return {
      triggered: true,
      gate: "G1",
      reason: "Cliente pediu explicitamente atendimento humano.",
      confidence: null,
    };
  }

  // G2 severe negative sentiment
  if (userFolded && G2_NEGATIVE_SENTIMENT.test(userFolded)) {
    return {
      triggered: true,
      gate: "G2",
      reason: "Sentimento negativo grave detetado na mensagem do cliente.",
      confidence: null,
    };
  }

  // G3 measured low confidence OR uncertainty markers in AI reply
  // IMPORTANT: confidence === null/undefined means "not measured" — NEVER coerce to 0!
  const hasMeasuredConfidence =
    params.confidence !== null &&
    params.confidence !== undefined &&
    typeof params.confidence === "number" &&
    Number.isFinite(params.confidence);

  if (hasMeasuredConfidence && (params.confidence as number) < threshold) {
    return {
      triggered: true,
      gate: "G3",
      reason: `Confiança medida abaixo do limiar (${(params.confidence as number).toFixed(2)} < ${threshold.toFixed(2)}).`,
      confidence: params.confidence as number,
    };
  }

  if (replyFolded && G3_UNCERTAINTY_MARKERS.test(replyFolded)) {
    return {
      triggered: true,
      gate: "G3",
      reason: "Marcador de incerteza detetado na resposta da IA.",
      confidence: hasMeasuredConfidence ? (params.confidence as number) : null,
    };
  }

  return { triggered: false };
}

export async function recordHandoffGateEvent(params: {
  userId: string;
  organizationId?: string | null;
  contactId?: string | null;
  gate: HandoffGate;
  reason: string;
  messageExcerpt?: string;
  confidence?: number | null;
}): Promise<boolean> {
  const dedupKey = `${params.userId}:${params.contactId || "anon"}:${params.gate}`;
  const now = Date.now();
  const prev = recentHandoffs.get(dedupKey);
  if (prev && now - prev < IDEMPOTENCY_WINDOW_MS) {
    return false; // 5s idempotency window
  }
  recentHandoffs.set(dedupKey, now);

  try {
    const orgId = params.organizationId !== undefined
      ? params.organizationId
      : await resolveUserOrgId(params.userId);
    if (orgId) {
      await supabaseAdmin.from("ai_handoff_events").insert({
        organization_id: orgId,
        contact_id: params.contactId || null,
        gate: params.gate,
        reason: params.reason,
        message_excerpt: (params.messageExcerpt || "").slice(0, 300) || null,
        confidence:
          typeof params.confidence === "number" && Number.isFinite(params.confidence)
            ? params.confidence
            : null,
      });
    }
    if (params.contactId) {
      await supabaseAdmin
        .from("contacts")
        .update({ ai_paused: true })
        .eq("user_id", params.userId)
        .eq("id", params.contactId);
    }
    return true;
  } catch (err) {
    console.warn("[HandoffGates] Failed to persist event:", (err as Error)?.message || err);
    return false;
  }
}
