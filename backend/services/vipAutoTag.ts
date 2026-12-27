import { supabaseAdmin } from "../supabaseAdmin.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";

export const DEFAULT_VIP_THRESHOLD = 3;
export const VIP_TAG = "VIP";

export function shouldTagVip(completedOrdersCount: number, threshold = DEFAULT_VIP_THRESHOLD): boolean {
  return Number.isFinite(completedOrdersCount) && completedOrdersCount >= Math.max(2, threshold);
}

export function appendVipTag(existingTags: unknown): { tags: string[]; added: boolean } {
  const list = Array.isArray(existingTags)
    ? existingTags.map((t) => String(t ?? "").trim()).filter(Boolean)
    : [];
  const already = list.some((t) => t.toLowerCase() === VIP_TAG.toLowerCase());
  if (already) return { tags: list, added: false };
  return { tags: [...list, VIP_TAG], added: true };
}

/**
 * Avalia se o cliente atingiu o número mínimo de compras concluídas/pagas
 * e adiciona automaticamente a etiqueta "VIP" em contacts.tags.
 * Nunca lança exceção para não interromper o fluxo de venda/recibo.
 */
export async function evaluateAndTagVip(params: {
  userId: string;
  customerPhone?: string | null;
  contactId?: string | null;
}): Promise<{ tagged: boolean; count: number; threshold: number }> {
  const { userId } = params;
  const phone = normalizeContactPhone(String(params.customerPhone || ""));
  if (!userId || (!phone && !params.contactId)) {
    return { tagged: false, count: 0, threshold: DEFAULT_VIP_THRESHOLD };
  }

  try {
    let threshold = DEFAULT_VIP_THRESHOLD;
    const { data: cfg } = await supabaseAdmin
      .from("abandoned_recovery_settings")
      .select("vip_threshold")
      .eq("user_id", userId)
      .maybeSingle();
    if (cfg && Number(cfg.vip_threshold) >= 2) {
      threshold = Number(cfg.vip_threshold);
    }

    // Resolve contact if only contactId or phone was provided
    let contactQuery = supabaseAdmin
      .from("contacts")
      .select("id, phone, tags")
      .eq("user_id", userId)
      .limit(1);

    if (params.contactId) {
      contactQuery = contactQuery.eq("id", params.contactId);
    } else if (phone) {
      contactQuery = contactQuery.ilike("phone", `%${phone.slice(-9)}%`);
    }

    const { data: contacts } = await contactQuery;
    const contact = (contacts ?? [])[0] as { id: string; phone?: string; tags?: string[] } | undefined;
    const targetPhone = phone || normalizeContactPhone(String(contact?.phone || ""));
    if (!targetPhone) return { tagged: false, count: 0, threshold };

    const { count, error: cntErr } = await supabaseAdmin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", ["paid", "completed", "confirmed", "delivered"])
      .ilike("customer_phone", `%${targetPhone.slice(-9)}%`);

    if (cntErr) return { tagged: false, count: 0, threshold };
    const ordersCount = count ?? 0;

    if (!contact || !shouldTagVip(ordersCount, threshold)) {
      return { tagged: false, count: ordersCount, threshold };
    }

    const { tags, added } = appendVipTag(contact.tags);
    if (!added) {
      return { tagged: false, count: ordersCount, threshold };
    }

    await supabaseAdmin
      .from("contacts")
      .update({ tags })
      .eq("id", contact.id)
      .eq("user_id", userId);

    return { tagged: true, count: ordersCount, threshold };
  } catch (err: any) {
    console.warn("[VIP] Auto-tag warning:", err?.message || err);
    return { tagged: false, count: 0, threshold: DEFAULT_VIP_THRESHOLD };
  }
}
