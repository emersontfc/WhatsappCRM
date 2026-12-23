-- AgentX: Adicionar coluna opcional niche na tabela model_packs (aditiva e segura)
-- Os packs existentes ficam com niche = NULL ate serem categorizados.

ALTER TABLE public.model_packs
  ADD COLUMN IF NOT EXISTS niche text;

CREATE INDEX IF NOT EXISTS idx_model_packs_niche
  ON public.model_packs(niche);
