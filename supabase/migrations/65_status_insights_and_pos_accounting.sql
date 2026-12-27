-- 65_status_insights_and_pos_accounting.sql
-- Bloco 1: Métricas e respostas de WhatsApp Status
-- Bloco 2: Tesouraria do PDV (Turnos de Caixa, Reforços/Sangrias, Descontos e Contas a Receber)
-- Totalmente aditiva e idempotente.

CREATE TABLE IF NOT EXISTS public.status_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status_message_id text,
  status_caption text,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  contact_phone text,
  reply_text text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_status_replies_user_created
  ON public.status_replies (user_id, created_at DESC);

ALTER TABLE public.status_replies ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'status_replies' AND policyname = 'status_replies_own'
  ) THEN
    CREATE POLICY status_replies_own ON public.status_replies
      FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

-- Colunas opcionais de desconto comercial em orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS discount_amount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_reason text;

-- Turnos de Caixa (Abertura / Fecho com Fundo de Maneio e Apuramento de Diferença)
CREATE TABLE IF NOT EXISTS public.pos_cash_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  opening_float numeric(12,2) NOT NULL DEFAULT 0,
  expected_cash numeric(12,2),
  counted_cash numeric(12,2),
  variance numeric(12,2),
  closing_note text,
  opened_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_pos_cash_shifts_user_status
  ON public.pos_cash_shifts (user_id, status, opened_at DESC);

ALTER TABLE public.pos_cash_shifts ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'pos_cash_shifts' AND policyname = 'pos_cash_shifts_own'
  ) THEN
    CREATE POLICY pos_cash_shifts_own ON public.pos_cash_shifts
      FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

-- Movimentos de Tesouraria (Reforço de Caixa / Sangria / Despesa Operacional)
CREATE TABLE IF NOT EXISTS public.pos_cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shift_id uuid REFERENCES public.pos_cash_shifts(id) ON DELETE CASCADE,
  movement_type text NOT NULL CHECK (movement_type IN ('supply', 'withdrawal')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  description text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pos_cash_movements_shift
  ON public.pos_cash_movements (shift_id, created_at DESC);

ALTER TABLE public.pos_cash_movements ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'pos_cash_movements' AND policyname = 'pos_cash_movements_own'
  ) THEN
    CREATE POLICY pos_cash_movements_own ON public.pos_cash_movements
      FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

-- Contas a Receber (Vendas a Crédito / Faturação a Prazo)
CREATE TABLE IF NOT EXISTS public.pos_receivables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text,
  original_amount numeric(12,2) NOT NULL CHECK (original_amount > 0),
  amount_paid numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  balance_due numeric(12,2) GENERATED ALWAYS AS (GREATEST(original_amount - amount_paid, 0)) STORED,
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'overdue')),
  notes text,
  last_reminder_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pos_receivables_user_status
  ON public.pos_receivables (user_id, status, due_date ASC);

ALTER TABLE public.pos_receivables ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'pos_receivables' AND policyname = 'pos_receivables_own'
  ) THEN
    CREATE POLICY pos_receivables_own ON public.pos_receivables
      FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
END $$;
