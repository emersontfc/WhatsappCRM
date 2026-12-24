export type RiskBucket = 'em_dia' | 'em_risco' | 'critico' | 'em_voo';

export const DEFAULT_COLD_HOURS_BY_NICHE: Record<string, number> = {
  restaurant: 4,
  clinic: 8,
  retail: 24,
  services: 48,
  general: 24,
};

export const CANONICAL_LOST_REASONS = [
  { key: 'requested_by_customer', label: 'Pedido do cliente', category: 'Cliente' },
  { key: 'price', label: 'Preço', category: 'Concorrência' },
  { key: 'no_response', label: 'Sem resposta', category: 'Ausência' },
  { key: 'product_unavailable', label: 'Produto indisponível', category: 'Nós' },
  { key: 'cancelled_by_store', label: 'Cancelado pela loja', category: 'Nós' },
  { key: 'cancelled_by_customer', label: 'Cancelado pelo cliente', category: 'Cliente' },
  { key: 'payment_failed', label: 'Falha no pagamento', category: 'Nós' },
  { key: 'opted_out_of_messages', label: 'Pediu para parar (STOP)', category: 'Cliente' },
  { key: 'moved_to_another_pipeline', label: 'Movido para outro funil', category: 'Sistema' },
  { key: 'other', label: 'Outro motivo', category: 'Mérito' },
] as const;

export type LostReasonKey = typeof CANONICAL_LOST_REASONS[number]['key'];

export const LOSS_CATEGORIES = ['Cliente', 'Concorrência', 'Mérito', 'Nós', 'Ausência'] as const;

export function resolveStageWindow(expectedHours?: number | null, niche = 'general'): {
  coldHours: number;
  criticalHours: number;
} {
  const coldHours =
    expectedHours && expectedHours > 0
      ? expectedHours
      : (DEFAULT_COLD_HOURS_BY_NICHE[niche] ?? 24);
  return { coldHours, criticalHours: coldHours * 3 };
}

export function classifyLeadRisk(params: {
  lastActivityAt: string | Date | null;
  nextFollowupAt?: string | Date | null;
  expectedHours?: number | null;
  niche?: string;
  now?: Date;
}): { bucket: RiskBucket; hoursSinceActivity: number; coldHours: number; criticalHours: number } {
  const now = params.now ?? new Date();
  const { coldHours, criticalHours } = resolveStageWindow(params.expectedHours, params.niche);
  const lastMs = params.lastActivityAt ? new Date(params.lastActivityAt).getTime() : now.getTime();
  const hoursSinceActivity = Math.max(0, (now.getTime() - lastMs) / 3_600_000);

  if (params.nextFollowupAt) {
    const fuMs = new Date(params.nextFollowupAt).getTime();
    if (!Number.isNaN(fuMs) && fuMs > now.getTime()) {
      return { bucket: 'em_voo', hoursSinceActivity, coldHours, criticalHours };
    }
    if (!Number.isNaN(fuMs) && fuMs <= now.getTime()) {
      return { bucket: 'critico', hoursSinceActivity, coldHours, criticalHours };
    }
  }

  if (hoursSinceActivity < coldHours) {
    return { bucket: 'em_dia', hoursSinceActivity, coldHours, criticalHours };
  }
  if (hoursSinceActivity >= criticalHours) {
    return { bucket: 'critico', hoursSinceActivity, coldHours, criticalHours };
  }
  return { bucket: 'em_risco', hoursSinceActivity, coldHours, criticalHours };
}

const BUCKET_ORDER: Record<RiskBucket, number> = {
  critico: 0,
  em_risco: 1,
  em_voo: 2,
  em_dia: 3,
};

export function compareRadarItems<T extends { bucket: RiskBucket; hoursSinceActivity: number }>(
  a: T,
  b: T
): number {
  const diff = BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket];
  if (diff !== 0) return diff;
  return b.hoursSinceActivity - a.hoursSinceActivity;
}

export function groupLossesByCurrency(
  rows: Array<{ lost_reason?: string | null; value?: number | null; currency?: string | null }>
): Record<string, { count: number; totalValue: number; byReason: Record<string, number> }> {
  const porMoeda: Record<string, { count: number; totalValue: number; byReason: Record<string, number> }> =
    Object.create(null);

  for (const r of rows) {
    if (!r.lost_reason || r.lost_reason === 'moved_to_another_pipeline') continue;
    const moeda = (r.currency || 'MZN').toUpperCase();
    if (!porMoeda[moeda]) {
      porMoeda[moeda] = { count: 0, totalValue: 0, byReason: Object.create(null) };
    }
    porMoeda[moeda].count += 1;
    porMoeda[moeda].totalValue += Number(r.value ?? 0) || 0;
    porMoeda[moeda].byReason[r.lost_reason] = (porMoeda[moeda].byReason[r.lost_reason] ?? 0) + 1;
  }
  return porMoeda;
}
