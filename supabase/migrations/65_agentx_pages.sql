-- AgentX 2.0 - Migration 65: AgentX Pages (Loja Pública & Landing Pages por Produto)
-- 100% idempotente: pode ser executada várias vezes sem erro.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Configuração da loja pública por utilizador (1 linha por user_id)
CREATE TABLE IF NOT EXISTS public.store_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  display_name text NOT NULL DEFAULT '',
  tagline text,
  template text NOT NULL DEFAULT 'store' CHECK (template IN ('store', 'offer', 'menu')),
  theme_color text NOT NULL DEFAULT '#10b981',
  logo_url text,
  whatsapp_phone text,
  location_text text,
  is_published boolean NOT NULL DEFAULT false,
  show_stock_badge boolean NOT NULL DEFAULT true,
  accepts_mpesa boolean NOT NULL DEFAULT true,
  accepts_emola boolean NOT NULL DEFAULT true,
  accepts_cash boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Garante colunas caso a tabela já tenha existido de uma versão anterior
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS tagline text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS template text NOT NULL DEFAULT 'store';
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS theme_color text NOT NULL DEFAULT '#10b981';
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS logo_url text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS whatsapp_phone text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS location_text text;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT false;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS show_stock_badge boolean NOT NULL DEFAULT true;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS accepts_mpesa boolean NOT NULL DEFAULT true;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS accepts_emola boolean NOT NULL DEFAULT true;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS accepts_cash boolean NOT NULL DEFAULT true;
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.store_pages ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_store_pages_slug_published
  ON public.store_pages (slug)
  WHERE is_published = true;

-- 2. Páginas individuais de produto (1 linha por product_id)
CREATE TABLE IF NOT EXISTS public.product_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL UNIQUE REFERENCES public.products(id) ON DELETE CASCADE,
  slug text NOT NULL,
  headline text,
  subheadline text,
  benefits_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  cta_label text NOT NULL DEFAULT 'Comprar agora no WhatsApp',
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_pages_user_slug_unique UNIQUE (user_id, slug)
);

-- Garante colunas caso a tabela já tenha existido de uma versão anterior
ALTER TABLE public.product_pages ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.product_pages ADD COLUMN IF NOT EXISTS headline text;
ALTER TABLE public.product_pages ADD COLUMN IF NOT EXISTS subheadline text;
ALTER TABLE public.product_pages ADD COLUMN IF NOT EXISTS benefits_json jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.product_pages ADD COLUMN IF NOT EXISTS cta_label text NOT NULL DEFAULT 'Comprar agora no WhatsApp';
ALTER TABLE public.product_pages ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true;
ALTER TABLE public.product_pages ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.product_pages ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Garante índice único em product_id (necessário para upsert onConflict: 'product_id')
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_pages_product_id_unique
  ON public.product_pages (product_id);

CREATE INDEX IF NOT EXISTS idx_product_pages_user_slug
  ON public.product_pages (user_id, slug);

-- 3. RLS (cada utilizador só lê/altera as suas próprias páginas)
ALTER TABLE public.store_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_pages_own_all" ON public.store_pages;
CREATE POLICY "store_pages_own_all"
  ON public.store_pages
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "product_pages_own_all" ON public.product_pages;
CREATE POLICY "product_pages_own_all"
  ON public.product_pages
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 4. Catálogo de add-on: AgentX Pages (390 MT/mês)
INSERT INTO public.addon_catalog (
  id,
  name,
  description,
  addon_type,
  metric_key,
  increment_value,
  feature_key,
  monthly_price_mt,
  is_active,
  sort_order
)
VALUES (
  'agentx_pages',
  'AgentX Pages (Loja Online & Landing Pages)',
  'Cria a tua loja mobile-first e páginas de venda por produto com pedido direto no WhatsApp.',
  'feature',
  NULL,
  1,
  'pages',
  390,
  true,
  20
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  addon_type = EXCLUDED.addon_type,
  feature_key = EXCLUDED.feature_key,
  monthly_price_mt = EXCLUDED.monthly_price_mt,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order;
