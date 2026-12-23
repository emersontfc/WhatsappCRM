-- AgentX: Webhooks de saida (n8n / Make / Zapier / ERP) com RLS por user_id

CREATE TABLE IF NOT EXISTS public.user_webhooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  events TEXT[] NOT NULL DEFAULT ARRAY['order.created', 'order.paid', 'lead.created', 'appointment.booked'],
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_status INTEGER,
  last_error TEXT,
  last_triggered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_webhooks_user_active
  ON public.user_webhooks(user_id, is_active);

ALTER TABLE public.user_webhooks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own webhooks" ON public.user_webhooks;
CREATE POLICY "Users manage own webhooks"
  ON public.user_webhooks
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
