-- 66_vip_and_abandoned_recovery.sql
-- Recuperação automática de orçamento/pedido abandonado + Etiqueta automática VIP
-- Totalmente aditiva e idempotente.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS recovery_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS recovery_attempts integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_orders_recovery_pending
  ON public.orders (user_id, status, created_at)
  WHERE recovery_sent_at IS NULL;

CREATE TABLE IF NOT EXISTS public.abandoned_recovery_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  delay_hours integer NOT NULL DEFAULT 2 CHECK (delay_hours BETWEEN 1 AND 72),
  vip_threshold integer NOT NULL DEFAULT 3 CHECK (vip_threshold BETWEEN 2 AND 50),
  message_template text NOT NULL DEFAULT 'Olá {{nome}}! Notámos que o teu pedido {{pedido}} ({{valor}}) ficou em aberto. Precisas de alguma ajuda para concluir? Se já não tiveres interesse, basta responder PARAR.',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.abandoned_recovery_settings ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'abandoned_recovery_settings' AND policyname = 'abandoned_recovery_settings_own'
  ) THEN
    CREATE POLICY abandoned_recovery_settings_own ON public.abandoned_recovery_settings
      FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
END $$;
