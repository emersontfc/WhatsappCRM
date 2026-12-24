import express from "express";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { resolveUserOrgId } from "../services/pacingIntegration.ts";
import { reindexKnowledgeSource, searchKnowledge, DEFAULT_SEARCH_THRESHOLD } from "../services/knowledgeRag.ts";
import { runFlywheelEvaluation } from "../services/aiFlywheel.ts";

async function getOrgOrRespond(req: any, res: express.Response): Promise<string | null> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, error: "Não autenticado." });
    return null;
  }
  const orgId = await resolveUserOrgId(userId);
  if (!orgId) {
    res.status(400).json({ success: false, error: "Organização não encontrada para esta conta." });
    return null;
  }
  return orgId;
}

export const knowledgeRoutes = express.Router();

// List knowledge sources for the authenticated org
knowledgeRoutes.get("/sources", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const { data: sources, error } = await supabaseAdmin
      .from("ai_knowledge_sources")
      .select("id, title, kind, content, is_active, created_at, updated_at")
      .eq("organization_id", orgId)
      .order("updated_at", { ascending: false });

    if (error) throw error;

    const { data: activeVersions } = await supabaseAdmin
      .from("ai_knowledge_versions")
      .select("knowledge_source_id, version_number, chunk_count, embedding_model, created_at")
      .eq("organization_id", orgId)
      .eq("is_active", true);

    const verMap = new Map<string, any>();
    for (const v of activeVersions ?? []) {
      verMap.set(String((v as any).knowledge_source_id), v);
    }

    const enriched = (sources ?? []).map((s: any) => ({
      ...s,
      active_version: verMap.get(String(s.id)) ?? null,
    }));

    res.json({ success: true, data: enriched });
  } catch (err: any) {
    console.error("[Knowledge] GET /sources error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao carregar fontes." });
  }
});

// Create knowledge source (and index if content provided)
knowledgeRoutes.post("/sources", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const title = String(req.body?.title || "").trim();
    const content = String(req.body?.content || "").trim();
    const kind = ["faq", "document", "policy", "catalog"].includes(req.body?.kind)
      ? req.body.kind
      : "faq";

    if (!title || !content) {
      return res.status(400).json({ success: false, error: "Título e conteúdo são obrigatórios." });
    }

    const { data: created, error } = await supabaseAdmin
      .from("ai_knowledge_sources")
      .insert({
        organization_id: orgId,
        title: title.slice(0, 180),
        kind,
        content,
        is_active: true,
        created_by: req.user.id,
      })
      .select("id, title, kind, content, is_active, created_at, updated_at")
      .single();

    if (error || !created) throw error || new Error("Falha ao criar fonte.");

    let indexResult = null;
    if (req.body?.autoIndex !== false) {
      indexResult = await reindexKnowledgeSource({
        organizationId: orgId,
        sourceId: created.id,
        content,
        userId: req.user.id,
      });
    }

    res.status(201).json({ success: true, data: created, index: indexResult });
  } catch (err: any) {
    console.error("[Knowledge] POST /sources error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao criar fonte." });
  }
});

// Update knowledge source
knowledgeRoutes.put("/sources/:id", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const sourceId = String(req.params.id);
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (typeof req.body?.title === "string") patch.title = req.body.title.trim().slice(0, 180);
    if (typeof req.body?.content === "string") patch.content = req.body.content.trim();
    if (typeof req.body?.is_active === "boolean") patch.is_active = req.body.is_active;
    if (["faq", "document", "policy", "catalog"].includes(req.body?.kind)) patch.kind = req.body.kind;

    const { data: updated, error } = await supabaseAdmin
      .from("ai_knowledge_sources")
      .update(patch)
      .eq("id", sourceId)
      .eq("organization_id", orgId)
      .select("id, title, kind, content, is_active, created_at, updated_at")
      .single();

    if (error || !updated) {
      return res.status(404).json({ success: false, error: "Fonte não encontrada." });
    }

    let indexResult = null;
    if (typeof patch.content === "string" && patch.content && req.body?.reindex === true) {
      indexResult = await reindexKnowledgeSource({
        organizationId: orgId,
        sourceId: updated.id,
        content: patch.content,
        userId: req.user.id,
      });
    }

    res.json({ success: true, data: updated, index: indexResult });
  } catch (err: any) {
    console.error("[Knowledge] PUT /sources/:id error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao atualizar fonte." });
  }
});

// Delete knowledge source (cascade removes versions & chunks)
knowledgeRoutes.delete("/sources/:id", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const { error } = await supabaseAdmin
      .from("ai_knowledge_sources")
      .delete()
      .eq("id", String(req.params.id))
      .eq("organization_id", orgId);

    if (error) throw error;
    res.json({ success: true });
  } catch (err: any) {
    console.error("[Knowledge] DELETE /sources/:id error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao apagar fonte." });
  }
});

// Reindex a specific knowledge source
knowledgeRoutes.post("/sources/:id/reindex", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const sourceId = String(req.params.id);
    const { data: source, error } = await supabaseAdmin
      .from("ai_knowledge_sources")
      .select("id, content")
      .eq("id", sourceId)
      .eq("organization_id", orgId)
      .single();

    if (error || !source) {
      return res.status(404).json({ success: false, error: "Fonte não encontrada." });
    }

    const result = await reindexKnowledgeSource({
      organizationId: orgId,
      sourceId: source.id,
      content: String(source.content || ""),
      userId: req.user.id,
    });

    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error("[Knowledge] POST /sources/:id/reindex error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao reindexar fonte." });
  }
});

// Test search (always logged with author_kind='human')
knowledgeRoutes.post("/search", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const query = String(req.body?.query || "").trim();
    if (!query) {
      return res.status(400).json({ success: false, error: "Escreve uma pergunta para pesquisar." });
    }

    const threshold =
      typeof req.body?.threshold === "number" && Number.isFinite(req.body.threshold)
        ? Math.max(0.1, Math.min(0.95, req.body.threshold))
        : DEFAULT_SEARCH_THRESHOLD;

    const result = await searchKnowledge({
      organizationId: orgId,
      query,
      authorKind: "human",
      threshold,
      userId: req.user.id,
    });

    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error("[Knowledge] POST /search error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao pesquisar." });
  }
});

export const aiEvolutionRoutes = express.Router();

// GET /api/ai/evolution — search metrics (excluding 'human' near-miss), recent handoffs, pending proposals
aiEvolutionRoutes.get("/evolution", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const [{ data: searches }, { data: handoffs }, { data: proposals }] = await Promise.all([
      supabaseAdmin
        .from("knowledge_searches")
        .select("author_kind, hits, top_score, near_miss, created_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(500),
      supabaseAdmin
        .from("ai_handoff_events")
        .select("id, contact_id, gate, reason, message_excerpt, confidence, created_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(25),
      supabaseAdmin
        .from("ai_flywheel_proposals")
        .select("id, verdict_id, bullet, status, created_at, reviewed_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    const searchRows = searches ?? [];
    const totalSearches = searchRows.length;
    const emptySearches = searchRows.filter((s: any) => Number(s.hits) === 0).length;
    // Near-miss ONLY for author_kind = 'ai' (excludes 'human' test searches)
    const nearMissAi = searchRows.filter((s: any) => s.author_kind === "ai" && Boolean(s.near_miss)).length;

    const proposalRows = proposals ?? [];
    const pendingProposals = proposalRows.filter((p: any) => p.status === "pending");

    res.json({
      success: true,
      data: {
        metrics: {
          totalSearches,
          emptySearches,
          nearMissAi,
          pendingProposals: pendingProposals.length,
          recentHandoffs: (handoffs ?? []).length,
        },
        handoffs: handoffs ?? [],
        proposals: proposalRows,
      },
    });
  } catch (err: any) {
    console.error("[AI Evolution] GET /evolution error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao carregar evolução da IA." });
  }
});

// POST /api/ai/flywheel/run — safe manual execution (never auto-applies)
aiEvolutionRoutes.post("/flywheel/run", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const limit = typeof req.body?.limit === "number" ? req.body.limit : 10;
    const result = await runFlywheelEvaluation({
      userId: req.user.id,
      organizationId: orgId,
      limit,
    });

    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error("[AI Flywheel] POST /flywheel/run error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao executar avaliação." });
  }
});

// POST /api/ai/flywheel/proposals/:id/approve — mandatory human approval
aiEvolutionRoutes.post("/flywheel/proposals/:id/approve", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const { data, error } = await supabaseAdmin
      .from("ai_flywheel_proposals")
      .update({
        status: "approved",
        reviewed_by: req.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", String(req.params.id))
      .eq("organization_id", orgId)
      .select("id, bullet, status, reviewed_at")
      .single();

    if (error || !data) {
      return res.status(404).json({ success: false, error: "Proposta não encontrada." });
    }

    res.json({ success: true, data });
  } catch (err: any) {
    console.error("[AI Flywheel] approve error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao aprovar proposta." });
  }
});

// POST /api/ai/flywheel/proposals/:id/reject — mandatory human rejection
aiEvolutionRoutes.post("/flywheel/proposals/:id/reject", async (req: any, res) => {
  try {
    const orgId = await getOrgOrRespond(req, res);
    if (!orgId) return;

    const { data, error } = await supabaseAdmin
      .from("ai_flywheel_proposals")
      .update({
        status: "rejected",
        reviewed_by: req.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", String(req.params.id))
      .eq("organization_id", orgId)
      .select("id, bullet, status, reviewed_at")
      .single();

    if (error || !data) {
      return res.status(404).json({ success: false, error: "Proposta não encontrada." });
    }

    res.json({ success: true, data });
  } catch (err: any) {
    console.error("[AI Flywheel] reject error:", err);
    res.status(500).json({ success: false, error: err?.message || "Erro ao rejeitar proposta." });
  }
});
