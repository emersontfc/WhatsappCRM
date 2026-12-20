import { randomInt } from "node:crypto";
import type { WAMessageKey, WASocket } from "@whiskeysockets/baileys";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { normalizedGroupIdentity } from "./groupModeration.ts";

export interface GroupGrowthSettings {
  goodbye_enabled: boolean;
  goodbye_msg: string;
  summary_enabled: boolean;
  summary_hour: number;
  summary_phone: string | null;
  tag_all_last_sent_at?: string | null;
}

export interface GroupKeywordRule {
  id: string;
  keyword: string;
  reply_text: string;
  reply_mode: "group" | "private";
  active: boolean;
  created_at?: string;
}

export const defaultGroupGrowthSettings: GroupGrowthSettings = {
  goodbye_enabled: false,
  goodbye_msg: "",
  summary_enabled: false,
  summary_hour: 20,
  summary_phone: null,
  tag_all_last_sent_at: null,
};

const TAG_ALL_COOLDOWN_MS = 10 * 60 * 1000;
const KEYWORD_COOLDOWN_MS = 30 * 1000;
const keywordCooldowns = new Map<string, number>();
const tagAllCooldowns = new Map<string, number>();

export function maputoDateAndHour(now = new Date()): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Africa/Maputo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const rawHour = Number(get("hour"));
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number.isFinite(rawHour) ? rawHour % 24 : 0,
  };
}

function isMissingTable(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? "";
  return ["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(code);
}

export async function getGroupGrowthSettings(userId: string, groupJid: string): Promise<{ settings: GroupGrowthSettings; migrationMissing?: boolean }> {
  const { data, error } = await supabaseAdmin
    .from("group_growth_settings")
    .select("goodbye_enabled,goodbye_msg,summary_enabled,summary_hour,summary_phone,tag_all_last_sent_at")
    .eq("user_id", userId)
    .eq("group_jid", groupJid)
    .abortSignal(AbortSignal.timeout(8_000))
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return { settings: { ...defaultGroupGrowthSettings }, migrationMissing: true };
    throw error;
  }
  return {
    settings: data ? {
      goodbye_enabled: Boolean(data.goodbye_enabled),
      goodbye_msg: typeof data.goodbye_msg === "string" ? data.goodbye_msg : "",
      summary_enabled: Boolean(data.summary_enabled),
      summary_hour: Number.isInteger(data.summary_hour) ? data.summary_hour : 20,
      summary_phone: typeof data.summary_phone === "string" ? data.summary_phone : null,
      tag_all_last_sent_at: data.tag_all_last_sent_at ?? null,
    } : { ...defaultGroupGrowthSettings },
  };
}

export async function saveGroupGrowthSettings(userId: string, groupJid: string, body: Record<string, unknown>): Promise<GroupGrowthSettings | null> {
  const patch: Record<string, unknown> = {
    user_id: userId,
    group_jid: groupJid,
    updated_at: new Date().toISOString(),
  };

  if (body.goodbye_enabled !== undefined) {
    if (typeof body.goodbye_enabled !== "boolean") return null;
    patch.goodbye_enabled = body.goodbye_enabled;
  }
  if (body.goodbye_msg !== undefined) {
    if (typeof body.goodbye_msg !== "string" || body.goodbye_msg.length > 800) return null;
    patch.goodbye_msg = body.goodbye_msg.trim();
  }
  if (body.summary_enabled !== undefined) {
    if (typeof body.summary_enabled !== "boolean") return null;
    patch.summary_enabled = body.summary_enabled;
  }
  if (body.summary_hour !== undefined) {
    const hour = Number(body.summary_hour);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
    patch.summary_hour = hour;
  }
  if (body.summary_phone !== undefined) {
    if (body.summary_phone === null || body.summary_phone === "") {
      patch.summary_phone = null;
    } else if (typeof body.summary_phone === "string") {
      const digits = body.summary_phone.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 16) return null;
      patch.summary_phone = digits;
    } else {
      return null;
    }
  }

  const { data, error } = await supabaseAdmin
    .from("group_growth_settings")
    .upsert(patch, { onConflict: "user_id,group_jid" })
    .select("goodbye_enabled,goodbye_msg,summary_enabled,summary_hour,summary_phone,tag_all_last_sent_at")
    .abortSignal(AbortSignal.timeout(8_000))
    .single();
  if (error) throw error;
  return data as GroupGrowthSettings;
}

export async function recordGroupActivity(
  userId: string,
  groupJid: string,
  participantJid: string | null | undefined,
  kind: "message" | "join" | "leave",
): Promise<void> {
  try {
    const { date } = maputoDateAndHour();
    const normalized = participantJid ? normalizedGroupIdentity(participantJid) ?? participantJid : null;
    const { error } = await supabaseAdmin.rpc("agentx_record_group_activity", {
      p_user: userId,
      p_group: groupJid,
      p_participant: normalized,
      p_kind: kind,
      p_date: date,
    }).abortSignal(AbortSignal.timeout(5_000));
    if (error && !isMissingTable(error)) {
      console.warn("[GroupGrowth] Activity record skipped:", error.code);
    }
  } catch {
    // Non-blocking metrics update
  }
}

export async function goodbyeGroupParticipants(
  socket: WASocket,
  userId: string,
  groupJid: string,
  participants: string[],
): Promise<void> {
  if (!participants.length) return;
  const { settings, migrationMissing } = await getGroupGrowthSettings(userId, groupJid);
  if (migrationMissing || !settings.goodbye_enabled || !settings.goodbye_msg.trim()) return;
  const cleanMembers = [...new Set(participants.map((id) => normalizedGroupIdentity(id)).filter((id): id is string => Boolean(id)))];
  if (!cleanMembers.length) return;
  const names = cleanMembers.map((id) => `@${id.split("@")[0]}`).join(", ");
  const text = settings.goodbye_msg.replaceAll("{user}", names);
  await socket.sendMessage(groupJid, { text, mentions: cleanMembers });
}

export async function handleGroupKeywordReply(
  socket: WASocket,
  userId: string,
  groupJid: string,
  key: WAMessageKey,
  rawText: string,
): Promise<boolean> {
  const text = rawText.trim().toLowerCase();
  if (!text) return false;
  const sender = normalizedGroupIdentity(key.participant || key.remoteJid || "");
  if (!sender || sender.endsWith("@g.us")) return false;

  const { data, error } = await supabaseAdmin
    .from("group_keyword_rules")
    .select("id,keyword,reply_text,reply_mode,active")
    .eq("user_id", userId)
    .eq("group_jid", groupJid)
    .eq("active", true)
    .limit(50)
    .abortSignal(AbortSignal.timeout(5_000));
  if (error || !data?.length) return false;

  const match = data.find((rule) => {
    const kw = String(rule.keyword ?? "").trim().toLowerCase();
    return kw.length > 0 && text.includes(kw);
  });
  if (!match) return false;

  const cooldownKey = `${userId}:${groupJid}:${match.id}:${sender}`;
  const now = Date.now();
  const last = keywordCooldowns.get(cooldownKey) ?? 0;
  if (now - last < KEYWORD_COOLDOWN_MS) return false;
  keywordCooldowns.set(cooldownKey, now);
  if (keywordCooldowns.size > 500) {
    for (const [k, ts] of keywordCooldowns) {
      if (now - ts > KEYWORD_COOLDOWN_MS) keywordCooldowns.delete(k);
    }
  }

  const replyText = String(match.reply_text ?? "").trim();
  if (!replyText) return false;

  if (match.reply_mode === "private") {
    await socket.sendMessage(sender, { text: replyText });
  } else {
    await socket.sendMessage(groupJid, { text: replyText, mentions: [sender] });
  }
  return true;
}

export async function checkAndStampTagAllCooldown(userId: string, groupJid: string): Promise<{ allowed: boolean; waitSeconds?: number }> {
  const memKey = `${userId}:${groupJid}`;
  const now = Date.now();
  const memLast = tagAllCooldowns.get(memKey) ?? 0;
  if (now - memLast < TAG_ALL_COOLDOWN_MS) {
    return { allowed: false, waitSeconds: Math.ceil((TAG_ALL_COOLDOWN_MS - (now - memLast)) / 1000) };
  }

  try {
    const { settings, migrationMissing } = await getGroupGrowthSettings(userId, groupJid);
    if (!migrationMissing && settings.tag_all_last_sent_at) {
      const dbLast = Date.parse(settings.tag_all_last_sent_at);
      if (Number.isFinite(dbLast) && now - dbLast < TAG_ALL_COOLDOWN_MS) {
        tagAllCooldowns.set(memKey, dbLast);
        return { allowed: false, waitSeconds: Math.ceil((TAG_ALL_COOLDOWN_MS - (now - dbLast)) / 1000) };
      }
    }
    tagAllCooldowns.set(memKey, now);
    if (!migrationMissing) {
      await supabaseAdmin.from("group_growth_settings").upsert({
        user_id: userId,
        group_jid: groupJid,
        tag_all_last_sent_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(),
      }, { onConflict: "user_id,group_jid" }).abortSignal(AbortSignal.timeout(5_000));
    }
  } catch {
    tagAllCooldowns.set(memKey, now);
  }
  return { allowed: true };
}

export function pickRaffleWinners(participantIds: string[], count: number): string[] {
  const pool = [...new Set(participantIds)];
  const winnersCount = Math.min(Math.max(1, count), pool.length);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, winnersCount);
}

export async function processDailyGroupSummaries(manager: {
  getMe: (userId: string) => { id?: string; phoneNumber?: string } | undefined;
  getGroupMetadata: (userId: string, jid: string) => Promise<{ subject?: string }>;
  sendMessage: (userId: string, jid: string, text: string) => Promise<any>;
}): Promise<void> {
  const { date, hour } = maputoDateAndHour();
  const { data: rows, error } = await supabaseAdmin
    .from("group_growth_settings")
    .select("user_id,group_jid,summary_hour,summary_phone,summary_last_sent_date")
    .eq("summary_enabled", true)
    .lte("summary_hour", hour)
    .limit(50)
    .abortSignal(AbortSignal.timeout(8_000));
  if (error) {
    if (!isMissingTable(error)) console.warn("[GroupGrowth] Daily summary scan failed:", error.code);
    return;
  }

  for (const row of rows ?? []) {
    if (row.summary_last_sent_date === date) continue;
    try {
      const userId = String(row.user_id);
      const groupJid = String(row.group_jid);
      const targetPhone = typeof row.summary_phone === "string" && row.summary_phone.replace(/\D/g, "")
        ? `${row.summary_phone.replace(/\D/g, "")}@s.whatsapp.net`
        : manager.getMe(userId)?.phoneNumber
          ? `${manager.getMe(userId)!.phoneNumber!.replace(/\D/g, "")}@s.whatsapp.net`
          : null;
      if (!targetPhone) continue;

      const dayStart = `${date}T00:00:00+02:00`;
      const dayEnd = `${date}T23:59:59+02:00`;

      const [counterRes, modRes, orderRes, groupMeta] = await Promise.all([
        supabaseAdmin
          .from("group_daily_counters")
          .select("messages_count,joins_count,leaves_count")
          .eq("user_id", userId)
          .eq("group_jid", groupJid)
          .eq("stat_date", date)
          .maybeSingle(),
        supabaseAdmin
          .from("agentx_group_events")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("group_jid", groupJid)
          .gte("created_at", dayStart)
          .lte("created_at", dayEnd),
        supabaseAdmin
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .gte("created_at", dayStart)
          .lte("created_at", dayEnd),
        manager.getGroupMetadata(userId, groupJid).catch(() => ({ subject: groupJid })),
      ]);

      const msgs = counterRes.data?.messages_count ?? 0;
      const joins = counterRes.data?.joins_count ?? 0;
      const leaves = counterRes.data?.leaves_count ?? 0;
      const moderated = modRes.count ?? 0;
      const orders = orderRes.count ?? 0;
      const name = groupMeta.subject || "Grupo";

      const summary = [
        `*Resumo diário do grupo — ${name}*`,
        `Data: ${date.split("-").reverse().join("/")}`,
        "",
        `• Mensagens: ${msgs}`,
        `• Entradas: ${joins}`,
        `• Saídas: ${leaves}`,
        `• Ações de moderação: ${moderated}`,
        `• Pedidos na conta hoje: ${orders}`,
      ].join("\n");

      const sent = await manager.sendMessage(userId, targetPhone, summary);
      if (sent?.key?.id) {
        await supabaseAdmin
          .from("group_growth_settings")
          .update({ summary_last_sent_date: date, updated_at: new Date().toISOString() })
          .eq("user_id", userId)
          .eq("group_jid", groupJid)
          .abortSignal(AbortSignal.timeout(5_000));
      }
    } catch {
      // Skip offline sessions or individual group failures
    }
  }
}
