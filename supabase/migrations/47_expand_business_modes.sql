-- AgentX: Expandir modos de negocio permitidos em company_profile.type (reversivel)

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
    'salon',
    'pharmacy',
    'real_estate',
    'education',
    'auto',
    'sales',
    'support',
    'ecommerce'
));
