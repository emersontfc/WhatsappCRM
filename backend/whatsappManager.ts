import { groupContentRule, isGroupJid, moderateGroupMessage, welcomeGroupParticipants } from "./services/groupModeration.ts";
import { parseGroupSalesCommand, processGroupSales } from "./services/groupSales.ts";
import { GROUP_PROOF_LIMIT, groupProofOrderNumber, processGroupPaymentProof } from "./services/groupPaymentProofs.ts";
import { directProofCandidate, processDirectPaymentProof, selectDirectPaymentProof } from "./services/directPaymentProofs.ts";
import { alertOperator, handleAdminProofDecision, handleOperatorCommand, isOperatorSelfChat, parseOperatorCommand } from "./services/whatsappOperator.ts";
import { sendPushToUser } from "./services/pushStore.ts";
import { handleAdminMediaCommand } from "./services/adminMediaDownloader.ts";
import makeWASocket, {
  Contact as BaileysContact,
  downloadMediaMessage,
  extractMessageContent,
  type BaileysEventMap,
  type WASocket,
  type WAMessage,
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import pino from "pino";
import { supabaseAdmin } from "./supabaseAdmin.ts";
import { handleIncomingMessage } from "./automationManager.ts";
import { handleAgentMessage } from "./agentManager.ts";
import { handleSalesMessage } from "./services/salesEngine.ts";
import { hasActiveGuidedCatalogState } from "./services/guidedCatalog.ts";
import { processGuidedAppointmentStep, startGuidedBooking } from "./services/guidedAppointments.ts";
import { useSupabaseAuthState, clearSupabaseAuthCache } from "./lib/supabaseAuthState.ts";
import fs from "fs";
import path from "path";
import { prepareWhatsAppVoice } from "./utils/whatsappVoice.ts";
import { WHATSAPP_VOICE_MIME, ownedVoiceFilename } from "../shared/voiceAudio.ts";
import type { IWhatsAppTransport, StoredWhatsAppQuote } from "./lib/whatsappTransport.ts";
import { normalizeContactPhone } from "../shared/contactPhone.ts";
import { saveContactIdentity } from "./services/contactIdentity.ts";
import { detectOptOut, OPT_OUT_REPLY_MZ } from "./services/optOutDetection.ts";
import { transcribeVoiceNote } from "./services/audioTranscription.ts";
import { handleBotTrialRequest } from "./services/trialCampaign.ts";
import { clearDisconnectAlert, notifyWhatsAppDisconnected } from "./services/disconnectAlertEmail.ts";
import { messageDebounce } from "./services/messageDebounce.ts";
import { getCallAutoReplyConfig, shouldSendCallReply } from "./services/callAutoReplyStore.ts";
import { evaluateHandoffGates, recordHandoffGateEvent } from "./services/handoffGates.ts";
import { recordPacingLedger, touchLeadActivity } from "./services/pacingIntegration.ts";
import { claimWhatsAppAction } from "./services/whatsappActionClaims.ts";
import { captureCatalogCampaignInterest, readCatalogCampaignCode } from "./services/catalogCampaignAttribution.ts";
import { whatsappDisconnectAction, whatsappWebVersion } from "./services/whatsappConnectionPolicy.ts";

const logger = pino({ level: "silent" });
const lidFrom = (jid?: string | null) => /^(\d{5,20})(?::\d+)?@lid$/i.exec(jid ?? "")?.[1] ?? null;
const phoneFromJid = (jid?: string | null) => /@(?:s\.whatsapp\.net|c\.us)$/i.test(jid ?? "") ? normalizeContactPhone(jid) : null;

async function loadProofMedia(msg: WAMessage, length: number) {
  if (length > GROUP_PROOF_LIMIT) throw new Error("Payment proof exceeds file limit");
  const stream = await downloadMediaMessage(msg, "stream", { options: { signal: AbortSignal.timeout(12_000) } });
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of stream) {
      const bytes = Buffer.from(chunk);
      size += bytes.length;
      if (size > GROUP_PROOF_LIMIT) throw new Error("Payment proof exceeds file limit");
      chunks.push(bytes);
    }
    return Buffer.concat(chunks, size);
  } finally {
    stream.destroy();
  }
}

export function extractIncomingMessageText(rawMessage: any): string {
  const content = extractMessageContent(rawMessage);
  if (!content) return "";
  if (content.conversation) return content.conversation;
  if (content.extendedTextMessage?.text) return content.extendedTextMessage.text;
  if (content.imageMessage?.caption) return content.imageMessage.caption;
  if (content.videoMessage?.caption) return content.videoMessage.caption;
  if (content.documentMessage?.caption) return content.documentMessage.caption;
  if (content.buttonsResponseMessage?.selectedButtonId) return content.buttonsResponseMessage.selectedButtonId;
  if (content.templateButtonReplyMessage?.selectedId) return content.templateButtonReplyMessage.selectedId;
  if (content.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson) {
    try {
      const params = JSON.parse(content.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson);
      return params.id || params.selectedId || "";
    } catch {
      return "";
    }
  }
  if (content.listResponseMessage?.singleSelectReply?.selectedRowId) {
    return content.listResponseMessage.singleSelectReply.selectedRowId;
  }
  return "";
}

export class WhatsAppManager implements IWhatsAppTransport {
  private sessions: Map<string, { socket: any; status: string; qr?: string; pairingCode?: string; createdAt?: number }> = new Map();
  private ephemeralExpirations = new Map<string, number>();
  private ephemeralLoaded = false;
  private ephemeralSaveTimer: NodeJS.Timeout | null = null;
  private ephemeralPath(): string {
    return path.join(process.cwd(), "whatsapp_sessions_data", "_ephemeral_expirations.json");
  }
  private ensureEphemeralLoaded() {
    if (this.ephemeralLoaded) return;
    this.ephemeralLoaded = true;
    try {
      const p = this.ephemeralPath();
      if (!fs.existsSync(p)) return;
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0) this.ephemeralExpirations.set(k, n);
        }
      }
    } catch { /* non-blocking */ }
  }
  private scheduleSaveEphemeral() {
    if (this.ephemeralSaveTimer) return;
    this.ephemeralSaveTimer = setTimeout(() => {
      this.ephemeralSaveTimer = null;
      try {
        const p = this.ephemeralPath();
        const dir = path.dirname(p);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const obj: Record<string, number> = {};
        for (const [k, v] of this.ephemeralExpirations.entries()) obj[k] = v;
        const tmp = `${p}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(obj), "utf8");
        fs.renameSync(tmp, p);
      } catch { /* non-blocking */ }
    }, 1500);
    this.ephemeralSaveTimer.unref?.();
  }
  private groupMessageHistory = new Map<string, Array<{ id: string; text: string; type: "inbound" | "outbound"; sender?: string; timestamp: string }>>();
  private groupHistoryLoaded = new Set<string>();
  private groupHistorySaveTimers = new Map<string, NodeJS.Timeout>();

  private groupHistoryPath(userId: string): string {
    return path.join(process.cwd(), "whatsapp_sessions_data", `group_messages_${userId.replace(/[^a-zA-Z0-9_-]/g, "")}.json`);
  }

  private ensureGroupHistoryLoaded(userId: string) {
    if (this.groupHistoryLoaded.has(userId)) return;
    this.groupHistoryLoaded.add(userId);
    try {
      const fp = this.groupHistoryPath(userId);
      if (!fs.existsSync(fp)) return;
      const parsed = JSON.parse(fs.readFileSync(fp, "utf-8")) as Record<string, Array<{ id: string; text: string; type: "inbound" | "outbound"; sender?: string; timestamp: string }>>;
      for (const [jid, list] of Object.entries(parsed || {})) {
        if (Array.isArray(list)) {
          this.groupMessageHistory.set(`${userId}:${jid}`, list.slice(-100));
        }
      }
    } catch {
      // ignore corrupted/missing cache
    }
  }

  private scheduleSaveGroupHistory(userId: string) {
    if (this.groupHistorySaveTimers.has(userId)) return;
    const timer = setTimeout(() => {
      this.groupHistorySaveTimers.delete(userId);
      try {
        const prefix = `${userId}:`;
        const out: Record<string, Array<{ id: string; text: string; type: "inbound" | "outbound"; sender?: string; timestamp: string }>> = {};
        for (const [key, list] of this.groupMessageHistory.entries()) {
          if (key.startsWith(prefix)) out[key.slice(prefix.length)] = list.slice(-100);
        }
        const dir = path.join(process.cwd(), "whatsapp_sessions_data");
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(this.groupHistoryPath(userId), JSON.stringify(out), "utf-8");
      } catch {
        // non-fatal
      }
    }, 1500);
    this.groupHistorySaveTimers.set(userId, timer);
  }

  private recordGroupMessage(userId: string, jid: string, entry: { id: string; text: string; type: "inbound" | "outbound"; sender?: string; timestamp: string }) {
    if (!entry.text || !isGroupJid(jid)) return;
    this.ensureGroupHistoryLoaded(userId);
    const key = `${userId}:${jid}`;
    const list = this.groupMessageHistory.get(key) ?? [];
    if (list.some((m) => m.id === entry.id)) return;
    // Also dedup identical outbound/inbound text arriving within 10s (echo vs direct send)
    const entryMs = Date.parse(entry.timestamp) || Date.now();
    if (
      list.some(
        (m) =>
          m.type === entry.type &&
          m.text === entry.text &&
          Math.abs((Date.parse(m.timestamp) || 0) - entryMs) < 10_000
      )
    ) {
      return;
    }
    list.push(entry);
    list.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    if (list.length > 100) list.splice(0, list.length - 100);
    this.groupMessageHistory.set(key, list);
    this.scheduleSaveGroupHistory(userId);
  }

  public getGroupMessages(userId: string, jid: string) {
    this.ensureGroupHistoryLoaded(userId);
    return this.groupMessageHistory.get(`${userId}:${jid}`) ?? [];
  }
  private reconnectAttempts: Map<string, number> = new Map();
  private restartRequiredAttempts: Map<string, number> = new Map();
  private reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private manualReconnect = new Set<string>();
  private startingConnections = new Map<string, Promise<WASocket | undefined>>();
  private maxReconnectAttempts = 5;

  private cancelReconnect(userId: string) {
    const timer = this.reconnectTimers.get(userId);
    if (timer) clearTimeout(timer);
    this.reconnectTimers.delete(userId);
  }

  private queueReconnect(userId: string, onUpdate: ((status: string, data?: string) => void) | undefined, delay: number) {
    this.cancelReconnect(userId);
    this.reconnectTimers.set(userId, setTimeout(() => {
      this.reconnectTimers.delete(userId);
      void this.createSession(userId, onUpdate);
    }, delay));
  }
  public async log(userId: string, type: "info" | "success" | "error" | "warn", message: string, metadata?: any) {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(userId)) return;

      await supabaseAdmin.from("logs").insert({
        user_id: userId,
        type,
        message,
        metadata: metadata || {},
        created_at: new Date().toISOString(),
      }).abortSignal(AbortSignal.timeout(4_000));
    } catch (err) {
      console.error("Error logging to Supabase:", err);
    }
  }

  public getActiveSessionsCount(userId: string): number {
    const session = this.sessions.get(userId);
    return session && session.status === "connected" ? 1 : 0;
  }

  createSession(userId: string, onUpdate?: (status: string, data?: string) => void) {
    const active = this.startingConnections.get(userId);
    if (active) return active;
    if (this.reconnectTimers.has(userId)) return Promise.resolve(undefined);
    const connecting = this.openSession(userId, onUpdate).finally(() => this.startingConnections.delete(userId));
    this.startingConnections.set(userId, connecting);
    return connecting;
  }

  private async openSession(userId: string, onUpdate?: (status: string, data?: string) => void): Promise<WASocket | undefined> {
    try {
      console.log(`[WhatsApp] createSession called for ${userId}`);
      const existingSession = this.sessions.get(userId);
      if (existingSession) {
        // If it's already connected, just return
        if (existingSession.status === "connected") {
          console.log(`[WhatsApp] Session already connected for ${userId}`);
          return existingSession.socket;
        }

        // If it's stuck in connecting/qr for more than 2 minutes, force a new one
        const sessionAge = Date.now() - ((existingSession as any).createdAt || 0);
        if (sessionAge > 120000) {
          console.log(`[WhatsApp] Forcing new session for ${userId} (stuck for ${Math.round(sessionAge/1000)}s)`);
          this.sessions.delete(userId);
          try { existingSession.socket.end(undefined); } catch (e) {}
        } else {
          console.log(`[WhatsApp] Session already exists for ${userId} with status: ${existingSession.status}`);
          return existingSession.socket;
        }
      }

      this.cancelReconnect(userId);
      if (this.manualReconnect.delete(userId)) {
        this.reconnectAttempts.delete(userId);
        this.restartRequiredAttempts.delete(userId);
      }
      const attempts = this.reconnectAttempts.get(userId) || 0;

      console.log(`[WhatsApp] Creating new session for ${userId} (Attempt ${attempts + 1})`);
      await this.log(userId, "info", `Iniciando conexão WhatsApp (Tentativa ${attempts + 1})...`);
      
      const { state, saveCreds } = await useSupabaseAuthState(userId);
      console.log(`[WhatsApp] Auth state loaded for ${userId}`);
      
      const version = await whatsappWebVersion();

      const socket = makeWASocket({
        ...(version && { version }),
        printQRInTerminal: false,
        browser: ["Ubuntu", "Chrome", "120.0.6099.129"],
        auth: state,
        logger,
        generateHighQualityLinkPreview: false,
        syncFullHistory: false,
        markOnlineOnConnect: true,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 15000,
        retryRequestDelayMs: 5000,
        shouldSyncHistoryMessage: () => false,
      });

      this.sessions.set(userId, {
        socket,
        status: "connecting",
        createdAt: Date.now(),
        contactsMap: new Map(),
        chatsMap: new Map(),
      } as any);

      const watchdog = setTimeout(async () => {
        const session = this.sessions.get(userId);
        if (session?.socket === socket && session.status === "connecting") {
          this.sessions.delete(userId);
          messageDebounce.clearByPrefix(`${userId}:`);
          try { socket.end(undefined); } catch (e) {}
          await this.log(userId, "warn", "O WhatsApp demorou a estabelecer a conexão. Tenta novamente.");
          onUpdate?.("disconnected");
        }
      }, 65000);

      socket.ev.on("creds.update", async () => {
        if (this.sessions.get(userId)?.socket !== socket) return;
        console.log(`[WhatsApp] Creds updated for ${userId}`);
        await saveCreds();
      });

      socket.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;
        const session = this.sessions.get(userId);
        if (session?.socket !== socket) return;

        console.log(`[WhatsApp] Connection update for ${userId}: ${connection || "no-connection-change"}, status=${session.status}, hasQR: ${!!qr}`);

        if (qr) {
          clearTimeout(watchdog);
          session.qr = qr;
          if (session.status !== "pairing_code") {
            session.status = "qr";
          }
          onUpdate?.("qr", qr);
          await this.log(userId, "info", "Novo QR Code gerado.");
        }

        if (connection === "open") {
          clearTimeout(watchdog);
          session.status = "connected";
          session.qr = undefined;
          session.pairingCode = undefined;
          this.reconnectAttempts.delete(userId);
          this.restartRequiredAttempts.delete(userId);
          clearDisconnectAlert(userId);
          console.log(`[WhatsApp] Session ${userId} is now OPEN`);
          await this.log(userId, "success", "WhatsApp conectado com sucesso!");
          onUpdate?.("connected");

        }

        if (connection === "close") {
          clearTimeout(watchdog);
          if (this.sessions.get(userId)?.socket !== socket) return;
          const boomErr = lastDisconnect?.error as Boom | undefined;
          const statusCode = boomErr?.output?.statusCode;
          const reason = boomErr?.message || "Unknown reason";
          this.sessions.delete(userId);
          messageDebounce.clearByPrefix(`${userId}:`);
          try { socket.end(undefined); } catch (e) {}

          const action = whatsappDisconnectAction(statusCode, reason);
          if (action === "restart") {
            const restartAttempts = (this.restartRequiredAttempts.get(userId) || 0) + 1;
            this.restartRequiredAttempts.set(userId, restartAttempts);
            if (restartAttempts <= this.maxReconnectAttempts) {
              this.queueReconnect(userId, onUpdate, Math.min(3_000 * 2 ** (restartAttempts - 1), 30_000));
              return;
            }
          } else if (action === "retry") {
            const previousFailures = this.reconnectAttempts.get(userId) ?? 0;
            if (previousFailures < this.maxReconnectAttempts) {
              this.reconnectAttempts.set(userId, previousFailures + 1);
              this.queueReconnect(userId, onUpdate, Math.min(5_000 * 2 ** previousFailures, 30_000));
              return;
            }
          }

          this.manualReconnect.add(userId);
          if (action === "logged_out") {
            await supabaseAdmin.from("whatsapp_sessions").delete().eq("user_id", userId);
            clearSupabaseAuthCache(userId);
            await this.log(userId, "warn", "Sessão encerrada ou expirada. Volta a ligar o WhatsApp.");
          } else {
            const message = action === "replaced" ? "O WhatsApp informou que a sessão foi substituída. Verifica os dispositivos ligados."
              : "As tentativas automáticas de ligação terminaram. Verifica a ligação ao WhatsApp.";
            await this.log(userId, "warn", message, { code: statusCode ?? null });
          }
          void notifyWhatsAppDisconnected(
            userId,
            action === "logged_out" ? "logged_out" : action === "replaced" ? "replaced" : "disconnected"
          ).catch((err) => console.warn("[DisconnectAlert] Failed to send:", err?.message || err));
          onUpdate?.("disconnected");
        }
      });

      // Sync Logic - Selective Ingestion (Gravados na Agenda + Conversas Ativas Disponíveis)
      socket.ev.on("messaging-history.set", async ({ contacts, chats, messages }) => {
        console.log(`[WhatsApp] messaging-history.set for ${userId}: contacts=${contacts?.length}, chats=${chats?.length}, messages=${messages?.length} (apenas conversas ativas)`);
        const session = this.sessions.get(userId);

        const activeChatPhones = new Set<string>();
        if (chats) {
          this.ensureEphemeralLoaded();
          let ephChanged = false;
          for (const chat of chats) {
            if (chat.id && typeof (chat as any).ephemeralExpiration === "number") {
              const exp = Number((chat as any).ephemeralExpiration);
              const expKey = `${userId}:${chat.id}`;
              if (exp > 0) this.ephemeralExpirations.set(expKey, exp);
              else this.ephemeralExpirations.delete(expKey);
              ephChanged = true;
            }
            if (chat.id && !chat.id.includes("@g.us") && !chat.id.includes("@broadcast") && !chat.id.startsWith("120363")) {
              const cp = chat.id.split("@")[0].replace(/\D/g, "");
              if (cp) activeChatPhones.add(cp);
              if (session) (session as any).chatsMap?.set(chat.id, chat);
              // Cria/sincroniza apenas contactos com conversa ativa naquele WhatsApp
              await this.getOrCreateContact(userId, chat.id, chat.name || undefined);
            }
          }
          if (ephChanged) this.scheduleSaveEphemeral();
        }

        if (contacts) {
          for (const contact of contacts) {
            if (contact.id && !contact.id.includes("@g.us") && !contact.id.includes("@broadcast") && !contact.id.startsWith("120363")) {
              if (session) (session as any).contactsMap?.set(contact.id, contact);
              const cp = contact.id.split("@")[0].replace(/\D/g, "");
              const hasActiveChat = Boolean(cp && activeChatPhones.has(cp));
              // Só sincroniza na base de dados se tiver conversa ativa (nunca agenda inteira)
              if (hasActiveChat) {
                await this.syncContact(userId, contact, this.isSavedContact(contact));
              }
            }
          }
        }

        if (messages) {
          for (const msg of messages) {
            await this.syncMessage(userId, msg);
          }
        }
      });

      socket.ev.on("contacts.upsert", async (contacts) => {
        const session = this.sessions.get(userId);
        if (!session) return;
        for (const contact of contacts) {
          if (contact.id && !contact.id.includes("@g.us") && !contact.id.includes("@broadcast") && !contact.id.startsWith("120363")) {
            (session as any).contactsMap?.set(contact.id, contact);
          }
        }
      });

      socket.ev.on("contacts.update", async (updates) => {
        const session = this.sessions.get(userId);
        if (!session) return;
        for (const update of updates) {
          if (update.id && !update.id.includes("@g.us") && !update.id.includes("@broadcast") && !update.id.startsWith("120363")) {
            const existing = (session as any).contactsMap?.get(update.id) || {};
            (session as any).contactsMap?.set(update.id, { ...existing, ...update });
          }
        }
      });

      socket.ev.on("chats.upsert", (chats) => {
        this.ensureEphemeralLoaded();
        let changed = false;
        for (const chat of chats ?? []) {
          if (chat.id && typeof (chat as any).ephemeralExpiration === "number") {
            const exp = Number((chat as any).ephemeralExpiration);
            const expKey = `${userId}:${chat.id}`;
            if (exp > 0) this.ephemeralExpirations.set(expKey, exp);
            else this.ephemeralExpirations.delete(expKey);
            changed = true;
          }
        }
        if (changed) this.scheduleSaveEphemeral();
      });

      socket.ev.on("chats.update", (updates) => {
        this.ensureEphemeralLoaded();
        let changed = false;
        for (const update of updates ?? []) {
          if (update.id && typeof (update as any).ephemeralExpiration === "number") {
            const exp = Number((update as any).ephemeralExpiration);
            const expKey = `${userId}:${update.id}`;
            if (exp > 0) this.ephemeralExpirations.set(expKey, exp);
            else this.ephemeralExpirations.delete(expKey);
            changed = true;
          }
        }
        if (changed) this.scheduleSaveEphemeral();
      });

      socket.ev.on("group-participants.update", ({ id, action, participants }) => {
        if (action !== "add") return;
        void welcomeGroupParticipants(socket, userId, id, participants.map((member) => member.id))
          .catch(() => console.warn("[WhatsApp] Group welcome could not be processed"));
      });

      socket.ev.on("call", (calls) => {
        if (this.sessions.get(userId)?.socket !== socket) return;
        void (async () => {
          const cfg = getCallAutoReplyConfig(userId);
          if (!cfg.enabled && !cfg.rejectCall) return;
          for (const call of calls) {
            if (call.status !== "offer" || call.isGroup || !call.from) continue;
            if (cfg.rejectCall) {
              try {
                await socket.rejectCall(call.id, call.from);
                console.log(`[WhatsApp] Auto-rejected ${call.isVideo ? "video" : "voice"} call from ${call.from}`);
              } catch (rejectErr) {
                console.warn("[WhatsApp] Could not reject call:", (rejectErr as Error)?.message || rejectErr);
              }
            }
            if (cfg.enabled && cfg.message.trim() && shouldSendCallReply(userId, call.from)) {
              try {
                await socket.sendMessage(call.from, { text: cfg.message.trim() });
                console.log(`[WhatsApp] Sent human auto-reply for missed/rejected call to ${call.from}`);
              } catch (sendErr) {
                console.warn("[WhatsApp] Could not send call auto-reply:", (sendErr as Error)?.message || sendErr);
              }
            }
          }
        })();
      });

      socket.ev.on("messages.upsert", (update) => {
        if (this.sessions.get(userId)?.socket === socket) void this.handleMessageUpsert(userId, socket, update);
      });

      return socket;
    } catch (err: any) {
      console.error(`[WhatsApp] Failed to create session for ${userId}:`, err);
      await this.log(userId, "error", `Erro ao iniciar sessão: ${err.message}`);
      onUpdate?.("disconnected");
    }
  }

  async handleMessageUpsert(userId: string, socket: WASocket, { messages, type }: BaileysEventMap["messages.upsert"],
    loadPaymentProofMedia = loadProofMedia) {
    console.log(`[WhatsApp] messages.upsert triggered for ${userId}, type: ${type}, count: ${messages.length}`);
    if (type !== "notify" && type !== "append") return;
    for (const msg of messages) {
      try {
        const msgKeyId = msg.key?.id;
        let text = extractIncomingMessageText(msg.message);

        const jid = msg.key.remoteJid;
        if (!jid) continue;
        const isMe = msg.key.fromMe;
        if (isGroupJid(jid)) {
          const content = extractMessageContent(msg.message);
          const media = content?.imageMessage ?? content?.documentMessage;
          const proofText = content?.conversation || content?.extendedTextMessage?.text ||
            content?.imageMessage?.caption || content?.documentMessage?.caption || "";
          const grpText = (proofText || text || "").trim();
          if (grpText) {
            const rawTs = typeof msg.messageTimestamp === "number" ? msg.messageTimestamp : Number((msg.messageTimestamp as any)?.low || (msg.messageTimestamp as any)?.seconds || 0);
            const tsIso = rawTs > 0 ? new Date(rawTs * 1000).toISOString() : new Date().toISOString();
            this.recordGroupMessage(userId, jid, {
              id: msgKeyId || `grp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              text: grpText,
              type: isMe ? "outbound" : "inbound",
              sender: isMe ? "Tu" : (msg.pushName || undefined),
              timestamp: tsIso,
            });
          }
          if (type === "notify" && await moderateGroupMessage(socket, userId, jid, msg.key,
            proofText || text, groupContentRule(content))) continue;
          if (!isMe && groupProofOrderNumber(proofText, Boolean(media))) {
            if (type === "notify") {
              void processGroupPaymentProof({ userId, jid, key: msg.key, text: proofText, linked: socket.user,
                loadGroup: () => socket.groupMetadata(jid), attachment: media ? {
                  filename: content?.documentMessage?.fileName ?? undefined,
                  load: () => loadPaymentProofMedia(msg, Number(media.fileLength ?? 0))
                } : undefined }).catch(() => console.warn("[GroupProofs] Could not process a group proof"));
            }
          } else {
            const shopText = content?.conversation || content?.extendedTextMessage?.text || "";
            const shopCommand = type === "notify" && isMe === false && parseGroupSalesCommand(shopText);
            const saved = await this.syncMessage(userId, msg, undefined, undefined, undefined, undefined, undefined, undefined,
              { liveIngress: Boolean(shopCommand) });
            if (shopCommand && saved?.agentx_live_ingress === true) {
              await processGroupSales({ userId, jid, key: msg.key, text: shopText, timestamp: saved.timestamp,
                linked: socket.user, loadGroup: () => socket.groupMetadata(jid),
                send: (reply) => socket.sendMessage(jid, { text: reply }) });
            }
          }
          continue;
        }

        // Ignora status de outras pessoas para não poluir o log nem ativar a automação/IA
        if (jid === "status@broadcast" && !isMe) {
          continue;
        }

        const altJid = msg.key?.remoteJidAlt || (msg as any).remoteJidAlt || msg.key?.participantAlt || (msg as any).participantAlt;
        const candidate = isMe === false && /@(?:s\.whatsapp\.net|c\.us|lid)$/i.test(jid)
          ? directProofCandidate(extractMessageContent(msg.message)) : null;
        const ageAtIngress = Date.now() - Number(msg.messageTimestamp) * 1000;
        const liveProof = candidate && type === "notify" && msgKeyId && msgKeyId.length <= 150 &&
          Number.isFinite(ageAtIngress) && ageAtIngress >= -30_000 && ageAtIngress < 5 * 60_000;
        let selection: Awaited<ReturnType<typeof selectDirectPaymentProof>> | undefined;
        const saved = await this.syncMessage(userId, msg, altJid, undefined, undefined, undefined, undefined, undefined,
          { liveIngress: candidate ? Boolean(liveProof) : true,
            privateProof: liveProof ? async (contactId) => {
              try {
                selection = await selectDirectPaymentProof(userId, contactId, candidate);
              } catch {
                console.warn("[DirectProofs] Could not resolve the proof destination");
                selection = { status: "invalid" };
              }
              return selection.status !== "ordinary";
            } : undefined });
        if (type !== "notify" || saved?.agentx_live_ingress !== true || !msgKeyId) continue;

        // Guarda o tempo de mensagens temporárias (ephemeralExpiration) da conversa
        // (grupos, chats diretos e mensagens próprias) para evitar o aviso "versão antiga" no WhatsApp.
        if (msg.message) {
          const inner = extractMessageContent(msg.message) ?? msg.message;
          const ctxInfo =
            inner?.extendedTextMessage?.contextInfo ||
            inner?.imageMessage?.contextInfo ||
            inner?.videoMessage?.contextInfo ||
            inner?.audioMessage?.contextInfo ||
            inner?.documentMessage?.contextInfo;
          const rawExp =
            ctxInfo?.expiration ??
            (msg.message as any)?.ephemeralMessage?.message?.extendedTextMessage?.contextInfo?.expiration ??
            (msg.message as any)?.protocolMessage?.ephemeralExpiration;
          this.ensureEphemeralLoaded();
          const exp = Number(rawExp ?? 0);
          const expKey = `${userId}:${jid}`;
          const contactExpKey = saved?.contact_id ? `${userId}:contact:${saved.contact_id}` : null;
          if (Number.isFinite(exp) && exp > 0) {
            this.ephemeralExpirations.set(expKey, exp);
            if (contactExpKey) this.ephemeralExpirations.set(contactExpKey, exp);
            this.scheduleSaveEphemeral();
          } else if (rawExp === 0) {
            this.ephemeralExpirations.delete(expKey);
            if (contactExpKey) this.ephemeralExpirations.delete(contactExpKey);
            this.scheduleSaveEphemeral();
          }
        }

        if (!isMe && !isGroupJid(jid) && msg.message) {
          const inner = extractMessageContent(msg.message) ?? msg.message;
          const ctxInfo =
            inner?.extendedTextMessage?.contextInfo ||
            inner?.imageMessage?.contextInfo ||
            inner?.videoMessage?.contextInfo ||
            inner?.audioMessage?.contextInfo ||
            inner?.documentMessage?.contextInfo;

          // Regista respostas a WhatsApp Status (contextInfo.remoteJid === "status@broadcast")
          if (ctxInfo?.remoteJid === "status@broadcast") {
            const statusMsgId = typeof ctxInfo.stanzaId === "string" ? ctxInfo.stanzaId : null;
            const qm = ctxInfo.quotedMessage as any;
            const statusCaption =
              qm?.conversation ||
              qm?.extendedTextMessage?.text ||
              qm?.imageMessage?.caption ||
              qm?.videoMessage?.caption ||
              null;
            const replyText =
              inner?.conversation ||
              inner?.extendedTextMessage?.text ||
              inner?.imageMessage?.caption ||
              inner?.videoMessage?.caption ||
              "";
            void supabaseAdmin
              .from("status_replies")
              .insert({
                user_id: userId,
                status_message_id: statusMsgId,
                status_caption: statusCaption ? String(statusCaption).slice(0, 500) : null,
                contact_id: saved?.contact_id ?? null,
                contact_phone: jid.split("@")[0] || null,
                reply_text: replyText ? String(replyText).slice(0, 500) : null,
              })
              .then(({ error: srErr }) => {
                if (srErr && !["42P01", "PGRST205"].includes(String(srErr.code || ""))) {
                  console.warn("[StatusInsights] Could not record status reply:", srErr.message);
                }
              });
          }
        }

        if (candidate && !selection) continue;
        if (candidate && selection && selection.status !== "ordinary") {
          if (saved.contact_id && await claimWhatsAppAction(userId, msgKeyId)) {
            let reply: string | null;
            try {
              reply = candidate.length > GROUP_PROOF_LIMIT && selection.status === "matched"
                ? "Envia uma foto ou um PDF de até 5 MB com o número AGX do pedido."
                : await processDirectPaymentProof({ userId, contactId: saved.contact_id, sourceMessageId: msgKeyId, candidate },
                  selection, { filename: candidate.filename, load: () => loadPaymentProofMedia(msg, candidate.length) });
            } catch {
              console.warn("[DirectProofs] Private attachment intake could not complete");
              reply = "Não consegui confirmar o registo do comprovativo. Reenvia o mesmo ficheiro com o número AGX ou fala com a equipa. Não faças outro pagamento.";
            }
            if (reply) await this.sendMessage(userId, jid, reply, undefined, undefined, undefined, undefined, undefined, saved.contact_id);
          }
          continue;
        }

        const age = Date.now() - Date.parse(saved.timestamp);
        if (text && age >= -30_000 && age < 2 * 60_000 && await handleAdminMediaCommand({ userId, socket, jid, msg, text })) {
          continue;
        }
        if (text && parseOperatorCommand(text)) {
          if (age >= -30_000 && age < 2 * 60_000 && typeof isMe === "boolean") {
            await handleOperatorCommand(this, userId, jid, isMe, text, msgKeyId, {
              remoteJidAlt: msg.key.remoteJidAlt,
              resolveLid: async (lid) => socket.signalRepository?.lidMapping?.getPNForLID(lid)
            });
          }
          continue;
        }
        if (text && (text.trim() === "1" || text.trim() === "2") && age >= -30_000 && age < 2 * 60_000 && typeof isMe === "boolean") {
          const contentForQuote = extractMessageContent(msg.message);
          const quotedMessageId = contentForQuote?.extendedTextMessage?.contextInfo?.stanzaId ?? null;
          const handledDecision = await handleAdminProofDecision(this, userId, jid, isMe, text, msgKeyId, {
            remoteJidAlt: msg.key.remoteJidAlt,
            resolveLid: async (lid) => socket.signalRepository?.lidMapping?.getPNForLID(lid),
            quotedMessageId,
          });
          if (handledDecision) continue;
        }

        // If it's a message sent to self ("chat with yourself" / notes), allow automations and agent to process
        const isSelfMessage = isOperatorSelfChat(jid, Boolean(isMe), this.getMe(userId));
        const isBroadcast = jid.includes("@broadcast") || jid.includes("@newsletter") || jid.startsWith("120363");

        if (isBroadcast || (isMe && !isSelfMessage)) continue;

        // Track last activity on matching leads (non-fatal)
        if (!isMe && saved.contact_id && !isGroupJid(jid)) {
          void touchLeadActivity(userId, saved.contact_id);
        }

        // Comando TESTE7 no WhatsApp do admin entrega código de 7 dias grátis (quando ativo em /admin/plans)
        if (
          !isMe &&
          !isGroupJid(jid) &&
          typeof text === "string" &&
          text.trim().toLowerCase() === "teste7"
        ) {
          const { data: ownerRow } = await supabaseAdmin
            .from("users")
            .select("role")
            .eq("id", userId)
            .maybeSingle();
          if (ownerRow?.role === "admin" || ownerRow?.role === "superadmin") {
            const senderPhone = phoneFromJid(altJid) || phoneFromJid(jid) || jid.split("@")[0] || "";
            const trialReply = await handleBotTrialRequest(userId, senderPhone);
            await this.sendMessage(userId, jid, trialReply, undefined, undefined, undefined, undefined, undefined, saved.contact_id);
            continue;
          }
        }

        // Reação rápida para feedback visual ao receber áudio ou ficheiro
        if (
          !isMe &&
          !isGroupJid(jid) &&
          msg.key?.id &&
          (saved.media_type === "audio" ||
            saved.media_type === "image" ||
            saved.media_type === "video" ||
            saved.media_type === "document")
        ) {
          const reactionEmoji = saved.media_type === "audio" ? "🎧" : "👀";
          void socket
            .sendMessage(jid, { react: { text: reactionEmoji, key: msg.key } })
            .catch(() => {});
        }

        // Voice-note transcription: converte áudios recebidos em texto para a IA e automações
        if (
          !isMe &&
          !isGroupJid(jid) &&
          saved.media_type === "audio" &&
          (!text || text === "🎵 Áudio")
        ) {
          if (!saved.media_url) {
            console.warn(`[AudioTranscribe] Áudio recebido sem media_url para ${userId} (download pode ter falhado).`);
          } else {
            const transcript = await transcribeVoiceNote(userId, saved.media_url, saved.media_mimetype);
            if (transcript) {
              text = transcript;
              console.log(`[AudioTranscribe] Áudio transcrito (${userId}): "${transcript.slice(0, 80)}${transcript.length > 80 ? "..." : ""}"`);
              void supabaseAdmin
                .from("messages")
                .update({ text: `🎤 ${transcript}` })
                .eq("id", saved.id)
                .eq("user_id", userId);
              if (saved.contact_id) {
                void supabaseAdmin
                  .from("contacts")
                  .update({ last_message_text: `🎤 ${transcript}`.slice(0, 100) })
                  .eq("id", saved.contact_id)
                  .eq("user_id", userId);
              }
            }
          }
        }

        // Opt-out detection (runs right after admin commands and BEFORE automations, appointments, sales, and AI)
        if (!isMe && !isSelfMessage && !isGroupJid(jid) && saved.contact_id && text) {
          const optOutLevel = detectOptOut(text);
          if (optOutLevel === "hard") {
            messageDebounce.clear(`${userId}:${jid}`);
            const blockedAt = new Date().toISOString();
            const { error: blockErr } = await supabaseAdmin
              .from("contacts")
              .update({
                is_blocked: true,
                blocked_reason: "opted_out_of_messages",
                blocked_at: blockedAt,
                ai_paused: true,
              })
              .eq("id", saved.contact_id)
              .eq("user_id", userId);
            if (blockErr && (blockErr.code === "42703" || /is_blocked|blocked_reason|blocked_at/i.test(String(blockErr.message || "")))) {
              await supabaseAdmin
                .from("contacts")
                .update({ ai_paused: true })
                .eq("id", saved.contact_id)
                .eq("user_id", userId);
            }
            await this.sendMessage(userId, jid, OPT_OUT_REPLY_MZ, undefined, undefined, undefined, undefined, undefined, saved.contact_id);
            await this.log(userId, "info", `Opt-out (hard) detetado para ${jid}`, {
              source: "opt_out",
              contact_id: saved.contact_id,
              message_id: msgKeyId,
            });
            continue;
          }
          if (optOutLevel === "soft") {
            messageDebounce.clear(`${userId}:${jid}`);
            await supabaseAdmin
              .from("contacts")
              .update({ ai_paused: true })
              .eq("id", saved.contact_id)
              .eq("user_id", userId);
            await this.log(userId, "info", `Opt-out (soft) detetado para ${jid} — IA pausada para revisão humana`, {
              source: "opt_out",
              contact_id: saved.contact_id,
              message_id: msgKeyId,
            });
            continue;
          }

          // Handoff Gates G1 (pedido humano), G2 (sentimento negativo grave) e G4 (legal/INAE/reclamação formal)
          const handoff = evaluateHandoffGates({ userText: text });
          if (handoff.triggered && handoff.gate && handoff.reason) {
            messageDebounce.clear(`${userId}:${jid}`);
            await recordHandoffGateEvent({
              userId,
              contactId: saved.contact_id,
              gate: handoff.gate,
              reason: handoff.reason,
              messageExcerpt: text,
              confidence: handoff.confidence ?? null,
            });
            await this.sendMessage(
              userId,
              jid,
              "Entendido! Já encaminhei a tua conversa para a nossa equipa humana. Alguém vai responder-te assim que possível.",
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              saved.contact_id
            );
            await this.log(userId, "info", `Handoff ${handoff.gate} acionado para ${jid}: ${handoff.reason}`, {
              source: "handoff_gate",
              gate: handoff.gate,
              contact_id: saved.contact_id,
              message_id: msgKeyId,
            });
            continue;
          }
        }

        const alert = !isMe && saved.contact_id && age < 5 * 60_000;
        const unwrappedContent = extractMessageContent(msg.message);
        const hasMediaWithoutText = !isMe && !text && Boolean(
          unwrappedContent?.audioMessage || unwrappedContent?.imageMessage || unwrappedContent?.videoMessage || unwrappedContent?.documentMessage
        );
        const runAssistant = Boolean(text) && (!isMe || !text.startsWith("AgentX:"));
        if (!alert && !runAssistant && !hasMediaWithoutText) continue;

        // The independent, idempotent CRM write may be recovered by a replay even
        // when delivery of an automated response is already reserved.
        const campaignCode = runAssistant && !isMe && saved.contact_id && /@(?:s\.whatsapp\.net|c\.us|lid)$/.test(jid)
          ? readCatalogCampaignCode(text) : null;
        if (campaignCode) {
          await captureCatalogCampaignInterest(userId, saved.contact_id, text, msgKeyId).catch((error) => {
            console.warn("[CatalogCampaigns] Could not capture incoming interest", error?.code);
          });
          text = text.replace(new RegExp(`\\b${campaignCode}\\b`, "gi"), "").trim() || "Tenho interesse na campanha.";
        }

        if (!await claimWhatsAppAction(userId, msgKeyId)) continue;

        if (alert) {
          void alertOperator(this, userId, saved.contact_id)
            .catch((error) => console.warn("[WhatsApp] Could not send contact alert:", error?.code || "delivery_failed"));
          if (!isGroupJid(jid)) {
            void supabaseAdmin
              .from("contacts")
              .select("name, ai_paused")
              .eq("user_id", userId)
              .eq("id", saved.contact_id)
              .maybeSingle()
              .then(({ data: c }) => {
                if (!c?.ai_paused) return;
                const who = (c.name || msg.pushName || "Cliente").slice(0, 60);
                const snippet = (text || "Enviou um ficheiro/áudio").slice(0, 110);
                return sendPushToUser(userId, {
                  title: `💬 ${who} respondeu (Modo Humano)`,
                  body: snippet,
                  url: `/messages?contact=${encodeURIComponent(saved.contact_id!)}`,
                });
              }, () => undefined);
          }
        }
        if (runAssistant) {
          const isButton = Boolean(msg.message?.buttonsResponseMessage || msg.message?.templateButtonReplyMessage || msg.message?.interactiveResponseMessage);
          const content = extractMessageContent(msg.message);
          const replyTo = content?.extendedTextMessage?.contextInfo?.stanzaId ??
            content?.imageMessage?.contextInfo?.stanzaId ?? content?.videoMessage?.contextInfo?.stanzaId;
          const customerName = msg.pushName?.trim() || undefined;
          const customerPhone = phoneFromJid(jid) || undefined;
          const contactId = isMe ? null : (saved?.contact_id ?? null);

          const dispatchAssistant = async (effectiveText: string, burstCount = 1) => {
            if (burstCount > 1) {
              console.log(`[MessageDebounce] Flushed ${burstCount} messages for ${userId}:${jid}`);
            }
            const activeCatalog = !isMe && Boolean(saved?.contact_id) && !isGroupJid(jid)
              ? await hasActiveGuidedCatalogState(userId, saved.contact_id)
              : false;
            const handledByAutomation = activeCatalog
              ? false
              : await handleIncomingMessage(this, userId, jid, effectiveText, isButton, contactId, msgKeyId);
            if (handledByAutomation) return;

            let handledByAppointments = false;
            if (!isMe && saved?.contact_id && !isGroupJid(jid)) {
              const appointmentReply = await processGuidedAppointmentStep({
                userId,
                contactId: saved.contact_id,
                customerName,
                customerPhone,
                text: effectiveText,
              });
              if (appointmentReply) {
                await this.sendMessage(userId, jid, appointmentReply);
                handledByAppointments = true;
              } else {
                const normalizedText = effectiveText.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
                if (normalizedText === "3" || /\b(?:marcacao|marcar|agendar|agendamento|consulta)\b/.test(normalizedText)) {
                  const guidedStart = await startGuidedBooking({ userId, contactId: saved.contact_id });
                  if (guidedStart) {
                    await this.sendMessage(userId, jid, guidedStart);
                  } else {
                    console.warn("[GuidedAppointments] startGuidedBooking returned null for", { userId, contactId: saved.contact_id });
                    await this.sendMessage(
                      userId,
                      jid,
                      "Para marcar uma consulta ou serviço, ainda não há serviços activos configurados neste momento. Diz-me qual serviço, data e hora preferes que a nossa equipa ajuda-te a confirmar."
                    );
                  }
                  handledByAppointments = true;
                }
              }
            }
            const handledBySales = handledByAppointments
              ? false
              : (!isMe
                ? await handleSalesMessage(this, userId, jid, effectiveText, msgKeyId, saved?.contact_id, replyTo ?? undefined)
                : false);
            if (handledByAppointments) {
              await this.log(userId, "info", `Fluxo de marcações respondeu para ${jid}`, {
                source: "guided_appointments",
                message_id: msgKeyId,
                contact_id: saved?.contact_id ?? null,
                burst_count: burstCount,
              });
            } else if (handledBySales) {
              await this.log(userId, "info", `Fluxo de vendas respondeu para ${jid}`, {
                source: "sales_engine",
                message_id: msgKeyId,
                contact_id: saved?.contact_id ?? null,
                burst_count: burstCount,
              });
            } else {
              await handleAgentMessage(this, userId, jid, effectiveText, isSelfMessage, msgKeyId, saved.contact_id, replyTo ?? undefined);
            }
          };

          // Burst coalescing (debounce) apenas para mensagens normais de texto de clientes privados.
          // Não aplica em: fromMe, grupos, botões, comandos admin (/musica, /video) ou opt-out hard.
          const shouldDebounce = !isMe && !isGroupJid(jid) && !isButton;
          if (shouldDebounce) {
            const debounceKey = `${userId}:${jid}`;
            messageDebounce.enqueue(debounceKey, text, async (combinedText, messagesCount) => {
              await dispatchAssistant(combinedText, messagesCount);
            });
          } else {
            await dispatchAssistant(text, 1);
          }
        } else if (hasMediaWithoutText && saved.contact_id) {
          const { data: contactState } = await supabaseAdmin
            .from("contacts")
            .select("ai_paused")
            .eq("user_id", userId)
            .eq("id", saved.contact_id)
            .maybeSingle();
          if (!contactState?.ai_paused) {
            const fallbackMsg =
              saved.media_type === "audio"
                ? "Recebi o teu áudio, mas não consegui percebê-lo bem agora. Podes escrever o que precisas ou enviar outro áudio mais perto do microfone? Se quiseres ver os produtos, escreve *catálogo*."
                : "Recebi o teu ficheiro! Para te ajudar mais rápido, escreve numa frase curta o que procuras ou envia *catálogo*.";
            await this.sendMessage(userId, jid, fallbackMsg);
          }
        }
      } catch (err) {
        console.error("Error processing message:", err);
      }
    }
  }

  public async syncMessage(
    userId: string, 
    msg: any, 
    altJid?: string,
    explicitMediaUrl?: string, 
    explicitMediaType?: string, 
    explicitMimetype?: string, 
    explicitFilename?: string,
    verifiedContactId?: string,
    options: { liveIngress?: boolean; replyToMessageId?: string; privateProof?: (contactId: string | null) => Promise<boolean> } = {}
  ): Promise<any> {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(userId)) return null;

      if (!msg.message) return null;
      const content = extractMessageContent(msg.message) ?? msg.message;
      
      const jid = msg.key.remoteJid;
      if (!jid) return null;

      if (jid === "status@broadcast") return null;
      const groupMessage = isGroupJid(jid);
      if (groupMessage && !msg.key.fromMe) {
        const caption = content?.conversation || content?.extendedTextMessage?.text ||
          content?.imageMessage?.caption || content?.documentMessage?.caption || "";
        if (groupProofOrderNumber(caption, Boolean(content?.imageMessage || content?.documentMessage))) return null;
      }

      let text = content.conversation ||
                   content.extendedTextMessage?.text ||
                   content.imageMessage?.caption ||
                   content.videoMessage?.caption ||
                   content.documentMessage?.caption ||
                   "";

      if (!text) {
        if (content.imageMessage) text = "📷 Foto";
        else if (content.videoMessage) text = "🎥 Vídeo";
        else if (content.audioMessage) text = "🎵 Áudio";
        else if (content.documentMessage) text = "📄 Documento";
        else if (content.stickerMessage) text = "🎨 Sticker";
        else if (content.buttonsResponseMessage?.selectedButtonId) text = content.buttonsResponseMessage.selectedButtonId;
        else if (content.templateButtonReplyMessage?.selectedId) text = content.templateButtonReplyMessage.selectedId;
        else if (content.listResponseMessage?.singleSelectReply?.selectedRowId) text = content.listResponseMessage.singleSelectReply.selectedRowId;
        else if (content.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson) {
          try {
            const p = JSON.parse(content.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson);
            text = p.id || p.selectedId || "";
          } catch (e) {}
        }
      }

      if (!text && !explicitMediaUrl) return null;
      if (msg.key.fromMe) {
        text = text.replace(/(\/book\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})#manage=[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/gi, "$1");
      }

      const isGroupOrBroadcast = jid.includes("@g.us") || 
                                 jid.includes("@broadcast") || 
                                 jid.includes("@newsletter") || 
                                 jid.startsWith("120363");

      const pushName = msg.pushName || "";
      const effectiveAltJid = altJid || msg.key?.remoteJidAlt || (msg as any).remoteJidAlt || msg.key?.participantAlt || (msg as any).participantAlt;

      let contactId = isGroupOrBroadcast ? null : verifiedContactId ?? null;
      if (!isGroupOrBroadcast && !contactId) {
        const cId = await this.getOrCreateContact(userId, jid, pushName, effectiveAltJid);
        if (cId && cId !== "unknown") {
          contactId = cId;
        }
      }
      
      const msgId = msg.key?.id;
      const findExisting = async () => {
        const { data: existingMsg } = await supabaseAdmin
          .from("messages")
          .select("*")
          .eq("user_id", userId)
          .eq("msg_id", msgId)
          .maybeSingle();

        // A WhatsApp echo can arrive before the direct sender saves the quoted reply.
        if (!existingMsg || !options.replyToMessageId || !msg.key.fromMe || !contactId ||
            existingMsg.contact_id !== contactId || existingMsg.reply_to_message_id) return existingMsg;
        const { data: updated, error } = await supabaseAdmin.from("messages")
          .update({ reply_to_message_id: options.replyToMessageId })
          .eq("id", existingMsg.id).eq("user_id", userId).eq("contact_id", contactId)
          .is("reply_to_message_id", null).select().maybeSingle();
        if (error) console.warn("[WhatsApp] Could not record quoted reply", error.code);
        return updated ?? existingMsg;
      };
      if (msgId) {
        const existingMsg = await findExisting();
        if (existingMsg) return existingMsg;
      }

      let mediaUrl = explicitMediaUrl || "";
      let mediaType = explicitMediaType || "";
      let mediaMimetype = explicitMimetype || "";
      let mediaFilename = explicitFilename || "";

      if (!mediaType) {
        if (content.imageMessage) {
          mediaType = "image";
          mediaMimetype = content.imageMessage.mimetype || "image/jpeg";
          mediaFilename = "image.jpg";
        } else if (content.videoMessage) {
          mediaType = "video";
          mediaMimetype = content.videoMessage.mimetype || "video/mp4";
          mediaFilename = "video.mp4";
        } else if (content.audioMessage) {
          mediaType = "audio";
          mediaMimetype = content.audioMessage.mimetype || "audio/ogg";
          mediaFilename = "audio.ogg";
        } else if (content.documentMessage) {
          mediaType = "document";
          mediaMimetype = content.documentMessage.mimetype || "application/pdf";
          mediaFilename = content.documentMessage.fileName || "document";
        } else if (content.stickerMessage) {
          mediaType = "sticker";
          mediaMimetype = content.stickerMessage.mimetype || "image/webp";
          mediaFilename = "sticker.webp";
        }
      }

      // Download incoming media from WhatsApp if not already provided
      const privateProof = !isGroupOrBroadcast && msg.key.fromMe === false && directProofCandidate(content) &&
        (options.privateProof ? await options.privateProof(contactId) : true);
      if (!groupMessage && !msg.key.fromMe && !mediaUrl && !privateProof &&
          (content.audioMessage || content.imageMessage || content.videoMessage || content.documentMessage || content.stickerMessage)) {
        try {
          const session = this.sessions.get(userId);
          if (session?.socket) {
            const buffer = await downloadMediaMessage(
              msg,
              'buffer',
              {},
              {
                logger: pino({ level: 'silent' }),
                reuploadRequest: (m: any) => session.socket.updateMediaMessage(m)
              }
            );
            if (buffer && buffer.length > 0) {
              const ext = mediaType === "audio" ? "ogg" : mediaType === "image" ? "jpg" : mediaType === "video" ? "mp4" : mediaType === "sticker" ? "webp" : "pdf";
              const filename = `received-${Date.now()}-${Math.round(Math.random() * 1e4)}.${ext}`;
              const uploadsDir = path.join(process.cwd(), "uploads");
              if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
              const uploadsPath = path.join(uploadsDir, filename);
              fs.writeFileSync(uploadsPath, buffer);
              mediaUrl = `/uploads/${filename}`;
              console.log(`[WhatsApp] Downloaded incoming media (${mediaType}) to: ${mediaUrl}`);
            }
          }
        } catch (dlErr: any) {
          console.error("[WhatsApp] Error downloading incoming media:", dlErr.message);
        }
      }

      let tsSeconds = 0;
      if (typeof msg.messageTimestamp === "number") {
        tsSeconds = msg.messageTimestamp;
      } else if (msg.messageTimestamp && typeof msg.messageTimestamp === "object") {
        tsSeconds = (msg.messageTimestamp as any).low || (msg.messageTimestamp as any).seconds || 0;
      } else if (msg.messageTimestamp) {
        tsSeconds = parseInt(String(msg.messageTimestamp), 10) || 0;
      }
      if (!tsSeconds || isNaN(tsSeconds)) {
        tsSeconds = Math.floor(Date.now() / 1000);
      }
      const msgDate = new Date(tsSeconds * 1000);
      const validTimestamp = isNaN(msgDate.getTime()) ? new Date().toISOString() : msgDate.toISOString();

      let savedMsg = null;
      try {
        const finalMsgId = msgId || `gen-${Date.now()}-${Math.random().toString(36).substring(7)}`;
        const { data: inserted, error: insertError } = await supabaseAdmin
          .from("messages")
          .upsert(
            {
              user_id: userId,
              contact_id: contactId,
              text: text,
              type: msg.key.fromMe ? "outbound" : "inbound",
              timestamp: validTimestamp,
              msg_id: finalMsgId,
              media_url: mediaUrl || null,
              media_type: mediaType || null,
              media_mimetype: mediaMimetype || null,
              media_filename: mediaFilename || null,
              ...(options.liveIngress && { agentx_live_ingress: true }),
              ...(options.replyToMessageId && { reply_to_message_id: options.replyToMessageId }),
              is_read: msg.key.fromMe ? true : false,
            },
            { onConflict: "user_id,msg_id", ignoreDuplicates: true }
          )
          .select()
          .maybeSingle();

        if (insertError) {
          if (insertError.code === "23505" && msgId) {
            const existing = await findExisting();
            if (existing) return existing;
          }
          console.error(`[WhatsApp] Error persisting message for user ${userId}, msg_id ${msgId}:`, insertError.message);
        } else if (inserted) {
          savedMsg = inserted;
        } else if (msgId) {
          // Row already existed (ignoreDuplicates: true)
          savedMsg = await findExisting();
        }
      } catch (err: any) {
        console.error(`[WhatsApp] Database insert exception for msg ${msgId}:`, err.message);
      }

      if (!savedMsg) return null;

      // Record group message in live in-memory history so /messages -> Grupos shows real chat messages
      if (groupMessage) {
        this.recordGroupMessage(userId, jid, {
          id: savedMsg.id || msgId || `grp-${Date.now()}`,
          text,
          type: msg.key.fromMe ? "outbound" : "inbound",
          sender: msg.key.fromMe ? "Tu" : (pushName || undefined),
          timestamp: validTimestamp,
        });
      }

      // Update contact metadata after persisting the message.
      if (contactId) {
        try {
          await supabaseAdmin
            .from("contacts")
            .update({
              last_message_at: validTimestamp,
              last_message_text: text.substring(0, 100)
            })
            .eq("id", contactId).eq("user_id", userId);
        } catch (updateErr: any) {
          console.warn("[WhatsApp] Could not update contact last_message:", updateErr.message);
        }

        // Increment unread_count safely for incoming messages
        if (!msg.key.fromMe) {
          try {
            const { data: currentContact } = await supabaseAdmin
              .from("contacts")
              .select("unread_count")
              .eq("id", contactId).eq("user_id", userId)
              .maybeSingle();
            
            await supabaseAdmin
              .from("contacts")
              .update({ unread_count: (currentContact?.unread_count || 0) + 1 })
              .eq("id", contactId).eq("user_id", userId);
          } catch (unreadErr: any) {
            console.warn("[WhatsApp] Could not increment unread_count:", unreadErr.message);
          }
        }
      }

      return savedMsg;
    } catch (err: any) {
      console.error("[WhatsApp] Sync message fatal error:", err.message);
      return null;
    }
  }

  public isSavedContact(contact: BaileysContact): boolean {
    const rawName = (contact.name || "").trim();
    if (!rawName) return false;
    const cleanPhone = (contact.id || "").split("@")[0].replace(/\D/g, "");
    const nameDigits = rawName.replace(/\D/g, "");
    if (nameDigits.length > 5 && nameDigits === cleanPhone) return false;
    if (/^[\d\s+()\-#]+$/.test(rawName)) return false;
    if (rawName === "</>" || rawName === "Sem Nome") return false;
    return true;
  }

  private async syncContact(userId: string, contact: BaileysContact, isSaved = false): Promise<string | null | undefined> {
    const lid = lidFrom(contact.lid) ?? lidFrom(contact.id);
    const savedName = this.isSavedContact(contact) ? contact.name?.trim() : undefined;
    try {
      let phone = phoneFromJid(contact.id) ?? normalizeContactPhone(contact.phoneNumber);
      if (!phone && lid) {
        const mapping = this.sessions.get(userId)?.socket?.signalRepository?.lidMapping;
        phone = phoneFromJid(await mapping?.getPNForLID(`${lid}@lid`));
      }
      if (!phone) return null;
      const saved = await saveContactIdentity(userId, {
        phone, lid,
        name: savedName || contact.notify || contact.verifiedName,
        tags: ["WhatsApp"], existingOnly: !savedName && !isSaved
      });
      return saved?.id;
    } catch (error) {
      console.error("[WhatsApp] Contact import failed:", (error as { code?: string })?.code ?? "unavailable");
    }
  }

  public async getOrCreateContact(userId: string, jid: string, pushName?: string, altJid?: string): Promise<string> {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)) return "unknown";
    const incomingPhone = phoneFromJid(jid);
    const incomingLid = lidFrom(jid);
    if (!incomingPhone && !incomingLid) return "unknown";

    const me = this.getMe(userId);
    const ownPhone = phoneFromJid(me?.id);
    const ownLid = lidFrom(me?.lid) ?? lidFrom(me?.id);
    if ((incomingPhone && incomingPhone === ownPhone) || (incomingLid && incomingLid === ownLid)) return "unknown";

    let phone = incomingPhone ?? phoneFromJid(altJid);
    let lid = incomingLid ?? lidFrom(altJid);
    const mapping = this.sessions.get(userId)?.socket?.signalRepository?.lidMapping;
    if (mapping) {
      try {
        if (incomingLid && !phone) phone = phoneFromJid(await mapping.getPNForLID(jid));
        if (incomingPhone && !lid) lid = lidFrom(await mapping.getLIDForPN(jid));
      } catch {
        // A real phone can be linked later when WhatsApp provides the mapping.
      }
    }
    if ((phone && phone === ownPhone) || (lid && lid === ownLid)) return "unknown";

    try {
      const name = pushName?.trim() || null;
      const saved = await saveContactIdentity(userId, { phone, lid, name, tags: ["WhatsApp"] });
      return saved?.id ?? "unknown";
    } catch (error) {
      console.error("[WhatsApp] Failed to resolve the contact:", (error as { code?: string })?.code ?? "unavailable");
      return "unknown";
    }
  }

  getSession(userId: string) {
    return this.sessions.get(userId);
  }

  getTotalConnectedSessionsCount(): number {
    let count = 0;
    for (const session of this.sessions.values()) {
      if (session.status === "connected") count += 1;
    }
    return count;
  }

  normalizePairingPhone(rawPhone: string): string {
    let digits = String(rawPhone || "").replace(/\D/g, "");
    if (/^8[2-7]\d{7}$/.test(digits)) {
      digits = `258${digits}`;
    }
    if (!digits || digits.length < 10 || digits.length > 15) {
      const err: any = new Error("Número inválido. Usa 9 dígitos de Moçambique (ex: 84 123 4567) ou formato internacional sem + (10 a 15 dígitos, ex: 258841234567).");
      err.statusCode = 400;
      throw err;
    }
    return digits;
  }

  async requestPairingCode(userId: string, rawPhone: string): Promise<string> {
    const cleanPhone = this.normalizePairingPhone(rawPhone);

    console.log(`[WhatsApp Pairing Code] Requesting pairing code for user: ${userId}, phone: ${cleanPhone}`);
    await this.log(userId, "info", `A pedir código de ligação para +${cleanPhone}...`);

    let session = this.sessions.get(userId);

    if (session?.status === "connected") {
      const err: any = new Error("O WhatsApp já está ligado. Desliga a sessão actual antes de gerar um novo código.");
      err.statusCode = 409;
      throw err;
    }

    if (session?.socket?.authState?.creds?.registered) {
      console.log(`[WhatsApp Pairing Code] Unconnected session has registered creds for ${userId}. Resetting for new pairing code...`);
      await this.deleteSession(userId);
      session = undefined;
    }

    if (!session || !session.socket || session.status === "disconnected") {
      this.cancelReconnect(userId);
      await this.createSession(userId);
      session = this.sessions.get(userId);
    }

    if (!session || !session.socket) {
      const err: any = new Error("Não foi possível iniciar a sessão do WhatsApp para gerar o código.");
      err.statusCode = 503;
      throw err;
    }

    if (session.socket.authState?.creds?.registered) {
      const err: any = new Error("Esta sessão já tem credenciais registadas. Desliga e tenta novamente.");
      err.statusCode = 409;
      throw err;
    }

    let waitAttempts = 0;
    while (waitAttempts < 30) {
      session = this.sessions.get(userId);
      if (!session || !session.socket) break;
      if (session.status === "connected") {
        const err: any = new Error("O WhatsApp já está ligado.");
        err.statusCode = 409;
        throw err;
      }
      if (session.socket.ws?.readyState === 1 || session.qr) {
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 300));
      waitAttempts++;
    }

    if (!session || !session.socket || (session.socket.ws?.readyState !== 1 && !session.qr)) {
      const err: any = new Error("O servidor do WhatsApp demorou a responder. Tenta novamente dentro de instantes.");
      err.statusCode = 503;
      throw err;
    }

    try {
      const rawCode = await session.socket.requestPairingCode(cleanPhone);
      const normalizedCode = String(rawCode || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      const formattedCode = normalizedCode.length === 8
        ? `${normalizedCode.slice(0, 4)}-${normalizedCode.slice(4)}`
        : normalizedCode;
      session.pairingCode = formattedCode;
      session.status = "pairing_code";
      await this.log(userId, "success", `Código de ligação gerado: ${formattedCode}`);
      return formattedCode;
    } catch (err: any) {
      console.error(`[WhatsApp Pairing Code] Error generating code:`, err);
      await this.log(userId, "error", `Erro ao gerar código de ligação: ${err.message}`);
      const error: any = new Error(err.message || "Erro ao gerar código de ligação no WhatsApp.");
      error.statusCode = err.statusCode || 500;
      throw error;
    }
  }

  getMe(userId: string) {
    const session = this.sessions.get(userId);
    return session?.socket?.user;
  }

  async ensureConnection(userId: string) {
    let session = this.sessions.get(userId);
    if (!session || session.status !== "connected") {
      if (this.manualReconnect.has(userId) || this.reconnectTimers.has(userId)) return session;
      await this.createSession(userId);
      let attempts = 0;
      while (attempts < 20) {
        session = this.sessions.get(userId);
        if (session?.status === "connected") break;
        await new Promise(resolve => setTimeout(resolve, 500));
        attempts++;
      }
    }
    return this.sessions.get(userId);
  }

  async sendMessage(userId: string, jid: string, text: string, media?: string | Buffer, mediaType?: string, duration?: number, mimetype?: string, fileName?: string, verifiedContactId?: string, quote?: StoredWhatsAppQuote) {
    const session = await this.ensureConnection(userId);
    if (!session || session.status !== "connected") {
      throw new Error("WhatsApp session not connected.");
    }

    const isStatus = jid === "status@broadcast";
    const mediaUrl = typeof media === "string" ? media : undefined;
    let result;
    const options: any = {};
    if (quote) options.quoted = quote.message;
    if (!isStatus) {
      this.ensureEphemeralLoaded();
      const exp =
        this.ephemeralExpirations.get(`${userId}:${jid}`) ??
        (verifiedContactId ? this.ephemeralExpirations.get(`${userId}:contact:${verifiedContactId}`) : undefined);
      if (exp && exp > 0) options.ephemeralExpiration = exp;
    }

    if (isStatus) {
      options.backgroundColor = options.backgroundColor || "#075E54";
      options.font = options.font || 2;
      
      // Keep the audience scoped to this account and use canonical WhatsApp addresses.
      const { data: contacts } = await supabaseAdmin
        .from("contacts")
        .select("phone,lid")
        .eq("user_id", userId)
        .not("phone", "is", null);

      const audience = new Set<string>();
      for (const contact of contacts ?? []) {
        const phone = normalizeContactPhone(contact.phone);
        const lid = lidFrom(contact.lid) ?? contact.lid;
        if (phone && phone !== lid) audience.add(`${phone}@s.whatsapp.net`);
      }
      const me = session.socket.user;
      const ownPhone = phoneFromJid(me?.id) ?? phoneFromJid(me?.phoneNumber);
      const ownLid = lidFrom(me?.id) ?? lidFrom(me?.lid);
      if (ownPhone) audience.add(`${ownPhone}@s.whatsapp.net`);
      else if (ownLid) audience.add(`${ownLid}@lid`);

      if (!audience.size) {
        const { data: u } = await supabaseAdmin.from("users").select("phone").eq("id", userId).maybeSingle();
        const phone = normalizeContactPhone(u?.phone);
        if (phone) audience.add(`${phone}@s.whatsapp.net`);
      }
      options.statusJidList = [...audience];
    }

    const statusContext = isStatus
      ? { contextInfo: { featureEligibilities: { canBeReshared: true } } }
      : {};

    if (media && mediaType) {
      if (mediaType === "document") {
        result = await session.socket.sendMessage(jid, {
          document: typeof media === "string" ? { url: media } : media,
          mimetype: mimetype || "application/pdf", fileName: fileName || "documento", caption: text,
          ...statusContext,
        }, options);
      } else if (mediaType === 'image') {
        result = await session.socket.sendMessage(jid, { 
          image: typeof media === "string" ? { url: media } : media,
          mimetype,
          caption: text,
          ...statusContext,
        }, options);
      } else if (!mediaUrl) {
        throw new Error("Conteúdo de multimédia inválido.");
      } else if (mediaType === 'video') {
        result = await session.socket.sendMessage(jid, { 
          video: { url: mediaUrl }, 
          caption: text,
          ...statusContext,
        }, options);
      } else if (mediaType === 'audio') {
        const voice = await prepareWhatsAppVoice(userId, mediaUrl, duration);
        result = await session.socket.sendMessage(jid, { ...voice, ...statusContext }, options);
      }
    } else {
      if (!text || !text.trim()) {
        console.warn(`[WhatsApp] Refused to send empty text message to ${jid} (user ${userId})`);
        return { key: null, savedMessage: null };
      }
      result = await session.socket.sendMessage(jid, { text, ...statusContext }, options);
    }

    // Sync the sent message back to DB if it's not a status
    let savedMsg: any = null;
    if (result?.key?.id && !isStatus) {
      void recordPacingLedger({ userId, resposta: true, abordagem: false });
      if (verifiedContactId) void touchLeadActivity(userId, verifiedContactId);
      savedMsg = await this.syncMessage(
        userId, 
        {
          key: {
            remoteJid: jid,
            fromMe: true,
            id: result.key.id
          },
          message: {
            conversation: text,
            audioMessage: mediaType === 'audio' ? { mimetype: WHATSAPP_VOICE_MIME } : undefined,
            imageMessage: mediaType === 'image' ? { caption: text } : undefined,
            videoMessage: mediaType === 'video' ? { caption: text } : undefined,
            documentMessage: mediaType === 'document' ? { fileName: fileName } : undefined,
          },
          messageTimestamp: Math.floor(Date.now() / 1000),
          pushName: session.socket.user?.name || "Me"
        },
        undefined,
        mediaUrl,
        mediaType,
        mediaType === "audio" && ownedVoiceFilename(mediaUrl ?? "") ? WHATSAPP_VOICE_MIME : mimetype,
        fileName,
        verifiedContactId,
        { replyToMessageId: quote?.messageId }
      );
    }

    return { ...result, savedMessage: savedMsg };
  }

  async sendPresenceUpdate(userId: string, jid: string, presence: "composing" | "recording" | "paused") {
    const session = this.sessions.get(userId);
    if (!session || session.status !== "connected") return;
    try {
      await session.socket.sendPresenceUpdate(presence, jid);
    } catch (e) {
      console.error(`Failed to send presence update to ${jid}:`, e);
    }
  }

  private async groupSocket(userId: string): Promise<WASocket> {
    const session = await this.ensureConnection(userId);
    if (!session || session.status !== "connected") throw new Error("WhatsApp não conectado");
    return session.socket;
  }

  async getGroups(userId: string) {
    return (await this.groupSocket(userId)).groupFetchAllParticipating();
  }

  async getGroupMetadata(userId: string, jid: string) {
    return (await this.groupSocket(userId)).groupMetadata(jid);
  }

  async updateGroupParticipants(userId: string, jid: string, participants: string[], action: "add" | "remove" | "promote" | "demote") {
    return (await this.groupSocket(userId)).groupParticipantsUpdate(jid, participants, action);
  }

  async updateGroupSubject(userId: string, jid: string, subject: string) {
    return (await this.groupSocket(userId)).groupUpdateSubject(jid, subject);
  }

  async updateGroupDescription(userId: string, jid: string, description: string) {
    return (await this.groupSocket(userId)).groupUpdateDescription(jid, description);
  }

  async updateGroupAccess(userId: string, jid: string, field: "announce" | "restrict" | "joinApprovalMode", enabled: boolean) {
    const socket = await this.groupSocket(userId);
    if (field === "joinApprovalMode") return socket.groupJoinApprovalMode(jid, enabled ? "on" : "off");
    if (field === "announce") return socket.groupSettingUpdate(jid, enabled ? "announcement" : "not_announcement");
    return socket.groupSettingUpdate(jid, enabled ? "locked" : "unlocked");
  }

  async getGroupInvite(userId: string, jid: string, reset = false) {
    const socket = await this.groupSocket(userId);
    return reset ? socket.groupRevokeInvite(jid) : socket.groupInviteCode(jid);
  }

  async getGroupJoinRequests(userId: string, jid: string) {
    return (await this.groupSocket(userId)).groupRequestParticipantsList(jid);
  }

  async reviewGroupJoinRequest(userId: string, jid: string, participant: string, action: "approve" | "reject") {
    return (await this.groupSocket(userId)).groupRequestParticipantsUpdate(jid, [participant], action);
  }

  async leaveGroup(userId: string, jid: string) {
    return (await this.groupSocket(userId)).groupLeave(jid);
  }

  async sendGroupPoll(userId: string, jid: string, name: string, values: string[], selectableCount: number) {
    const socket = await this.groupSocket(userId);
    const result = await socket.sendMessage(jid, {
      poll: {
        name,
        values,
        selectableCount,
      },
    });
    this.recordGroupMessage(userId, jid, {
      id: result?.key?.id || `poll-${Date.now()}`,
      text: `📊 Enquete: ${name} (${values.join(" | ")})`,
      type: "outbound",
      sender: "Tu",
      timestamp: new Date().toISOString(),
    });
    return result;
  }

  async sendGroupMentionAll(userId: string, jid: string, text: string, mentions: string[]) {
    const socket = await this.groupSocket(userId);
    const result = await socket.sendMessage(jid, {
      text,
      mentions,
    });
    this.recordGroupMessage(userId, jid, {
      id: result?.key?.id || `tagall-${Date.now()}`,
      text,
      type: "outbound",
      sender: "Tu",
      timestamp: new Date().toISOString(),
    });
    return result;
  }

  async pauseSession(userId: string) {
    await this.startingConnections.get(userId);
    this.cancelReconnect(userId);
    this.manualReconnect.add(userId);
    messageDebounce.clearByPrefix(`${userId}:`);
    const session = this.sessions.get(userId);
    if (session) {
      this.sessions.delete(userId);
      try {
        session.socket.end(undefined);
      } catch (e) {}
    }
    return { success: true };
  }

  async reconnectAllSessions() {
    console.log("[WhatsApp] Reconnecting all sessions from database and local disk...");
    const userIds = new Set<string>();

    // 1. Scan local sessions directory
    try {
      const sessionsDir = path.join(process.cwd(), "whatsapp_sessions_data");
      if (fs.existsSync(sessionsDir)) {
        const files = fs.readdirSync(sessionsDir);
        for (const f of files) {
          if (f.endsWith(".json")) {
            const uid = f.replace(".json", "");
            // Only treat valid user UUID files as WhatsApp sessions (skip group_messages_*, group_pro_*, etc.)
            if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)) {
              userIds.add(uid);
            }
          }
        }
      }
    } catch (e) {
      console.warn("[WhatsApp] Error scanning local sessions directory:", e);
    }

    // 2. Scan Supabase if table exists
    try {
      const { data: sessions } = await supabaseAdmin
        .from("whatsapp_sessions")
        .select("user_id");

      if (sessions) {
        for (const s of sessions) {
          if (s.user_id) userIds.add(s.user_id);
        }
      }
    } catch (e) {}

    for (const uid of userIds) {
      console.log(`[WhatsApp] Auto-reconnecting session for user ${uid}`);
      this.createSession(uid).catch(err => {
        console.error(`Failed to reconnect session for ${uid}:`, err);
      });
      await new Promise(resolve => setTimeout(resolve, 2000)); // 2s delay between sessions
    }
  }

  async sendMenu(userId: string, jid: string, menu: any) {
    const session = await this.ensureConnection(userId);
    if (!session || session.status !== "connected") throw new Error("WhatsApp não conectado");

    const { name, description, message, options, items } = menu;
    const menuText = message || description || "Escolha uma opção:";
    const menuOptions = options || items || [];
    
    let text = `*${name}*\n\n${menuText}\n\n`;

    if (Array.isArray(menuOptions)) {
      menuOptions.forEach((item: any, index: number) => {
        text += `${item.key || (index + 1)}. ${item.label}\n`;
      });
    }

    text += `\nDigite o número da opção desejada.`;
    return await session.socket.sendMessage(jid, { text });
  }

  async syncCurrentSessionContacts(userId: string) {
    const session = this.sessions.get(userId);
    if (!session || session.status !== "connected") {
      throw new Error("WhatsApp não está conectado. Conecte primeiro no painel.");
    }

    const synced = new Set<string>();
    let withoutPhone = 0;
    let failed = 0;
    const cached: Map<string, BaileysContact> | undefined = (session as { contactsMap?: Map<string, BaileysContact> }).contactsMap;
    for (const contact of cached?.values() ?? []) {
      if (!this.isSavedContact(contact)) continue;
      const id = await this.syncContact(userId, contact, true);
      if (id) synced.add(id);
      else if (id === null) withoutPhone++;
      else failed++;
    }

    const { data: contacts, error } = await supabaseAdmin
      .from("contacts")
      .select("id, last_message_at")
      .eq("user_id", userId);
    if (error) throw new Error("Não foi possível consultar os contactos sincronizados.");

    return {
      success: true,
      total: contacts.length,
      savedCount: synced.size,
      activeChatsCount: contacts.filter(c => Boolean(c.last_message_at)).length,
      cleanedCount: 0,
      withoutPhone,
      failed,
    };
  }

  async deleteSession(userId: string) {
    await this.startingConnections.get(userId);
    this.cancelReconnect(userId);
    this.manualReconnect.delete(userId);
    this.reconnectAttempts.delete(userId);
    this.restartRequiredAttempts.delete(userId);
    messageDebounce.clearByPrefix(`${userId}:`);
    const session = this.sessions.get(userId);
    if (session) {
      this.sessions.delete(userId);
      try {
        session.socket.end(undefined);
      } catch (e) {}
    }
    await supabaseAdmin.from("whatsapp_sessions").delete().eq("user_id", userId);
    clearSupabaseAuthCache(userId);
  }

  private profilePicCache = new Map<string, { url: string | null; expiresAt: number }>();

  async getProfilePictureUrl(userId: string, rawTarget: string): Promise<string | null> {
    const target = String(rawTarget || "").trim();
    if (!target) return null;
    const session = this.sessions.get(userId);
    if (!session || session.status !== "connected") return null;

    let jid = target;
    if (!target.includes("@")) {
      const digits = target.replace(/\D/g, "");
      if (!digits || digits.length < 8) return null;
      const normalized = /^8[2-7]\d{7}$/.test(digits) ? `258${digits}` : digits;
      jid = `${normalized}@s.whatsapp.net`;
    }

    const cacheKey = `${userId}:${jid}`;
    const cached = this.profilePicCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }

    try {
      const url = await session.socket.profilePictureUrl(jid, "preview");
      const cleanUrl = typeof url === "string" && url.startsWith("http") ? url : null;
      this.profilePicCache.set(cacheKey, {
        url: cleanUrl,
        expiresAt: Date.now() + (cleanUrl ? 6 * 60 * 60 * 1000 : 30 * 60 * 1000),
      });
      if (this.profilePicCache.size > 2000) {
        const firstKey = this.profilePicCache.keys().next().value;
        if (firstKey) this.profilePicCache.delete(firstKey);
      }
      return cleanUrl;
    } catch {
      // Hidden by privacy settings or no avatar set
      this.profilePicCache.set(cacheKey, {
        url: null,
        expiresAt: Date.now() + 30 * 60 * 1000,
      });
      return null;
    }
  }

  getSessionStatus(userId: string) {
    const session = this.sessions.get(userId);
    if (session) return session.status;
    return this.startingConnections.has(userId) || this.reconnectTimers.has(userId) ? "connecting" : "disconnected";
  }

  closeAllSessions() {
    console.log(`[WhatsApp] Gracefully closing all active sessions (${this.sessions.size} sessions)...`);
    messageDebounce.clearAll();
    for (const userId of this.reconnectTimers.keys()) this.cancelReconnect(userId);
    const active = [...this.sessions];
    this.sessions.clear();
    for (const [userId, session] of active) {
      try {
        if (session.socket) {
          session.socket.end(undefined);
        }
      } catch (e) {
        console.warn(`[WhatsApp] Error closing session for user ${userId}:`, e);
      }
    }
  }
}

export const whatsappManager = new WhatsAppManager();
