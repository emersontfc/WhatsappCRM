import { supabaseAdmin } from "../supabaseAdmin.ts";
import { resolveWorkspaceContext } from "./organizations.ts";
import { decidePacing, isSpinningDuplicate, type PacingVeto } from "./whatsappPacing.ts";

export async function resolveUserOrgId(userId: string): Promise<string | null> {
  try {
    const ctx = await resolveWorkspaceContext(userId);
    return ctx?.organization?.id || null;
  } catch {
    return null;
  }
}

export async function countSentTodayOutbound(organizationId: string | null, sessionKey: string): Promise<number> {
  if (!organizationId) return 0;
  try {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const { count, error } = await supabaseAdmin
      .from("whatsapp_pacing_ledger")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("session_key", sessionKey)
      .eq("resposta", false)
      .gte("sent_at", startOfDay.toISOString());
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

export async function loadRecentOutboundTexts(userId: string, limit = 20): Promise<string[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from("messages")
      .select("text")
      .eq("user_id", userId)
      .eq("type", "outbound")
      .not("text", "is", null)
      .order("timestamp", { ascending: false })
      .limit(limit);
    if (error || !data) return [];
    return data.map((r: any) => String(r.text || "")).filter(Boolean);
  } catch {
    return [];
  }
}

export async function recordPacingLedger(params: {
  userId: string;
  organizationId?: string | null;
  sessionKey?: string;
  resposta: boolean;
  abordagem?: boolean;
}): Promise<void> {
  try {
    const orgId = params.organizationId !== undefined
      ? params.organizationId
      : await resolveUserOrgId(params.userId);
    if (!orgId) return;
    await supabaseAdmin.from("whatsapp_pacing_ledger").insert({
      organization_id: orgId,
      session_key: params.sessionKey || params.userId,
      resposta: params.resposta,
      abordagem: params.abordagem ?? !params.resposta,
    });
  } catch {
    // Non-fatal: table may not exist yet before migration 59
  }
}

export async function checkProactivePacing(params: {
  userId: string;
  message: string;
}): Promise<
  | { allowed: true; delayMs: number; organizationId: string | null }
  | { allowed: false; reason: string; retryAfterMinutes: number; spinning?: boolean }
> {
  const organizationId = await resolveUserOrgId(params.userId);
  const sentTodayOutbound = await countSentTodayOutbound(organizationId, params.userId);

  const decision: PacingVeto = decidePacing({
    isReply: false,
    sentTodayOutbound,
    messageLength: params.message.length,
  });

  if (decision.allowed === false) {
    return {
      allowed: false,
      reason: decision.reason,
      retryAfterMinutes: decision.retryAfterMinutes,
    };
  }

  if (params.message.trim().length > 15) {
    const recentOutbound = await loadRecentOutboundTexts(params.userId, 20);
    if (isSpinningDuplicate(params.message, recentOutbound)) {
      return {
        allowed: false,
        reason: "spinning_duplicado",
        retryAfterMinutes: 45,
        spinning: true,
      };
    }
  }

  return { allowed: true, delayMs: decision.delayMs, organizationId };
}

export async function touchLeadActivity(userId: string, contactId?: string | null): Promise<void> {
  if (!contactId) return;
  try {
    await supabaseAdmin
      .from("leads")
      .update({ last_activity_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("contact_id", contactId);
  } catch {
    // Non-fatal: column may not exist before migration 60
  }
}
