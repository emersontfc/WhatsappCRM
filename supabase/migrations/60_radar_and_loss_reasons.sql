-- AgentX 2.0 - Fase 2: Radar de Leads Frios & Motivos de Perda (adaptado de DeskcommCRM)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz,
  ADD COLUMN IF NOT EXISTS stage_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS next_followup_at timestamptz,
  ADD COLUMN IF NOT EXISTS lost_reason text,
  ADD COLUMN IF NOT EXISTS lost_reason_category text,
  ADD COLUMN IF NOT EXISTS lost_from_stage text;

UPDATE public.leads
SET
  last_activity_at = COALESCE(last_activity_at, updated_at, created_at, now()),
  stage_changed_at = COALESCE(stage_changed_at, updated_at, created_at, now())
WHERE last_activity_at IS NULL OR stage_changed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leads_radar_activity
  ON public.leads (last_activity_at DESC)
  WHERE lost_reason IS NULL;
