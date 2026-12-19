BEGIN;

CREATE TABLE IF NOT EXISTS public.google_calendar_connections (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  google_email text,
  calendar_id text NOT NULL DEFAULT 'primary',
  access_token text,
  refresh_token text,
  token_expires_at timestamptz,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_synced_at timestamptz,
  last_error text
);

ALTER TABLE public.google_calendar_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access google_calendar_connections" ON public.google_calendar_connections;
CREATE POLICY "Service role full access google_calendar_connections"
  ON public.google_calendar_connections
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS google_event_id text;

COMMIT;
NOTIFY pgrst, 'reload schema';
