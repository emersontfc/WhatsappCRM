BEGIN;

ALTER TABLE public.agentx_seller_settings
  ADD COLUMN IF NOT EXISTS auto_sales_enabled boolean NOT NULL DEFAULT true;

COMMIT;
NOTIFY pgrst, 'reload schema';
