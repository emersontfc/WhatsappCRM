import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { supabaseAdmin } from "../supabaseAdmin.ts";

export type PromptOrder = "yes_first" | "no_first";

export function choosePromptOrder(traceId: string): PromptOrder {
  const digest = crypto.createHash("sha256").update(traceId, "utf8").digest();
  return digest[0] % 2 === 0 ? "yes_first" : "no_first";
}

function scrubPii(text: string): string {
  return text
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "[email]")
    .replace(/\+?\d[\d\s()-]{6,}\d/g, "[telefone]")
    .trim();
}

function getGenAI(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return new GoogleGenAI({ apiKey: key });
}

export interface FlywheelRunResult {
  evaluated: number;
  yesCount: number;
  noCount: number;
  proposalsCreated: number;
  skippedNoKey: boolean;
}

/**
 * Evaluates the last completed turn per contact not yet present in ai_flywheel_verdicts.
 * Uses deterministic yes_first / no_first order from trace_id hash to reduce position bias.
 * When verdict === 'no', distills a short (<= 3 lines, PII-free) bullet into ai_flywheel_proposals
 * with status='pending'. NEVER applies proposals automatically.
 */
export async function runFlywheelEvaluation(params: {
  userId: string;
  organizationId: string;
  limit?: number;
}): Promise<FlywheelRunResult> {
  const ai = getGenAI();
  if (!ai) {
    return { evaluated: 0, yesCount: 0, noCount: 0, proposalsCreated: 0, skippedNoKey: true };
  }

  const limit = Math.min(20, Math.max(1, params.limit ?? 10));
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";

  const { data: recentMsgs } = await supabaseAdmin
    .from("messages")
    .select("contact_id, msg_id, type, text, timestamp")
    .eq("user_id", params.userId)
    .not("contact_id", "is", null)
    .not("text", "is", null)
    .order("timestamp", { ascending: false })
    .limit(120);

  if (!recentMsgs?.length) {
    return { evaluated: 0, yesCount: 0, noCount: 0, proposalsCreated: 0, skippedNoKey: false };
  }

  // Group last completed turn (inbound + following outbound) per contact
  const byContact = new Map<string, typeof recentMsgs>();
  for (const m of recentMsgs) {
    const cid = String(m.contact_id);
    if (!byContact.has(cid)) byContact.set(cid, []);
    byContact.get(cid)!.push(m);
  }

  const { data: existingVerdicts } = await supabaseAdmin
    .from("ai_flywheel_verdicts")
    .select("trace_id")
    .eq("organization_id", params.organizationId)
    .limit(500);
  const judgedTraces = new Set((existingVerdicts ?? []).map((v: any) => String(v.trace_id)));

  let evaluated = 0;
  let yesCount = 0;
  let noCount = 0;
  let proposalsCreated = 0;

  for (const [contactId, msgs] of byContact.entries()) {
    if (evaluated >= limit) break;
    const chrono = [...msgs].reverse();
    const lastOutIdx = [...chrono].map((m) => m.type).lastIndexOf("outbound");
    if (lastOutIdx <= 0) continue;
    const agentMsg = chrono[lastOutIdx];
    const userMsg = [...chrono.slice(0, lastOutIdx)].reverse().find((m) => m.type !== "outbound");
    if (!userMsg || !agentMsg) continue;

    const traceId = String(agentMsg.msg_id || `${contactId}:${agentMsg.timestamp}`);
    if (judgedTraces.has(traceId)) continue; // Never bill judge twice for same turn

    const order = choosePromptOrder(traceId);
    const optionsLine =
      order === "yes_first"
        ? 'Responde apenas com JSON: {"verdict":"yes"|"no","rationale":"frase curta"}'
        : 'Responde apenas com JSON: {"verdict":"no"|"yes","rationale":"frase curta"}';

    const judgePrompt = [
      "És um avaliador de qualidade de atendimento no WhatsApp (pt-MZ).",
      `Cliente: "${scrubPii(String(userMsg.text || "")).slice(0, 400)}"`,
      `Agente: "${scrubPii(String(agentMsg.text || "")).slice(0, 500)}"`,
      "A resposta do agente respondeu corretamente, com clareza, sem inventar dados e em tom humano?",
      optionsLine,
    ].join("\n");

    try {
      const resp = await ai.models.generateContent({ model, contents: judgePrompt });
      const raw = (resp?.text || "").replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
      const parsed = JSON.parse(raw);
      const verdict: "yes" | "no" = parsed?.verdict === "yes" ? "yes" : "no";
      const rationale = scrubPii(String(parsed?.rationale || "")).slice(0, 240);

      const { data: verdictRow, error: vErr } = await supabaseAdmin
        .from("ai_flywheel_verdicts")
        .insert({
          organization_id: params.organizationId,
          contact_id: contactId,
          trace_id: traceId,
          prompt_order: order,
          verdict,
          rationale,
        })
        .select("id")
        .single();
      if (vErr) continue;

      evaluated++;
      judgedTraces.add(traceId);

      if (verdict === "yes") {
        yesCount++;
      } else {
        noCount++;
        // Distill a short bullet (<= 3 lines, no PII) and save as pending proposal (NEVER auto-apply!)
        const distillPrompt = [
          "Destila UMA regra curta de melhoria (máximo 3 linhas, sem nomes, telefones nem emails) para o agente não repetir esta falha.",
          `Motivo: ${rationale}`,
          `Pergunta: ${scrubPii(String(userMsg.text || "")).slice(0, 250)}`,
          `Resposta criticada: ${scrubPii(String(agentMsg.text || "")).slice(0, 250)}`,
        ].join("\n");
        const distill = await ai.models.generateContent({ model, contents: distillPrompt });
        const bullet = scrubPii(String(distill?.text || rationale))
          .split("\n")
          .slice(0, 3)
          .join("\n")
          .slice(0, 400);
        if (bullet) {
          const { error: pErr } = await supabaseAdmin.from("ai_flywheel_proposals").insert({
            organization_id: params.organizationId,
            verdict_id: verdictRow.id,
            bullet,
            status: "pending",
          });
          if (!pErr) proposalsCreated++;
        }
      }
    } catch (err) {
      console.warn("[Flywheel] Evaluation skipped for trace:", traceId, (err as Error)?.message || err);
    }
  }

  return { evaluated, yesCount, noCount, proposalsCreated, skippedNoKey: false };
}
