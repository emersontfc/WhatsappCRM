import { Router, Request, Response } from 'express';
import {
  CANONICAL_LOST_REASONS,
  classifyLeadRisk,
  compareRadarItems,
} from '../services/riskRadar.ts';

const SCAN_CAP = 500;
const CLOSED_STATUSES = new Set(['won', 'lost', 'ganho', 'perdido', 'fechado', 'closed', 'concluido', 'cancelled', 'cancelado', 'venda_fechada']);

export function createRadarRouter(supabase: any) {
  const router = Router();

  router.get('/', async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const niche = String(req.query.niche || 'general');

      if (!user?.id) {
        return res.status(401).json({ error: 'Não autenticado' });
      }

      // leads table in AgentX scopes rows by user_id
      let { data, error } = await supabase
        .from('leads')
        .select('id, name, phone, status, stage, value, last_activity_at, stage_changed_at, next_followup_at, updated_at, created_at, lost_reason')
        .eq('user_id', user.id)
        .is('lost_reason', null)
        .order('updated_at', { ascending: true })
        .limit(SCAN_CAP);

      // Graceful fallback if migration 60 columns are not applied yet
      if (error && (error.code === '42703' || error.code === 'PGRST204' || /last_activity_at|stage_changed_at|next_followup_at|lost_reason/i.test(String(error.message || '')))) {
        const legacy = await supabase
          .from('leads')
          .select('id, name, phone, status, stage, value, updated_at, created_at')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: true })
          .limit(SCAN_CAP);
        data = legacy.data;
        error = legacy.error;
      }

      if (error) return res.status(500).json({ error: error.message });

      const items = (data || [])
        .filter((l: any) =>
          !CLOSED_STATUSES.has(String(l.status || '').toLowerCase()) &&
          !CLOSED_STATUSES.has(String(l.stage || '').toLowerCase())
        )
        .map((l: any) => {
          const lastActivity = l.last_activity_at || l.updated_at || l.created_at;
          const stageStart = l.stage_changed_at || l.created_at;
          const hoursInStage = stageStart
            ? Math.max(0, (Date.now() - new Date(stageStart).getTime()) / 3_600_000)
            : 0;
          const risk = classifyLeadRisk({
            lastActivityAt: lastActivity,
            nextFollowupAt: l.next_followup_at,
            niche,
          });
          return {
            id: l.id,
            name: l.name,
            phone: l.phone,
            status: l.status,
            stage: l.stage,
            value: l.value,
            next_followup_at: l.next_followup_at,
            hoursInStage: Number(hoursInStage.toFixed(1)),
            hoursSinceActivity: Number(risk.hoursSinceActivity.toFixed(1)),
            bucket: risk.bucket,
          };
        })
        .filter((i: any) => i.bucket !== 'em_dia')
        .sort(compareRadarItems);

      const counts = {
        critico: items.filter((i: any) => i.bucket === 'critico').length,
        em_risco: items.filter((i: any) => i.bucket === 'em_risco').length,
        em_voo: items.filter((i: any) => i.bucket === 'em_voo').length,
      };
      const sem_proximo_passo = items.filter((i: any) => !i.next_followup_at).length;

      return res.json({ items, counts, sem_proximo_passo, lost_reasons: CANONICAL_LOST_REASONS });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao carregar radar' });
    }
  });

  return router;
}
