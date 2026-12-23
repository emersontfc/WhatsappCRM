-- AgentX: Titulares separados para M-Pesa e e-Mola na configuracao da plataforma (reversivel)

ALTER TABLE public.platform_payment_config
  ADD COLUMN IF NOT EXISTS mpesa_holder TEXT,
  ADD COLUMN IF NOT EXISTS emola_holder TEXT;

UPDATE public.platform_payment_config
SET
  mpesa_holder = COALESCE(NULLIF(mpesa_holder, ''), payment_holder),
  emola_holder = COALESCE(NULLIF(emola_holder, ''), payment_holder)
WHERE payment_holder IS NOT NULL AND payment_holder <> '';
