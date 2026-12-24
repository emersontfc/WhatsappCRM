-- AgentX 2.0 - Fase 1: Pacing anti-ban & opt-out (adaptado de DeskcommCRM)
CREATE TABLE IF NOT EXISTS public.whatsapp_pacing_knobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  session_key text NOT NULL,
  throttle_ms integer NOT NULL DEFAULT 1200,
  jitter_max_ms integer NOT NULL DEFAULT 800,
  atraso_minimo_ms integer NOT NULL DEFAULT 1200,
  atraso_maximo_ms integer NOT NULL DEFAULT 7500,
  window_start_hour integer NOT NULL DEFAULT 7,
  window_end_hour integer NOT NULL DEFAULT 22,
  resposta_start_hour integer NOT NULL DEFAULT 0,
  resposta_end_hour integer NOT NULL DEFAULT 24,
  allow_sunday boolean NOT NULL DEFAULT true,
  timezone text NOT NULL DEFAULT 'Africa/Maputo',
  warmup_daily_caps jsonb NOT NULL DEFAULT '[
    {"maxDays":3,"cap":20},
    {"maxDays":7,"cap":50},
    {"maxDays":14,"cap":100},
    {"maxDays":30,"cap":200}
  ]'::jsonb,
  daily_message_limit integer NOT NULL DEFAULT 300,
  number_activated_at timestamptz DEFAULT now(),
  spinning_knobs jsonb NOT NULL DEFAULT '{"windowSize":20,"similarityThreshold":0.8,"maxMatches":2}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, session_key)
);

CREATE TABLE IF NOT EXISTS public.whatsapp_pacing_ledger (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  session_key text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  resposta boolean NOT NULL DEFAULT false,
  abordagem boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_pacing_ledger_org_session_sent
  ON public.whatsapp_pacing_ledger (organization_id, session_key, sent_at DESC);

ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS is_blocked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS blocked_reason text,
  ADD COLUMN IF NOT EXISTS blocked_at timestamptz;

ALTER TABLE public.whatsapp_pacing_knobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_pacing_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pacing_knobs_org_member ON public.whatsapp_pacing_knobs;
CREATE POLICY pacing_knobs_org_member ON public.whatsapp_pacing_knobs
  FOR ALL USING (public.agentx_is_active_org_member(organization_id));

DROP POLICY IF EXISTS pacing_ledger_org_member ON public.whatsapp_pacing_ledger;
CREATE POLICY pacing_ledger_org_member ON public.whatsapp_pacing_ledger
  FOR SELECT USING (public.agentx_is_active_org_member(organization_id));
