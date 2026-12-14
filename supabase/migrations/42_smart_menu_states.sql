BEGIN;

CREATE TABLE IF NOT EXISTS public.smart_menu_states (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  jid text NOT NULL,
  menu_id uuid,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, jid)
);

ALTER TABLE public.smart_menu_states ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access smart_menu_states" ON public.smart_menu_states;
CREATE POLICY "Service role full access smart_menu_states"
  ON public.smart_menu_states
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

COMMIT;
NOTIFY pgrst, 'reload schema';
