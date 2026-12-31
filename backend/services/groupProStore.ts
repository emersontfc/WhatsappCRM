import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export interface GroupAdTemplate {
  id: string;
  title: string;
  text: string;
  price?: string | null;
  createdAt: string;
}

export interface GroupWelcomeConfig {
  enabled: boolean;
  message: string;
  includeStoreLink: boolean;
  sendInPrivate?: boolean;
  updatedAt: string;
}

export interface GroupKeywordRule {
  id: string;
  keyword: string;
  reply: string;
  replyInPrivate: boolean;
}

export interface GroupAntiSpamConfig {
  enabled: boolean;
  blockedWords: string[];
  maxMessagesPerMinute: number;
}

interface UserGroupProData {
  templates: GroupAdTemplate[];
  welcomeByGroup: Record<string, GroupWelcomeConfig>;
  keywordsByGroup: Record<string, GroupKeywordRule[]>;
  antiSpamByGroup: Record<string, GroupAntiSpamConfig>;
}

const DEFAULT_DATA: UserGroupProData = {
  templates: [],
  welcomeByGroup: {},
  keywordsByGroup: {},
  antiSpamByGroup: {},
};

function storePath(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(process.cwd(), "whatsapp_sessions_data", `group_pro_${safe}.json`);
}

function readStore(userId: string): UserGroupProData {
  try {
    const fp = storePath(userId);
    if (!fs.existsSync(fp)) {
      return { templates: [], welcomeByGroup: {}, keywordsByGroup: {}, antiSpamByGroup: {} };
    }
    const parsed = JSON.parse(fs.readFileSync(fp, "utf-8")) as Partial<UserGroupProData>;
    return {
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
      welcomeByGroup: parsed.welcomeByGroup && typeof parsed.welcomeByGroup === "object" ? parsed.welcomeByGroup : {},
      keywordsByGroup: parsed.keywordsByGroup && typeof parsed.keywordsByGroup === "object" ? parsed.keywordsByGroup : {},
      antiSpamByGroup: parsed.antiSpamByGroup && typeof parsed.antiSpamByGroup === "object" ? parsed.antiSpamByGroup : {},
    };
  } catch {
    return { ...DEFAULT_DATA, templates: [], welcomeByGroup: {}, keywordsByGroup: {}, antiSpamByGroup: {} };
  }
}

function writeStore(userId: string, data: UserGroupProData) {
  const dir = path.join(process.cwd(), "whatsapp_sessions_data");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const fp = storePath(userId);
  const tmp = `${fp}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmp, fp);
}

export function listGroupTemplates(userId: string): GroupAdTemplate[] {
  return readStore(userId).templates;
}

export function createGroupTemplate(
  userId: string,
  input: { title: string; text: string; price?: string | null }
): GroupAdTemplate {
  const data = readStore(userId);
  const item: GroupAdTemplate = {
    id: crypto.randomUUID(),
    title: String(input.title || "").trim().slice(0, 80),
    text: String(input.text || "").trim().slice(0, 2000),
    price: input.price ? String(input.price).trim().slice(0, 40) : null,
    createdAt: new Date().toISOString(),
  };
  data.templates = [item, ...data.templates].slice(0, 50);
  writeStore(userId, data);
  return item;
}

export function deleteGroupTemplate(userId: string, templateId: string): boolean {
  const data = readStore(userId);
  const before = data.templates.length;
  data.templates = data.templates.filter((t) => t.id !== templateId);
  if (data.templates.length === before) return false;
  writeStore(userId, data);
  return true;
}

export function getGroupWelcomeConfig(userId: string, groupJid: string): GroupWelcomeConfig {
  const data = readStore(userId);
  return (
    data.welcomeByGroup[groupJid] || {
      enabled: false,
      message: "Bem-vindo(a) ao grupo! Vê os nossos produtos e faz pedidos diretamente no WhatsApp.",
      includeStoreLink: true,
      sendInPrivate: false,
      updatedAt: new Date().toISOString(),
    }
  );
}

export function setGroupWelcomeConfig(
  userId: string,
  groupJid: string,
  input: { enabled?: boolean; message?: string; includeStoreLink?: boolean; sendInPrivate?: boolean }
): GroupWelcomeConfig {
  const data = readStore(userId);
  const current = getGroupWelcomeConfig(userId, groupJid);
  const next: GroupWelcomeConfig = {
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : current.enabled,
    message:
      typeof input.message === "string" && input.message.trim()
        ? input.message.trim().slice(0, 1000)
        : current.message,
    includeStoreLink: input.includeStoreLink !== undefined ? Boolean(input.includeStoreLink) : current.includeStoreLink,
    sendInPrivate: input.sendInPrivate !== undefined ? Boolean(input.sendInPrivate) : Boolean(current.sendInPrivate),
    updatedAt: new Date().toISOString(),
  };
  data.welcomeByGroup[groupJid] = next;
  writeStore(userId, data);
  return next;
}

export function getGroupKeywords(userId: string, groupJid: string): GroupKeywordRule[] {
  return readStore(userId).keywordsByGroup[groupJid] || [];
}

export function setGroupKeywords(
  userId: string,
  groupJid: string,
  rules: Array<{ keyword: string; reply: string; replyInPrivate?: boolean }>
): GroupKeywordRule[] {
  const data = readStore(userId);
  const clean: GroupKeywordRule[] = (Array.isArray(rules) ? rules : [])
    .map((r) => ({
      id: crypto.randomUUID(),
      keyword: String(r?.keyword || "").trim().slice(0, 60),
      reply: String(r?.reply || "").trim().slice(0, 1000),
      replyInPrivate: Boolean(r?.replyInPrivate),
    }))
    .filter((r) => r.keyword && r.reply)
    .slice(0, 30);
  data.keywordsByGroup[groupJid] = clean;
  writeStore(userId, data);
  return clean;
}

export function getGroupAntiSpam(userId: string, groupJid: string): GroupAntiSpamConfig {
  return (
    readStore(userId).antiSpamByGroup[groupJid] || {
      enabled: false,
      blockedWords: [],
      maxMessagesPerMinute: 6,
    }
  );
}

export function setGroupAntiSpam(
  userId: string,
  groupJid: string,
  input: { enabled?: boolean; blockedWords?: string[]; maxMessagesPerMinute?: number }
): GroupAntiSpamConfig {
  const data = readStore(userId);
  const current = getGroupAntiSpam(userId, groupJid);
  const words = Array.isArray(input.blockedWords)
    ? input.blockedWords
        .map((w) => String(w || "").trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 50)
    : current.blockedWords;
  const maxPerMin = Number.isFinite(Number(input.maxMessagesPerMinute))
    ? Math.max(2, Math.min(30, Math.floor(Number(input.maxMessagesPerMinute))))
    : current.maxMessagesPerMinute;
  const next: GroupAntiSpamConfig = {
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : current.enabled,
    blockedWords: words,
    maxMessagesPerMinute: maxPerMin,
  };
  data.antiSpamByGroup[groupJid] = next;
  writeStore(userId, data);
  return next;
}
