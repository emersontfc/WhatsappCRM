-- AgentX 2.0 - Fase 3: Base de Conhecimento Versionada (RAG), Handoff em 4 Portas & Flywheel
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.ai_knowledge_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL DEFAULT 'faq',
  category text NOT NULL DEFAULT 'faq',
  content text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_knowledge_sources
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'faq',
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'faq',
  ADD COLUMN IF NOT EXISTS content text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_ai_knowledge_sources_org
  ON public.ai_knowledge_sources (organization_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_knowledge_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  knowledge_source_id uuid NOT NULL REFERENCES public.ai_knowledge_sources(id) ON DELETE CASCADE,
  version_number integer NOT NULL DEFAULT 1,
  content_hash text NOT NULL,
  embedding_model text NOT NULL,
  embedding_dims integer NOT NULL DEFAULT 768,
  chunk_count integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_knowledge_versions
  ADD COLUMN IF NOT EXISTS knowledge_source_id uuid REFERENCES public.ai_knowledge_sources(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS version_number integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS content_hash text,
  ADD COLUMN IF NOT EXISTS embedding_model text,
  ADD COLUMN IF NOT EXISTS embedding_dims integer NOT NULL DEFAULT 768,
  ADD COLUMN IF NOT EXISTS chunk_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS ai_kbv_uma_ativa_por_fonte
  ON public.ai_knowledge_versions (knowledge_source_id)
  WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.ai_knowledge_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  knowledge_source_id uuid NOT NULL REFERENCES public.ai_knowledge_sources(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.ai_knowledge_versions(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL DEFAULT 0,
  content text NOT NULL,
  content_hash text NOT NULL,
  embedding_model text NOT NULL,
  embedding_dims integer NOT NULL DEFAULT 768,
  embedding vector(768),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Caso a tabela já tenha sido criada antes sem estas colunas ou com kb_version_id NOT NULL:
ALTER TABLE public.ai_knowledge_chunks
  ADD COLUMN IF NOT EXISTS knowledge_source_id uuid REFERENCES public.ai_knowledge_sources(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS version_id uuid REFERENCES public.ai_knowledge_versions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS chunk_index integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS content_hash text,
  ADD COLUMN IF NOT EXISTS embedding_model text,
  ADD COLUMN IF NOT EXISTS embedding_dims integer NOT NULL DEFAULT 768,
  ADD COLUMN IF NOT EXISTS embedding vector(768);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'ai_knowledge_chunks'
      AND column_name = 'kb_version_id'
  ) THEN
    EXECUTE 'ALTER TABLE public.ai_knowledge_chunks ALTER COLUMN kb_version_id DROP NOT NULL';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ai_knowledge_chunks_org_model
  ON public.ai_knowledge_chunks (organization_id, version_id, embedding_model);

CREATE TABLE IF NOT EXISTS public.knowledge_searches (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  query text NOT NULL,
  author_kind text NOT NULL CHECK (author_kind IN ('human', 'ai')),
  embedding_model text,
  hits integer NOT NULL DEFAULT 0,
  top_score double precision,
  near_miss boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_searches_org_created
  ON public.knowledge_searches (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_handoff_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid,
  gate text NOT NULL CHECK (gate IN ('G1', 'G2', 'G3', 'G4')),
  reason text NOT NULL,
  message_excerpt text,
  confidence double precision,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_handoff_events_org_created
  ON public.ai_handoff_events (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_flywheel_verdicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid,
  trace_id text NOT NULL,
  prompt_order text NOT NULL CHECK (prompt_order IN ('yes_first', 'no_first')),
  verdict text NOT NULL CHECK (verdict IN ('yes', 'no')),
  rationale text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, trace_id)
);

CREATE TABLE IF NOT EXISTS public.ai_flywheel_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  verdict_id uuid REFERENCES public.ai_flywheel_verdicts(id) ON DELETE SET NULL,
  bullet text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_flywheel_proposals_org_status
  ON public.ai_flywheel_proposals (organization_id, status, created_at DESC);

ALTER TABLE public.ai_knowledge_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_knowledge_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_handoff_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_flywheel_verdicts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_flywheel_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_kb_sources_org_member ON public.ai_knowledge_sources;
CREATE POLICY ai_kb_sources_org_member ON public.ai_knowledge_sources
  FOR ALL USING (public.agentx_is_active_org_member(organization_id));

DROP POLICY IF EXISTS ai_kb_versions_org_member ON public.ai_knowledge_versions;
CREATE POLICY ai_kb_versions_org_member ON public.ai_knowledge_versions
  FOR ALL USING (public.agentx_is_active_org_member(organization_id));

DROP POLICY IF EXISTS ai_kb_chunks_org_member ON public.ai_knowledge_chunks;
CREATE POLICY ai_kb_chunks_org_member ON public.ai_knowledge_chunks
  FOR ALL USING (public.agentx_is_active_org_member(organization_id));

DROP POLICY IF EXISTS kb_searches_org_member ON public.knowledge_searches;
CREATE POLICY kb_searches_org_member ON public.knowledge_searches
  FOR SELECT USING (public.agentx_is_active_org_member(organization_id));

DROP POLICY IF EXISTS ai_handoff_events_org_member ON public.ai_handoff_events;
CREATE POLICY ai_handoff_events_org_member ON public.ai_handoff_events
  FOR SELECT USING (public.agentx_is_active_org_member(organization_id));

DROP POLICY IF EXISTS ai_flywheel_verdicts_org_member ON public.ai_flywheel_verdicts;
CREATE POLICY ai_flywheel_verdicts_org_member ON public.ai_flywheel_verdicts
  FOR SELECT USING (public.agentx_is_active_org_member(organization_id));

DROP POLICY IF EXISTS ai_flywheel_proposals_org_member ON public.ai_flywheel_proposals;
CREATE POLICY ai_flywheel_proposals_org_member ON public.ai_flywheel_proposals
  FOR ALL USING (public.agentx_is_active_org_member(organization_id));
