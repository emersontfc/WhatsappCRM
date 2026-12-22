-- AgentX: Imagens no catalogo de produtos (reversivel)
-- Para reverter: ALTER TABLE public.products DROP COLUMN IF EXISTS image_url;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS image_url text;

COMMENT ON COLUMN public.products.image_url IS
  'URL publica da imagem do produto exibida no painel e enviada no WhatsApp.';
