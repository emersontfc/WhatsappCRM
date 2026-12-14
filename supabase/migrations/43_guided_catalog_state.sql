BEGIN;

CREATE TABLE IF NOT EXISTS public.agentx_guided_catalog_states (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  step text NOT NULL CHECK (step IN ('choose_product', 'choose_quantity', 'confirm_summary', 'choose_payment')),
  product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  selected_product_id uuid,
  quantity integer CHECK (quantity IS NULL OR quantity BETWEEN 1 AND 999),
  payment_methods jsonb NOT NULL DEFAULT '[]'::jsonb,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, contact_id)
);

ALTER TABLE public.agentx_guided_catalog_states ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access agentx_guided_catalog_states" ON public.agentx_guided_catalog_states;
CREATE POLICY "Service role full access agentx_guided_catalog_states"
  ON public.agentx_guided_catalog_states
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

COMMIT;
NOTIFY pgrst, 'reload schema';
