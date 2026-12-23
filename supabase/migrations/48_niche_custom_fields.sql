-- AgentX: Campos especificos por modo de negocio (JSONB leve e reversivel)
-- Exemplos:
--   Imobiliaria (products.metadata): {"quartos":3,"area_m2":120,"zona":"Polana","finalidade":"arrendamento"}
--   Farmacia    (products.metadata): {"exige_receita":true,"laboratorio":"...","validade":"2027-06"}
--   Oficina     (appointments.metadata): {"matricula":"AA-123-MC","marca":"Toyota","modelo":"Corolla","km":85000}
--   Escola      (services.metadata): {"turma":"Noite","duracao_meses":6,"nivel":"Iniciante"}

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Atualiza constraint de company_profile para os 9 modos canonicos (salon unificado em services)
UPDATE public.company_profile SET type = 'services' WHERE type = 'salon';

DO $$
BEGIN
    ALTER TABLE public.company_profile DROP CONSTRAINT IF EXISTS company_profile_type_check;
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

ALTER TABLE public.company_profile
ADD CONSTRAINT company_profile_type_check
CHECK (type IN (
    'general',
    'clinic',
    'retail',
    'restaurant',
    'services',
    'pharmacy',
    'real_estate',
    'education',
    'auto',
    'sales',
    'support',
    'ecommerce'
));
