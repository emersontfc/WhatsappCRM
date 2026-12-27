import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { resolveGeminiApiKey } from "./knowledgeRag.ts";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB safety limit
const TRANSCRIPTION_MODELS = [
  process.env.GEMINI_AUDIO_MODEL?.trim() || "gemini-2.5-flash",
  process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-flash-latest",
  "gemini-2.0-flash",
];

function normalizeMimeType(raw?: string | null): string {
  const base = String(raw || "audio/ogg").split(";")[0].trim().toLowerCase();
  if (base.startsWith("audio/")) return base;
  return "audio/ogg";
}

/**
 * Transcreve uma nota de voz guardada em `/uploads/...` usando o Gemini.
 * Devolve `null` em silêncio se não houver chave configurada, ficheiro inválido ou erro de rede.
 */
export async function transcribeVoiceNote(
  userId: string,
  mediaUrl: string,
  mimetype?: string | null
): Promise<string | null> {
  try {
    if (!mediaUrl || !mediaUrl.startsWith("/uploads/")) return null;
    const filename = path.basename(mediaUrl);
    const uploadsDir = path.join(process.cwd(), "uploads");
    const fullPath = path.join(uploadsDir, filename);

    if (!fs.existsSync(fullPath)) {
      console.warn(`[AudioTranscribe] Ficheiro não encontrado: ${fullPath}`);
      return null;
    }
    const stat = fs.statSync(fullPath);
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_AUDIO_BYTES) {
      console.warn(`[AudioTranscribe] Tamanho inválido (${stat.size} bytes): ${filename}`);
      return null;
    }

    const apiKey = await resolveGeminiApiKey(userId);
    if (!apiKey) {
      console.warn(`[AudioTranscribe] Sem chave Gemini configurada para user ${userId}.`);
      return null;
    }

    const buffer = fs.readFileSync(fullPath);
    const base64Audio = buffer.toString("base64");
    const mimeType = normalizeMimeType(mimetype);
    const ai = new GoogleGenAI({ apiKey });
    console.log(`[AudioTranscribe] A transcrever ${filename} (${stat.size} bytes, ${mimeType}) para user ${userId}...`);

    for (const model of TRANSCRIPTION_MODELS) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    data: base64Audio,
                    mimeType,
                  },
                },
                {
                  text: "Transcreve exatamente o que foi dito neste áudio (normalmente em português de Moçambique). Responde APENAS com o texto transcrito, sem aspas, sem introduções e sem explicações. Se não houver fala audível, responde exatamente: [silêncio]",
                },
              ],
            },
          ],
        });

        const transcript = String(res?.text || "").trim();
        if (!transcript || transcript.toLowerCase() === "[silêncio]" || transcript.toLowerCase() === "[silencio]") {
          console.warn(`[AudioTranscribe] Sem fala detetada (${model}): "${transcript}"`);
          return null;
        }
        return transcript.slice(0, 2000);
      } catch (err: any) {
        const msg = String(err?.message || err);
        console.warn(`[AudioTranscribe] Falha com ${model}: ${msg}`);
        if (/not found|404|unsupported|429|503|quota|rate|overloaded/i.test(msg)) continue;
        return null;
      }
    }
    return null;
  } catch (err: any) {
    console.warn("[AudioTranscribe] Erro inesperado:", err?.message || err);
    return null;
  }
}
