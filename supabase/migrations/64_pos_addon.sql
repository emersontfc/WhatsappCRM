-- AgentX 2.0 - Add-on PDV / Balcão & Stock Inteligente
INSERT INTO public.addon_catalog (
  id,
  name,
  description,
  addon_type,
  metric_key,
  increment_value,
  feature_key,
  monthly_price_mt,
  is_active,
  sort_order
)
VALUES (
  'pos_module',
  'PDV / Balcão & Stock Inteligente',
  'Regista vendas presenciais no balcão (Dinheiro, M-Pesa, e-Mola, Cartão e Transferência) com baixa automática de stock, alertas de rutura e histórico completo.',
  'feature',
  NULL,
  1,
  'pos',
  390,
  true,
  10
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  addon_type = EXCLUDED.addon_type,
  feature_key = EXCLUDED.feature_key,
  monthly_price_mt = EXCLUDED.monthly_price_mt,
  is_active = EXCLUDED.is_active;
