import { randomUUID } from "node:crypto";
import express, { type Response } from "express";
import type { GroupMetadata, GroupParticipant } from "@whiskeysockets/baileys";
import type { AuthRequest } from "../middleware/auth.ts";
import { groupParticipant, invalidateGroupRules, isGroupAdmin, isGroupJid, normalizedGroupIdentity } from "../services/groupModeration.ts";
import { defaultGroupPolicy, defaultModerationPolicy, readGroupPolicy, readModerationPolicy } from "../services/groupPolicy.ts";
import { readSellerAvailableStock } from "../services/sellerStock.ts";
import { readContactPhone } from "../../shared/contactPhone.ts";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { whatsappManager } from "../whatsappManager.ts";
import {
  createGroupTemplate,
  deleteGroupTemplate,
  getGroupAntiSpam,
  getGroupKeywords,
  getGroupWelcomeConfig,
  listGroupTemplates,
  setGroupAntiSpam,
  setGroupKeywords,
  setGroupWelcomeConfig,
} from "../services/groupProStore.ts";

type GroupContext = { userId: string; jid: string; group: GroupMetadata; self: GroupParticipant };

const groups = express.Router();
const memberJid = /^\d{5,20}@(s\.whatsapp\.net|lid)$/;
const productUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isoInstant = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/;

function forGroup(adminOnly: boolean, handle: (req: AuthRequest, res: Response, context: GroupContext) => Promise<unknown>) {
  return async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    const { jid } = req.params;
    if (!userId) return res.status(401).json({ error: "Inicia sessão para gerir grupos." });
    if (!isGroupJid(jid)) return res.status(400).json({ error: "Grupo inválido." });
    res.set("Cache-Control", "no-store");
    try {
      const group = await whatsappManager.getGroupMetadata(userId, jid);
      if (group.id !== jid) return res.status(502).json({ error: "O WhatsApp não confirmou a identidade do grupo." });
      const identity = whatsappManager.getMe(userId);
      const self = groupParticipant(group, identity?.id, identity?.lid, identity?.phoneNumber);
      if (!self || (adminOnly && !isGroupAdmin(self))) {
        return res.status(403).json({ error: adminOnly
          ? "A conta ligada precisa de ser administradora do grupo."
          : "A conta ligada não é membro do grupo." });
      }
      return await handle(req, res, { userId, jid, group, self });
    } catch (error) {
      if (error instanceof Error && ["WhatsApp não conectado", "WhatsApp session not connected."].includes(error.message)) {
        return res.status(409).json({ error: "Liga o WhatsApp para continuar." });
      }
      return res.status(502).json({ error: "O WhatsApp não confirmou a operação. Atualiza o grupo antes de repetir." });
    }
  };
}

// =============================================================================
// AgentX Group Pro — Enquetes, Banco de Anúncios, Ranking e Boas-vindas com Loja
// (Must be registered BEFORE "/:jid" so "pro" isn't treated as a group jid)
// =============================================================================
groups.get("/pro/templates", (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Não autenticado." });
  return res.json({ success: true, templates: listGroupTemplates(userId) });
});

groups.post("/pro/templates", (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Não autenticado." });
  const title = String(req.body?.title || "").trim();
  const text = String(req.body?.text || "").trim();
  const price = req.body?.price ? String(req.body.price).trim() : null;
  if (!title || !text) {
    return res.status(400).json({ success: false, error: "Preenche o título e o texto do anúncio." });
  }
  const template = createGroupTemplate(userId, { title, text, price });
  return res.status(201).json({ success: true, template });
});

groups.delete("/pro/templates/:id", (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Não autenticado." });
  const ok = deleteGroupTemplate(userId, String(req.params.id || ""));
  if (!ok) return res.status(404).json({ success: false, error: "Template não encontrado." });
  return res.json({ success: true });
});

groups.post("/:jid/poll", forGroup(false, async (req, res, { userId, jid }) => {
  const question = String(req.body?.question || "").trim();
  const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
  const options = rawOptions.map((o: unknown) => String(o || "").trim()).filter(Boolean).slice(0, 12);
  const selectableCount = Math.max(1, Math.floor(Number(req.body?.selectableCount || 1)));
  if (!question || options.length < 2) {
    return res.status(400).json({ success: false, error: "Indica a pergunta e pelo menos 2 opções." });
  }
  try {
    await whatsappManager.sendGroupPoll(userId, jid, question, options, selectableCount);
    return res.json({ success: true, message: "Enquete enviada para o grupo!" });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Erro ao enviar enquete." });
  }
}));

groups.get("/:jid/activity", forGroup(false, async (_req, res, { userId, jid }) => {
  const msgs = whatsappManager.getGroupMessages(userId, jid);
  const bySender = new Map<string, number>();
  let inbound = 0;
  let outbound = 0;
  for (const m of msgs) {
    if (m.type === "outbound") {
      outbound += 1;
    } else {
      inbound += 1;
      const key = (m.sender || "Membro").trim() || "Membro";
      bySender.set(key, (bySender.get(key) ?? 0) + 1);
    }
  }
  const ranking = [...bySender.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  return res.json({ success: true, total: msgs.length, inbound, outbound, ranking });
}));

groups.get("/:jid/welcome-link", forGroup(false, async (_req, res, { userId, jid }) => {
  const config = getGroupWelcomeConfig(userId, jid);
  let storeUrl: string | null = null;
  try {
    const { data: store } = await supabaseAdmin
      .from("store_pages")
      .select("slug, is_published")
      .eq("user_id", userId)
      .maybeSingle();
    if (store?.slug) {
      const appUrl = (process.env.APP_URL || "https://agentx.kazix.site").replace(/\/+$/, "");
      storeUrl = `${appUrl}/loja/${store.slug}`;
    }
  } catch {
    // ignore
  }
  return res.json({ success: true, config, storeUrl });
}));

groups.put("/:jid/welcome-link", forGroup(false, async (req, res, { userId, jid }) => {
  const config = setGroupWelcomeConfig(userId, jid, {
    enabled: req.body?.enabled,
    message: req.body?.message,
    includeStoreLink: req.body?.includeStoreLink,
  });
  return res.json({ success: true, config, message: "Boas-vindas guardadas!" });
}));

groups.get("/:jid", forGroup(false, async (_req, res, { group, self }) => {
  const { id, subject, desc, announce, restrict, joinApprovalMode, participants } = group;
  return res.json({ success: true, metadata: { id, subject, desc, announce, restrict, joinApprovalMode, participants },
    permissions: { manage: isGroupAdmin(self), post: !announce || isGroupAdmin(self), selfId: self.id } });
}));

async function showGroupPolicy(res: Response, userId: string, jid: string, announce: boolean | undefined) {
  const signal = AbortSignal.timeout(8_000);
  const [rules, schedule, warnings] = await Promise.all([
    supabaseAdmin.from("group_rules").select("allowed_link_hosts,blocked_words,warning_limit")
      .eq("user_id", userId).eq("group_jid", jid).abortSignal(signal).maybeSingle(),
    supabaseAdmin.from("agentx_group_hours").select("enabled,timezone,days,opens_at,closes_at,next_run_at,last_run_at,last_outcome")
      .eq("user_id", userId).eq("group_jid", jid).abortSignal(signal).maybeSingle(),
    supabaseAdmin.from("agentx_group_warnings").select("id,participant_jid,rule,warning_number,warning_limit,status,created_at")
      .eq("user_id", userId).eq("group_jid", jid).order("created_at", { ascending: false }).order("id", { ascending: false })
      .limit(30).abortSignal(signal),
  ]);
  const error = rules.error || schedule.error || warnings.error;
  if (error) {
    const missing = ["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(error.code);
    return res.status(503).json({ error: missing ? "Aplica a migração 28 para usar estas regras e horários." : "As regras e os horários estão indisponíveis." });
  }
  return res.json({ success: true, rules: rules.data ?? defaultGroupPolicy, schedule: schedule.data,
    warnings: warnings.data ?? [], announce: announce ?? null });
}

groups.get("/:jid/policy", forGroup(false, async (_req, res, { userId, jid, group }) => showGroupPolicy(res, userId, jid, group.announce)));

groups.put("/:jid/policy", forGroup(true, async (req, res, { userId, jid, group }) => {
  const policy = readGroupPolicy(req.body);
  if (!policy) return res.status(400).json({ error: "Verifica os domínios, palavras, avisos e horários do grupo." });
  const { error } = await supabaseAdmin.rpc("agentx_set_group_policy", {
    p_user: userId, p_group: jid, p_rules: policy.rules, p_schedule: policy.schedule,
  }).abortSignal(AbortSignal.timeout(8_000));
  if (error?.code === "55P03") return res.status(409).json({ error: "O WhatsApp está a aplicar o horário atual. Tenta novamente daqui a pouco." });
  if (error?.code === "22023") return res.status(400).json({ error: "As regras ou o horário do grupo não são válidos." });
  if (error) return res.status(503).json({ error: "A base não confirmou a gravação destas regras e horários." });
  invalidateGroupRules(userId, jid);
  return showGroupPolicy(res, userId, jid, group.announce);
}));

const moderationFields = "moderation_actions,moderation_warning,catalog_sales_enabled";

async function showModeration(res: Response, userId: string, jid: string, includeReviews: boolean) {
  const signal = AbortSignal.timeout(8_000);
  const [policy, reviews] = await Promise.all([
    supabaseAdmin.from("group_rules").select(moderationFields).eq("user_id", userId).eq("group_jid", jid)
      .abortSignal(signal).maybeSingle(),
    includeReviews ? supabaseAdmin.from("agentx_group_events")
      .select("id,rule,action,outcome,participant_jid,review_status,created_at")
      .eq("user_id", userId).eq("group_jid", jid).eq("review_status", "pending")
      .order("id", { ascending: false }).limit(30).abortSignal(signal)
      : { data: [], error: null },
  ]);
  if (policy.error || reviews.error) return res.status(503).json({ error: "A configuração de moderação está indisponível." });
  return res.json({ success: true, policy: policy.data ?? defaultModerationPolicy, reviews: reviews.data ?? [] });
}

groups.get("/:jid/moderation", forGroup(false, async (_req, res, { userId, jid, self }) =>
  showModeration(res, userId, jid, isGroupAdmin(self))));

groups.put("/:jid/moderation", forGroup(true, async (req, res, { userId, jid }) => {
  const policy = readModerationPolicy(req.body);
  if (!policy) return res.status(400).json({ error: "Verifica as ações de moderação e o texto do aviso." });
  const { error } = await supabaseAdmin.from("group_rules").upsert({
    ...policy, user_id: userId, group_jid: jid, updated_at: new Date().toISOString()
  }, { onConflict: "user_id,group_jid" }).abortSignal(AbortSignal.timeout(8_000));
  if (error) return res.status(503).json({ error: "A base não confirmou a gravação da moderação." });
  invalidateGroupRules(userId, jid);
  return showModeration(res, userId, jid, true);
}));

groups.patch("/:jid/moderation/reviews/:id", forGroup(true, async (req, res, { userId, jid }) => {
  const { id } = req.params;
  const { decision } = req.body ?? {};
  if (!/^[1-9]\d{0,17}$/.test(id) || (decision !== "reviewed" && decision !== "dismissed")) {
    return res.status(400).json({ error: "Decisão de revisão inválida." });
  }
  const { data, error } = await supabaseAdmin.from("agentx_group_events")
    .update({ review_status: decision, reviewed_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", userId).eq("group_jid", jid).eq("review_status", "pending")
    .select("id").abortSignal(AbortSignal.timeout(8_000)).maybeSingle();
  if (error) return res.status(503).json({ error: "A base não confirmou a conclusão da revisão." });
  if (!data) return res.status(404).json({ error: "Esta ocorrência já saiu da fila ou não pertence ao grupo." });
  return res.json({ success: true });
}));

groups.post("/:jid/subject", forGroup(true, async (req, res, { userId, jid }) => {
  const subject = typeof req.body?.subject === "string" ? req.body.subject.trim() : "";
  if (!subject || subject.length > 100) return res.status(400).json({ error: "Escreve um nome entre 1 e 100 caracteres." });
  await whatsappManager.updateGroupSubject(userId, jid, subject);
  return res.json({ success: true });
}));

groups.patch("/:jid/settings", forGroup(true, async (req, res, { userId, jid, group }) => {
  const { field, value } = req.body ?? {};
  if (field === "description" && typeof value === "string" && value.length <= 2048) {
    await whatsappManager.updateGroupDescription(userId, jid, value.trim());
  } else if ((field === "announce" || field === "restrict" || field === "joinApprovalMode") && typeof value === "boolean") {
    if (field === "announce") {
      if (group.announce === value) return res.json({ success: true, announce: value });
      await whatsappManager.updateGroupAccess(userId, jid, field, value);
      const confirmed = await whatsappManager.getGroupMetadata(userId, jid);
      if (confirmed.id !== jid || confirmed.announce !== value) {
        return res.status(409).json({ error: "O WhatsApp ainda não confirmou quem pode escrever. Atualiza o grupo antes de repetir." });
      }
      return res.json({ success: true, announce: confirmed.announce });
    }
    await whatsappManager.updateGroupAccess(userId, jid, field, value);
  } else {
    return res.status(400).json({ error: "Definição do grupo inválida." });
  }
  return res.json({ success: true });
}));

function invite(reset: boolean) {
  return forGroup(true, async (_req, res, { userId, jid }) => {
    const code = await whatsappManager.getGroupInvite(userId, jid, reset);
    if (!code || !/^[A-Za-z0-9_-]{8,128}$/.test(code)) {
      return res.status(502).json({ error: "O WhatsApp não confirmou o link de convite." });
    }
    return res.json({ success: true, url: `https://chat.whatsapp.com/${code}` });
  });
}

groups.get("/:jid/invite", invite(false));
groups.post("/:jid/invite/reset", invite(true));

groups.get("/:jid/requests", forGroup(true, async (_req, res, { userId, jid }) => {
  const items = await whatsappManager.getGroupJoinRequests(userId, jid);
  const participants = [...new Set(items.map((item) => normalizedGroupIdentity(item.jid)))]
    .filter((id): id is string => Boolean(id && memberJid.test(id)));
  return res.json({ success: true, participants });
}));

groups.post("/:jid/requests", forGroup(true, async (req, res, { userId, jid }) => {
  const { participant, action } = req.body ?? {};
  if (typeof participant !== "string" || !memberJid.test(participant) || (action !== "approve" && action !== "reject")) {
    return res.status(400).json({ error: "Pedido de entrada inválido." });
  }
  const result = await whatsappManager.reviewGroupJoinRequest(userId, jid, participant, action);
  if (!result.some((item) => normalizedGroupIdentity(item.jid) === participant && item.status === "200")) {
    return res.status(409).json({ error: "O WhatsApp não confirmou a decisão. Atualiza os pedidos pendentes." });
  }
  return res.json({ success: true });
}));

groups.post("/:jid/participants", forGroup(true, async (req, res, { userId, jid, group, self }) => {
  const { participants, action } = req.body ?? {};
  if (!Array.isArray(participants) || participants.length === 0 || participants.length > 20 ||
    (action !== "add" && action !== "remove" && action !== "promote" && action !== "demote")) {
    return res.status(400).json({ error: "Ação sobre membros inválida." });
  }
  const targets = new Set<string>();
  for (const value of participants) {
    const id = typeof value === "string" ? normalizedGroupIdentity(value.trim()) : undefined;
    if (action === "add") {
      const phone = readContactPhone(id);
      if (!phone) {
        return res.status(400).json({ error: "Introduz um número de telefone com indicativo." });
      }
      const phoneJid = `${phone}@s.whatsapp.net`;
      if (!groupParticipant(group, phoneJid)) targets.add(phoneJid);
      continue;
    }
    const member = id && memberJid.test(id) ? groupParticipant(group, id) : undefined;
    const owner = groupParticipant(group, group.owner, group.ownerPn);
    if (!member || member.id === self.id || member.id === owner?.id || member.admin === "superadmin" || member.isSuperAdmin) {
      return res.status(400).json({ error: "Seleciona outro membro do grupo. O criador e a conta ligada estão protegidos." });
    }
    if ((action === "promote" && isGroupAdmin(member)) || (action === "demote" && !isGroupAdmin(member))) continue;
    targets.add(member.id);
  }
  if (!targets.size) return res.json({ success: true, status: "unchanged" });
  const result = await whatsappManager.updateGroupParticipants(userId, jid, [...targets], action);
  // The gateway may return an IQ success while rejecting individual participants.
  if (result.length !== targets.size || result.some((item) => item.status !== "200")) {
    const privacy = action === "add" && result.some((item) => item.status === "403");
    return res.status(409).json({ error: privacy
      ? "O WhatsApp exige convite para este número. Partilha o link do grupo com a pessoa."
      : "O WhatsApp não confirmou todos os membros. Atualiza a lista antes de repetir." });
  }
  const confirmed = await whatsappManager.getGroupMetadata(userId, jid);
  const identities = (group: GroupMetadata, id: string) => {
    const person = groupParticipant(group, id);
    return [person?.id, person?.lid, person?.phoneNumber].map(normalizedGroupIdentity).filter(Boolean);
  };
  const verified = confirmed.id === jid && [...targets].every((target) => {
    const equivalent = [normalizedGroupIdentity(target), ...identities(group, target), ...identities(confirmed, target)];
    if (!result.some((item) => equivalent.includes(normalizedGroupIdentity(item.jid)))) return false;
    const participant = groupParticipant(confirmed, ...equivalent);
    return action === "remove" ? !participant :
      Boolean(participant && (action === "add" || isGroupAdmin(participant) === (action === "promote")));
  });
  if (!verified) return res.status(409).json({ error: "A lista do WhatsApp ainda não confirma a alteração. Atualiza os membros antes de repetir." });
  return res.json({ success: true, status: "confirmed" });
}));

function forGroupPost(handle: (req: AuthRequest, res: Response, context: GroupContext) => Promise<unknown>) {
  return forGroup(false, async (req, res, context) => {
    if (context.group.announce && !isGroupAdmin(context.self)) {
      return res.status(403).json({ error: "Só administradores podem escrever neste grupo." });
    }
    return handle(req, res, context);
  });
}

async function sendGroupText(res: Response, userId: string, jid: string, text: string) {
  const result = await whatsappManager.sendMessage(userId, jid, text);
  if (!result?.key?.id) return res.status(502).json({ error: "Envio por confirmar. Consulta o grupo antes de repetir." });
  return res.json({ success: true, status: "sent" });
}

groups.post("/:jid/announce", forGroupPost(async (req, res, { userId, jid, group, self }) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > 4096) return res.status(400).json({ error: "Escreve um anúncio entre 1 e 4096 caracteres." });
  const mentionAll = Boolean(req.body?.mentionAll || req.body?.tagAll);
  const visibleTags = Boolean(req.body?.visibleTags);
  if (mentionAll) {
    const stripDevice = (raw: string) => raw.replace(/:\d+(?=@)/, "").trim();
    const selfClean = stripDevice(String(self.id || ""));
    const mentionSet = new Set<string>();
    const visibleDigits: string[] = [];

    for (const p of group.participants ?? []) {
      const pid = stripDevice(String(p.id || ""));
      const pPhone = stripDevice(String((p as any).phoneNumber || (p as any).jid || ""));
      if (!pid || pid === selfClean) continue;
      if (pPhone && pPhone !== selfClean) {
        mentionSet.add(pPhone);
        const digits = pPhone.split("@")[0].replace(/\D/g, "");
        if (digits && !visibleDigits.includes(digits)) visibleDigits.push(digits);
      } else {
        mentionSet.add(pid);
        const digits = pid.split("@")[0].replace(/\D/g, "");
        if (digits && !visibleDigits.includes(digits)) visibleDigits.push(digits);
      }
    }

    const mentions = Array.from(mentionSet);
    const finalText =
      visibleTags && visibleDigits.length > 0 && visibleDigits.length <= 120
        ? `${text}\n\n${visibleDigits.map((d) => `@${d}`).join(" ")}`.slice(0, 4096)
        : text;

    const result = await whatsappManager.sendGroupMentionAll(userId, jid, finalText, mentions);
    if (!result?.key?.id) return res.status(502).json({ error: "Envio por confirmar. Consulta o grupo antes de repetir." });
    return res.json({ success: true, status: "sent", mentioned: mentions.length });
  }
  return sendGroupText(res, userId, jid, text);
}));

function promotionProducts(userId: string) {
  return supabaseAdmin.from("products").select("id,name,price,currency")
    .eq("user_id", userId).eq("is_active", true).gt("stock", 0).gt("price", 0);
}

groups.get("/:jid/promotion-products", forGroupPost(async (_req, res, { userId }) => {
  try {
    const [{ data, error }, available] = await Promise.all([
      promotionProducts(userId).order("name").limit(100),
      readSellerAvailableStock(userId)
    ]);
    if (error) throw error;
    return res.json({ success: true, products: (data ?? []).filter((product) => (available.get(product.id) ?? 0) > 0) });
  } catch {
    return res.status(503).json({ error: "Não foi possível consultar o catálogo." });
  }
}));

async function buildPromotionMessage(userId: string, text: unknown, productId: unknown): Promise<{ message: string } | { status: number; error: string }> {
  const caption = typeof text === "string" ? text.trim() : "";
  if ((text !== undefined && typeof text !== "string") ||
      (productId != null && productId !== "" && (typeof productId !== "string" || !productUuid.test(productId)))) {
    return { status: 400, error: "Seleciona um produto ou escreve o texto da promoção." };
  }

  let productLine = "";
  if (typeof productId === "string" && productId) {
    const { data: product, error } = await promotionProducts(userId).eq("id", productId).maybeSingle();
    if (error) return { status: 503, error: "Não foi possível consultar o produto." };
    const price = Number(product?.price);
    if (!product || typeof product.name !== "string" || !product.name.trim() || !Number.isFinite(price) || price <= 0) {
      return { status: 409, error: "Este produto já não está disponível no catálogo." };
    }
    try {
      const available = await readSellerAvailableStock(userId);
      if ((available.get(product.id) ?? 0) <= 0) {
        return { status: 409, error: "Este produto ficou sem stock disponível para promover." };
      }
    } catch {
      return { status: 503, error: "Não foi possível confirmar o stock do produto." };
    }
    const name = product.name.trim().replace(/\s+/g, " ").slice(0, 180);
    const currency = product.currency?.trim().slice(0, 12) || "MT";
    const amount = price.toLocaleString("pt-MZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    productLine = `*${name}*\nPreço: ${amount} ${currency}`;
  }
  const content = [caption, productLine].filter(Boolean).join("\n\n");
  const message = `*Promoção*\n\n${content}`;
  if (!content || message.length > 4096) return { status: 400, error: "A promoção deve ter entre 1 e 4096 caracteres." };
  return { message };
}

groups.post("/:jid/promotions", forGroupPost(async (req, res, { userId, jid }) => {
  const built = await buildPromotionMessage(userId, req.body?.text, req.body?.productId);
  if ("error" in built) return res.status(built.status).json({ error: built.error });
  return sendGroupText(res, userId, jid, built.message);
}));

groups.post("/:jid/polls", forGroupPost(async (req, res, { userId, jid }) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const rawOptions = Array.isArray(req.body?.options)
    ? req.body.options
    : Array.isArray(req.body?.values) ? req.body.values : null;

  if (!name || name.length > 255) {
    return res.status(400).json({ error: "Escreve uma pergunta entre 1 e 255 caracteres." });
  }
  if (!rawOptions || rawOptions.length < 2 || rawOptions.length > 12) {
    return res.status(400).json({ error: "Indica entre 2 e 12 opções para a votação." });
  }

  const seen = new Set<string>();
  const options: string[] = [];
  for (const item of rawOptions) {
    const label = typeof item === "string" ? item.trim() : "";
    if (!label || label.length > 100) {
      return res.status(400).json({ error: "Cada opção deve ter entre 1 e 100 caracteres." });
    }
    const key = label.toLowerCase();
    if (seen.has(key)) {
      return res.status(400).json({ error: "As opções da votação devem ser diferentes." });
    }
    seen.add(key);
    options.push(label);
  }

  const rawSelectable = req.body?.selectableCount ?? 1;
  const selectableCount = Number(rawSelectable);
  if (!Number.isInteger(selectableCount) || selectableCount < 1 || selectableCount > options.length) {
    return res.status(400).json({ error: "O número de escolhas permitidas é inválido." });
  }

  const result = await whatsappManager.sendGroupPoll(userId, jid, name, options, selectableCount);
  if (!result?.key?.id) {
    return res.status(502).json({ error: "Votação por confirmar. Consulta o grupo antes de repetir." });
  }
  return res.json({ success: true, status: "sent", messageId: result.key.id });
}));

groups.get("/:jid/scheduled-promotions", forGroup(false, async (_req, res, { userId, jid }) => {
  try {
    const signal = AbortSignal.timeout(8_000);
    const { data, error } = await supabaseAdmin
      .from("scheduled_messages")
      .select("id,message,scheduled_at,status,repeat_days,repeat_weekdays,repeat_zone,error")
      .eq("user_id", userId)
      .eq("target_type", "group")
      .eq("group_jid", jid)
      .order("scheduled_at", { ascending: true })
      .limit(25)
      .abortSignal(signal);
    if (error) {
      const missingWeekday = ["42703", "PGRST204"].includes(error.code ?? "");
      if (missingWeekday) {
        const fallback = await supabaseAdmin
          .from("scheduled_messages")
          .select("id,message,scheduled_at,status,repeat_days,repeat_zone,error")
          .eq("user_id", userId)
          .eq("target_type", "group")
          .eq("group_jid", jid)
          .order("scheduled_at", { ascending: true })
          .limit(25)
          .abortSignal(signal);
        if (fallback.error) throw fallback.error;
        return res.json({
          success: true,
          items: (fallback.data ?? []).map((item) => ({ ...item, repeat_weekdays: null })),
          weekdaysSupported: false,
        });
      }
      throw error;
    }
    return res.json({ success: true, items: data ?? [], weekdaysSupported: true });
  } catch {
    return res.status(503).json({ error: "Não foi possível carregar as promoções agendadas." });
  }
}));

groups.post("/:jid/scheduled-promotions", forGroupPost(async (req, res, { userId, jid, group }) => {
  const built = await buildPromotionMessage(userId, req.body?.text, req.body?.productId);
  if ("error" in built) return res.status(built.status).json({ error: built.error });

  const incoming = typeof req.body?.scheduled_at === "string" ? req.body.scheduled_at.trim() : "";
  const scheduledAt = Date.parse(incoming);
  if (!isoInstant.test(incoming) || !Number.isFinite(scheduledAt) || scheduledAt < Date.now() - 120_000) {
    return res.status(400).json({ error: "Escolhe uma data e hora válidas para agendar a promoção." });
  }

  let repeatZone = typeof req.body?.repeat_zone === "string" && req.body.repeat_zone.trim()
    ? req.body.repeat_zone.trim()
    : "Africa/Maputo";
  try {
    repeatZone = new Intl.DateTimeFormat("pt-MZ", { timeZone: repeatZone }).resolvedOptions().timeZone;
  } catch {
    return res.status(400).json({ error: "O fuso horário indicado é inválido." });
  }

  const repeatDays = Number(req.body?.repeat_days ?? 0);
  if (!Number.isInteger(repeatDays) || repeatDays < 0 || repeatDays > 90) {
    return res.status(400).json({ error: "O intervalo de repetição deve ser entre 0 e 90 dias." });
  }

  let repeatWeekdays: number[] | null = null;
  if (Array.isArray(req.body?.repeat_weekdays) && req.body.repeat_weekdays.length > 0) {
    const valid: number[] = Array.from(new Set(req.body.repeat_weekdays.map((d: unknown) => Number(d))));
    if (valid.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      return res.status(400).json({ error: "Seleciona dias da semana válidos." });
    }
    repeatWeekdays = valid.sort((a, b) => a - b);
  }

  const scheduledISO = new Date(scheduledAt).toISOString();
  const requestKey = typeof req.body?.request_key === "string" && productUuid.test(req.body.request_key)
    ? req.body.request_key
    : randomUUID();
  const payload: Record<string, unknown> = {
    user_id: userId,
    target_type: "group",
    group_jid: jid,
    group_name: group.subject || null,
    contact_id: null,
    phone: null,
    message: built.message,
    scheduled_at: scheduledISO,
    status: "pending",
    attempts: 0,
    error: null,
    retry_at: null,
    repeat_days: repeatWeekdays ? 0 : repeatDays,
    repeat_zone: repeatZone,
    repeat_anchor_at: scheduledISO,
    request_key: requestKey,
    ...(repeatWeekdays ? { repeat_weekdays: repeatWeekdays } : {}),
  };

  try {
    const { data, error } = await supabaseAdmin
      .from("scheduled_messages")
      .insert(payload)
      .select("id")
      .abortSignal(AbortSignal.timeout(8_000))
      .maybeSingle();
    if (error) {
      const code = error.code ?? "";
      if (["42703", "PGRST204"].includes(code)) {
        return res.status(503).json({
          error: "Aplica a migração 47 no Supabase para usar dias da semana ou intervalos personalizados."
        });
      }
      if (error.message?.includes("Recorrência inválida")) {
        return res.status(400).json({
          error: "Para intervalos personalizados ou dias da semana, aplica primeiro a migração 47 no Supabase."
        });
      }
      throw error;
    }
    if (!data) return res.status(503).json({ error: "A base de dados não confirmou o agendamento." });
    return res.status(201).json({ success: true, id: data.id });
  } catch {
    return res.status(503).json({ error: "Não foi possível agendar a promoção." });
  }
}));

groups.delete("/:jid/scheduled-promotions/:id", forGroupPost(async (req, res, { userId, jid }) => {
  const { id } = req.params;
  if (!productUuid.test(id)) return res.status(400).json({ error: "Agendamento inválido." });
  try {
    const { data, error } = await supabaseAdmin
      .from("scheduled_messages")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .eq("target_type", "group")
      .eq("group_jid", jid)
      .neq("status", "processing")
      .select("id")
      .abortSignal(AbortSignal.timeout(8_000))
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: "Agendamento não encontrado ou já em envio." });
    return res.json({ success: true });
  } catch {
    return res.status(503).json({ error: "Não foi possível cancelar a promoção agendada." });
  }
}));

// Broadcast an announcement to multiple groups with safe pacing delay
groups.post("/broadcast", async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Não autenticado." });
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const groupJids: string[] = Array.isArray(req.body?.groupJids)
    ? Array.from(new Set<string>(req.body.groupJids.map((j: unknown) => String(j || "").trim()).filter(isGroupJid))).slice(0, 15)
    : [];
  if (!text || text.length > 4096) return res.status(400).json({ error: "Escreve a mensagem (até 4096 caracteres)." });
  if (!groupJids.length) return res.status(400).json({ error: "Escolhe pelo menos 1 grupo." });

  const sent: string[] = [];
  const failed: Array<{ jid: string; error: string }> = [];

  for (let i = 0; i < groupJids.length; i++) {
    const gjid = groupJids[i];
    try {
      const result = await whatsappManager.sendMessage(userId, gjid, text);
      if (result?.key?.id) {
        sent.push(gjid);
      } else {
        failed.push({ jid: gjid, error: "Sem confirmação do WhatsApp." });
      }
    } catch (err: any) {
      failed.push({ jid: gjid, error: err?.message || "Falha ao enviar." });
    }
    if (i < groupJids.length - 1) {
      await new Promise((r) => setTimeout(r, 2_500));
    }
  }

  return res.json({ success: true, sentCount: sent.length, failedCount: failed.length, sent, failed });
});

// Export group members as CSV
groups.get("/:jid/members/csv", forGroup(false, async (_req, res, { group }) => {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = ["Nome", "Telefone", "Funcao"].join(",");
  const rows = (group.participants ?? []).map((p) => {
    const raw = String((p as any).phoneNumber || (p as any).jid || p.id || "");
    const digits = raw.split("@")[0].split(":")[0].replace(/\D/g, "");
    const role = p.admin === "superadmin" ? "Super Admin" : p.admin === "admin" ? "Admin" : "Membro";
    const name = String((p as any).notify || (p as any).name || digits || "Membro");
    return [esc(name), esc(digits), esc(role)].join(",");
  });
  const safeName = String(group.subject || "grupo").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="membros-${safeName}.csv"`);
  return res.send([header, ...rows].join("\n"));
}));

// Weekly group report
groups.get("/:jid/report", forGroup(false, async (_req, res, { userId, jid, group }) => {
  const participants = group.participants ?? [];
  const adminCount = participants.filter((p) => p.admin === "admin" || p.admin === "superadmin").length;
  const msgs = whatsappManager.getGroupMessages(userId, jid) ?? [];
  const cutoff = Date.now() - 7 * 86_400_000;
  const weekMsgs = msgs.filter((m: any) => {
    const ts = m?.timestamp ? Date.parse(m.timestamp) : 0;
    return ts >= cutoff;
  });
  const inbound = weekMsgs.filter((m: any) => m.type === "inbound").length;
  const outbound = weekMsgs.filter((m: any) => m.type === "outbound").length;
  const counts = new Map<string, number>();
  for (const m of weekMsgs) {
    if (m.type !== "inbound") continue;
    const sender = String(m.sender || "Membro");
    counts.set(sender, (counts.get(sender) || 0) + 1);
  }
  const topActive = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, count]) => ({ name, count }));

  return res.json({
    success: true,
    report: {
      groupName: group.subject || "Grupo",
      totalMembers: participants.length,
      adminCount,
      messagesLast7Days: weekMsgs.length,
      inbound,
      outbound,
      topActive,
      generatedAt: new Date().toISOString(),
    },
  });
}));

// Group extras (keyword auto-replies, anti-spam, private welcome)
groups.get("/:jid/extras", forGroup(false, async (_req, res, { userId, jid }) => {
  return res.json({
    success: true,
    keywords: getGroupKeywords(userId, jid),
    antiSpam: getGroupAntiSpam(userId, jid),
    welcome: getGroupWelcomeConfig(userId, jid),
  });
}));

groups.put("/:jid/extras", forGroup(true, async (req, res, { userId, jid }) => {
  const keywords = Array.isArray(req.body?.keywords)
    ? setGroupKeywords(userId, jid, req.body.keywords)
    : getGroupKeywords(userId, jid);
  const antiSpam = req.body?.antiSpam && typeof req.body.antiSpam === "object"
    ? setGroupAntiSpam(userId, jid, req.body.antiSpam)
    : getGroupAntiSpam(userId, jid);
  const welcome = req.body?.welcome && typeof req.body.welcome === "object"
    ? setGroupWelcomeConfig(userId, jid, req.body.welcome)
    : getGroupWelcomeConfig(userId, jid);

  return res.json({ success: true, keywords, antiSpam, welcome });
}));

groups.post("/:jid/leave", forGroup(false, async (_req, res, { userId, jid }) => {
  await whatsappManager.leaveGroup(userId, jid);
  return res.json({ success: true });
}));

export default groups;
