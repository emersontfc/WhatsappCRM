-- AgentX 2.0 - Migration 67: AgentX Pages Pro (capa, horários, redes sociais e métricas)
-- 100% idempotente: pode ser executada várias vezes sem erro.

-- 1. Novas colunas opcionais em public.store_pages
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS cover_image_url text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS opening_hours_text text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS open_hour integer;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS close_hour integer;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS instagram_url text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS tiktok_url text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS maps_url text;

-- 2. Tabela de métricas leves (visualizações, cliques no WhatsApp, pedidos criados)
CREATE TABLE IF NOT EXISTS public.store_page_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_page_id uuid REFERENCES public.store_pages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('view', 'whatsapp_click', 'order_created')),
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_page_events_user_created
  ON public.store_page_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_store_page_events_user_type
  ON public.store_page_events (user_id, event_type, created_at DESC);

ALTER TABLE public.store_page_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_page_events_own_read" ON public.store_page_events;
CREATE POLICY "store_page_events_own_read"
  ON public.store_page_events
  FOR SELECT
  USING (auth.uid() = user_id);
