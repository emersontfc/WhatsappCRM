import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { decrypt } from "../agentManager.ts";

export const DEFAULT_EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-001";
export const DEFAULT_EMBEDDING_DIMS = 768;
export const DEFAULT_SEARCH_THRESHOLD = 0.4;
export const NEAR_MISS_LOWER_BOUND = 0.3;

const MAX_CHUNK_CHARS = 1500;
const CHUNK_OVERLAP_CHARS = 200;

export interface TextChunk {
  index: number;
  content: string;
  contentHash: string;
}

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function splitLongPieceBySentence(text: string, maxChars: number): string[] {
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const parts: string[] = [];
  let buf = "";

  for (const s of sentences) {
    if ((buf ? `${buf} ${s}` : s).length <= maxChars) {
      buf = buf ? `${buf} ${s}` : s;
      continue;
    }
    if (buf) {
      parts.push(buf);
      buf = "";
    }
    if (s.length <= maxChars) {
      buf = s;
    } else {
      // Hard cut on nearest space
      let remaining = s;
      while (remaining.length > maxChars) {
        let cut = remaining.lastIndexOf(" ", maxChars);
        if (cut <= 0) cut = maxChars;
        parts.push(remaining.slice(0, cut).trim());
        remaining = remaining.slice(cut).trim();
      }
      if (remaining) buf = remaining;
    }
  }
  if (buf) parts.push(buf);
  return parts;
}

/**
 * Pure chunker:
 * - normalizes CRLF -> \n
 * - splits by paragraphs (\n\n+)
 * - subdivides > 1500 chars by sentence (and hard-cuts remainder on space)
 * - applies 200-char overlap between consecutive chunks
 * - deduplicates by SHA-256 content_hash
 */
export function chunkText(raw: string): TextChunk[] {
  if (!raw || typeof raw !== "string") return [];
  const normalized = raw.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const rawBlocks: string[] = [];

  for (const p of paragraphs) {
    if (p.length <= MAX_CHUNK_CHARS) {
      rawBlocks.push(p);
    } else {
      rawBlocks.push(...splitLongPieceBySentence(p, MAX_CHUNK_CHARS));
    }
  }

  const merged: string[] = [];
  let current = "";
  for (const block of rawBlocks) {
    const candidate = current ? `${current}\n\n${block}` : block;
    if (candidate.length <= MAX_CHUNK_CHARS) {
      current = candidate;
    } else {
      if (current) merged.push(current);
      const overlap = current.length > CHUNK_OVERLAP_CHARS
        ? current.slice(-CHUNK_OVERLAP_CHARS).trimStart()
        : "";
      const next = overlap && (overlap.length + block.length + 2 <= MAX_CHUNK_CHARS)
        ? `${overlap}\n\n${block}`
        : block;
      current = next;
    }
  }
  if (current) merged.push(current);

  const seen = new Set<string>();
  const out: TextChunk[] = [];
  for (const content of merged) {
    const trimmed = content.trim();
    if (!trimmed) continue;
    const hash = sha256(trimmed);
    if (seen.has(hash)) continue;
    seen.add(hash);
    out.push({ index: out.length, content: trimmed, contentHash: hash });
  }
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return Number.NaN;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return Number.NaN;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export async function resolveGeminiApiKey(userId?: string | null, organizationId?: string | null): Promise<string | null> {
  const envKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  if (envKey) return envKey;

  if (userId) {
    const { data } = await supabaseAdmin
      .from("agents")
      .select("api_key, provider")
      .eq("user_id", userId)
      .eq("provider", "gemini")
      .not("api_key", "is", null)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data?.api_key) {
      try {
        const plain = decrypt(String(data.api_key)).trim();
        if (plain) return plain;
      } catch {}
    }
  }

  if (organizationId) {
    const { data: members } = await supabaseAdmin
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", organizationId)
      .eq("status", "active")
      .limit(5);
    const ids = (members ?? []).map((m: any) => m.user_id).filter(Boolean);
    if (ids.length) {
      const { data } = await supabaseAdmin
        .from("agents")
        .select("api_key")
        .in("user_id", ids)
        .eq("provider", "gemini")
        .not("api_key", "is", null)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data?.api_key) {
        try {
          const plain = decrypt(String(data.api_key)).trim();
          if (plain) return plain;
        } catch {}
      }
    }
  }
  return null;
}

export async function generateEmbedding(
  text: string,
  model = DEFAULT_EMBEDDING_MODEL,
  apiKey?: string | null
): Promise<{ values: number[]; model: string; dims: number } | null> {
  const resolvedKey = apiKey?.trim() || process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  if (!resolvedKey) return null;
  const ai = new GoogleGenAI({ apiKey: resolvedKey });
  try {
    const res = await ai.models.embedContent({
      model,
      contents: text,
      config: { outputDimensionality: DEFAULT_EMBEDDING_DIMS },
    });
    const values = res?.embeddings?.[0]?.values;
    if (!Array.isArray(values) || !values.length) return null;
    return { values, model, dims: values.length };
  } catch (err) {
    console.warn("[KnowledgeRAG] embedContent failed:", (err as Error)?.message || err);
    return null;
  }
}

export function classifySearchOutcome(params: {
  topScore: number | null;
  authorKind: "human" | "ai";
  threshold?: number;
}): { normalizedScore: number; nearMiss: boolean } {
  const threshold = params.threshold ?? DEFAULT_SEARCH_THRESHOLD;
  // Treat null as NaN (never 0)
  const normalizedScore =
    params.topScore === null || params.topScore === undefined || !Number.isFinite(Number(params.topScore))
      ? Number.NaN
      : Number(params.topScore);
  const nearMiss =
    params.authorKind === "ai" &&
    Number.isFinite(normalizedScore) &&
    normalizedScore >= NEAR_MISS_LOWER_BOUND &&
    normalizedScore < threshold;
  return { normalizedScore, nearMiss };
}

/**
 * Reindexes a single knowledge source safely:
 * - creates a new inactive version
 * - stores chunks + embeddings (with embedding_model & embedding_dims)
 * - deactivates old active version for THIS knowledge_source_id FIRST (never global!)
 * - activates the new version (respecting unique partial index ai_kbv_uma_ativa_por_fonte)
 */
export async function reindexKnowledgeSource(params: {
  organizationId: string;
  sourceId: string;
  content: string;
  embeddingModel?: string;
  userId?: string;
}): Promise<{ versionId: string; versionNumber: number; chunkCount: number; embeddingModel: string; embeddedCount: number }> {
  const { organizationId, sourceId, content, userId } = params;
  const embeddingModel = params.embeddingModel || DEFAULT_EMBEDDING_MODEL;
  const apiKey = await resolveGeminiApiKey(userId, organizationId);
  const chunks = chunkText(content);
  const contentHash = sha256(content.replace(/\r\n?/g, "\n").trim());

  const { data: latest } = await supabaseAdmin
    .from("ai_knowledge_versions")
    .select("version_number")
    .eq("organization_id", organizationId)
    .eq("knowledge_source_id", sourceId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersionNumber = Number(latest?.version_number || 0) + 1;

  const { data: version, error: vErr } = await supabaseAdmin
    .from("ai_knowledge_versions")
    .insert({
      organization_id: organizationId,
      knowledge_source_id: sourceId,
      version_number: nextVersionNumber,
      content_hash: contentHash,
      embedding_model: embeddingModel,
      embedding_dims: DEFAULT_EMBEDDING_DIMS,
      chunk_count: chunks.length,
      is_active: false,
    })
    .select("id")
    .single();
  if (vErr || !version) throw vErr || new Error("Não foi possível criar nova versão.");

  let embeddedCount = 0;
  if (chunks.length > 0) {
    const rows = [];
    for (const chunk of chunks) {
      const emb = await generateEmbedding(chunk.content, embeddingModel, apiKey);
      if (emb) embeddedCount++;
      rows.push({
        organization_id: organizationId,
        knowledge_source_id: sourceId,
        version_id: version.id,
        chunk_index: chunk.index,
        content: chunk.content,
        content_hash: chunk.contentHash,
        embedding_model: embeddingModel,
        embedding_dims: emb?.dims ?? DEFAULT_EMBEDDING_DIMS,
        embedding: emb ? emb.values : null,
      });
    }
    const { error: cErr } = await supabaseAdmin.from("ai_knowledge_chunks").insert(rows);
    if (cErr) throw cErr;
  }

  // Deactivate previous active version for THIS source FIRST (satisfies ai_kbv_uma_ativa_por_fonte)
  const { error: deactivateErr } = await supabaseAdmin
    .from("ai_knowledge_versions")
    .update({ is_active: false })
    .eq("organization_id", organizationId)
    .eq("knowledge_source_id", sourceId)
    .eq("is_active", true);
  if (deactivateErr) throw deactivateErr;

  const { error: activateErr } = await supabaseAdmin
    .from("ai_knowledge_versions")
    .update({ is_active: true })
    .eq("organization_id", organizationId)
    .eq("id", version.id);
  if (activateErr) throw activateErr;

  return {
    versionId: version.id,
    versionNumber: nextVersionNumber,
    chunkCount: chunks.length,
    embeddingModel,
    embeddedCount,
  };
}

function parseVector(raw: unknown): number[] | null {
  if (Array.isArray(raw)) return raw.map(Number).filter(Number.isFinite);
  if (typeof raw === "string" && raw.trim().startsWith("[")) {
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map(Number).filter(Number.isFinite) : null;
    } catch {
      return null;
    }
  }
  return null;
}

export async function searchKnowledge(params: {
  organizationId: string;
  query: string;
  authorKind: "human" | "ai";
  threshold?: number;
  limit?: number;
  embeddingModel?: string;
  userId?: string;
}): Promise<{
  results: Array<{ id: string; sourceId: string; content: string; score: number }>;
  topScore: number | null;
  nearMiss: boolean;
  embeddingModel: string;
}> {
  const { organizationId, query, authorKind, userId } = params;
  const threshold = params.threshold ?? DEFAULT_SEARCH_THRESHOLD;
  const limit = params.limit ?? 5;
  const embeddingModel = params.embeddingModel || DEFAULT_EMBEDDING_MODEL;
  const apiKey = await resolveGeminiApiKey(userId, organizationId);

  // Fetch only active versions for this org
  const { data: activeVersions } = await supabaseAdmin
    .from("ai_knowledge_versions")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .eq("embedding_model", embeddingModel);

  const versionIds = (activeVersions ?? []).map((v: any) => v.id);
  let scored: Array<{ id: string; sourceId: string; content: string; score: number }> = [];

  if (versionIds.length > 0) {
    const { data: chunks } = await supabaseAdmin
      .from("ai_knowledge_chunks")
      .select("id, knowledge_source_id, content, embedding, embedding_model")
      .eq("organization_id", organizationId)
      .eq("embedding_model", embeddingModel)
      .in("version_id", versionIds)
      .limit(250);

    const queryEmb = await generateEmbedding(query, embeddingModel, apiKey);
    if (queryEmb && chunks?.length) {
      for (const c of chunks as any[]) {
        const vec = parseVector(c.embedding);
        if (!vec || vec.length !== queryEmb.values.length) continue;
        const score = cosineSimilarity(queryEmb.values, vec);
        if (Number.isFinite(score)) {
          scored.push({
            id: c.id,
            sourceId: c.knowledge_source_id,
            content: c.content,
            score,
          });
        }
      }
      scored.sort((a, b) => b.score - a.score);
    }
  }

  const topScore = scored.length > 0 ? scored[0].score : null;
  const { normalizedScore, nearMiss } = classifySearchOutcome({ topScore, authorKind, threshold });
  const hits = scored.filter((r) => r.score >= threshold);

  // Record every search in knowledge_searches (treat NaN as null in SQL)
  try {
    await supabaseAdmin.from("knowledge_searches").insert({
      organization_id: organizationId,
      query: query.slice(0, 500),
      author_kind: authorKind,
      embedding_model: embeddingModel,
      hits: hits.length,
      top_score: Number.isFinite(normalizedScore) ? Number(normalizedScore.toFixed(4)) : null,
      near_miss: nearMiss,
    });
  } catch (err) {
    console.warn("[KnowledgeRAG] Failed to log search:", (err as Error)?.message || err);
  }

  return {
    results: hits.slice(0, limit).map((r) => ({ ...r, score: Number(r.score.toFixed(4)) })),
    topScore: Number.isFinite(normalizedScore) ? Number(normalizedScore.toFixed(4)) : null,
    nearMiss,
    embeddingModel,
  };
}
