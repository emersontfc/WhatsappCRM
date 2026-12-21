export type BusinessModeKey =
  | 'retail'
  | 'restaurant'
  | 'clinic'
  | 'services'
  | 'general';

export interface BusinessModeConfig {
  key: BusinessModeKey;
  label: string;
  pathLabels: Record<string, string>;
  secondaryPaths: ReadonlySet<string>;
}

/**
 * Payment confirmation paths remain accessible across all business modes
 * whenever permitted by the active subscription plan.
 */
export const ALWAYS_VISIBLE_PAYMENT_PATHS: ReadonlySet<string> = new Set([
  '/orders',
  '/subscriptions',
]);

export const BUSINESS_MODES: Record<BusinessModeKey, BusinessModeConfig> = {
  retail: {
    key: 'retail',
    label: 'Loja & Vendas',
    pathLabels: {
      '/orders': 'Pedidos e catálogo',
      '/seller': 'Vendedor IA',
      '/appointments': 'Agendamentos / entregas',
      '/subscriptions': 'Cobranças e subscrições',
    },
    secondaryPaths: new Set(['/appointments']),
  },
  restaurant: {
    key: 'restaurant',
    label: 'Restaurante',
    pathLabels: {
      '/orders': 'Cardápio e pedidos',
      '/seller': 'Atendente IA',
      '/appointments': 'Reservas de mesa',
      '/subscriptions': 'Planos e entregas',
    },
    secondaryPaths: new Set(['/appointments']),
  },
  clinic: {
    key: 'clinic',
    label: 'Clínica & Saúde',
    pathLabels: {
      '/orders': 'Serviços e pagamentos',
      '/seller': 'Receção IA',
      '/appointments': 'Consultas e agenda',
      '/subscriptions': 'Cobranças recorrentes',
    },
    secondaryPaths: new Set(['/seller']),
  },
  services: {
    key: 'services',
    label: 'Serviços',
    pathLabels: {
      '/orders': 'Serviços e pagamentos',
      '/seller': 'Atendimento IA',
      '/appointments': 'Marcações e agenda',
      '/subscriptions': 'Cobranças e subscrições',
    },
    secondaryPaths: new Set(['/seller']),
  },
  general: {
    key: 'general',
    label: 'Geral',
    pathLabels: {
      '/orders': 'Catálogo e pedidos',
      '/seller': 'Vendedor',
      '/appointments': 'Marcações e lembretes',
      '/subscriptions': 'Cobranças e subscrições',
    },
    secondaryPaths: new Set(),
  },
};

export function resolveBusinessMode(
  niche: string | null | undefined,
): BusinessModeConfig {
  if (niche && niche in BUSINESS_MODES) {
    return BUSINESS_MODES[niche as BusinessModeKey];
  }
  return BUSINESS_MODES.general;
}

export function getModeLabel(
  niche: string | null | undefined,
  path: string,
  fallback: string,
): string {
  const mode = resolveBusinessMode(niche);
  return mode.pathLabels[path] ?? fallback;
}

export function isSecondaryModePath(
  niche: string | null | undefined,
  path: string,
): boolean {
  if (ALWAYS_VISIBLE_PAYMENT_PATHS.has(path)) {
    return false;
  }
  return resolveBusinessMode(niche).secondaryPaths.has(path);
}
