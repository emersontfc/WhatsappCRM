import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { prepareStatusVideoSegments } from "../utils/statusVideo.ts";
import { whatsappManager } from "../whatsappManager.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import { disconnectedSchedule, scheduleAttachment, scheduleDeadline, writableScheduleGroup, type ScheduleTable } from "./schedulePolicy.ts";
import { loadWhatsAppQuote } from "./whatsappQuote.ts";
import { prepareCatalogCampaignDispatch } from "./catalogCampaigns.ts";
import { checkProactivePacing, recordPacingLedger } from "./pacingIntegration.ts";
import { canUsePlanFeature } from "../middleware/planGuard.ts";

export function scheduledContactJid(contact: { phone?: string | null; lid?: string | null } | null): string | null {
  const phone = normalizeContactPhone(contact?.phone);
  const rawLid = contact?.lid || (/@lid$/i.test(contact?.phone ?? "") ? contact?.phone : "");
  const lid = /^(\d{5,20})(?::\d+)?(?:@lid)?$/i.exec(rawLid ?? "")?.[1];
  if (lid && (!phone || phone === lid)) return `${lid}@lid`;
  return phone ? `${phone}@s.whatsapp.net` : null;
}

type DispatchStatus = "pending" | "sent" | "failed";
const unavailableClaim = { success: false as const, status: null, error: "O agendamento já saiu da fila ou não existe." };

export async function dispatchScheduled(table: ScheduleTable, id: string, userId: string, dueBefore?: string) {
  const token = randomUUID();
  let claim = supabaseAdmin.from(table).update({ status: "processing", dispatch_token: token, dispatch_started_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", userId).eq("status", "pending");
  if (dueBefore) claim = claim.lte("scheduled_at", dueBefore).or(`retry_at.is.null,retry_at.lte.${dueBefore}`);
  const { data: item, error } = await claim.select("*").abortSignal(AbortSignal.timeout(8_000)).maybeSingle();
  if (error) throw error;
  if (!item) return unavailableClaim;

  async function finish(status: DispatchStatus, message: string | null, fields: Record<string, unknown> = {}) {
    const { data, error: updateError } = await supabaseAdmin.from(table)
      .update({ status, error: message, retry_at: null, dispatch_token: null, ...fields })
      .eq("id", id).eq("user_id", userId).eq("status", "processing").eq("dispatch_token", token)
      .select("id").abortSignal(AbortSignal.timeout(8_000)).maybeSingle();
    if (updateError) throw updateError;
    if (!data) return unavailableClaim;
    return { success: status === "sent", status, error: message };
  }

  const attempts = Number(item.attempts ?? 0) + 1;
  const retry = (message: string) => attempts < 3
    ? finish("pending", message + " Nova tentativa agendada.", {
      attempts, dispatch_started_at: null, retry_at: new Date(Date.now() + attempts * 120_000).toISOString()
    })
    : finish("failed", message + " O limite de tentativas foi atingido.", { attempts });

  // Pause scheduled posts cleanly when the user's plan expired or no longer includes schedule_posts
  try {
    const check = await canUsePlanFeature(userId, "schedule_posts");
    if (!check.allowed) {
      return finish(
        "pending",
        check.expired
          ? "Envio em espera: o teu plano expirou. Renova para retomar este agendamento."
          : "Envio em espera: o teu plano atual não inclui publicações agendadas.",
        {
          dispatch_started_at: null,
          retry_at: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
        }
      );
    }
  } catch (planErr) {
    console.warn("[ScheduledDispatch] Plan check unavailable, continuing:", (planErr as Error)?.message || planErr);
  }

  const statusPost = table === "scheduled_status" || item.target_type === "status";
  const campaignId = item.campaign_id;
  let message = item.caption || item.message || "";
  let mediaType = item.media_type;
  let mimetype = item.media_mimetype;
  let filename = item.media_filename;
  let media: string | Buffer | null | undefined = item.media_url
    ? scheduleAttachment(item.media_url, userId, mediaType, true) : undefined;
  if (campaignId && (statusPost || item.target_type !== "group" || item.reply_to_message_id)) {
    return finish("failed", "O destino desta campanha já não é válido.", { attempts });
  }
  if (!campaignId && ((!message.trim() && !media) || (item.media_url && (!media || !["image", "video", "audio", "document"].includes(mediaType))) ||
    (statusPost && media && !["image", "video"].includes(mediaType)) || (mediaType === "audio" && message.trim()))) {
    return finish("failed", "O conteúdo do agendamento não é válido. Verifica o anexo ou volta a guardar o texto.", { attempts });
  }

  let jid: string | null = statusPost ? "status@broadcast" : null;
  let contactId: string | undefined;
  if (item.target_type === "group" && !statusPost) {
    if (media && mediaType === "audio") return finish("failed", "A nota de voz pode ser agendada para um contacto direto.", { attempts });
    let group;
    try {
      group = await writableScheduleGroup(userId, item.group_jid ?? "");
    } catch (failure) {
      return retry(disconnectedSchedule(failure) ? "WhatsApp desligado." : "Não foi possível consultar o grupo.");
    }
    if (!group) return finish("failed", "A conta ligada deixou de poder publicar no grupo.", { attempts });
    jid = item.group_jid;
  } else if (!statusPost && item.contact_id) {
    let { data: contact, error: contactError } = await supabaseAdmin.from("contacts").select("phone,lid,is_blocked")
      .eq("id", item.contact_id).eq("user_id", userId).abortSignal(AbortSignal.timeout(8_000)).maybeSingle();
    if (contactError && (contactError.code === "42703" || /is_blocked/i.test(String(contactError.message || "")))) {
      const legacy = await supabaseAdmin.from("contacts").select("phone,lid")
        .eq("id", item.contact_id).eq("user_id", userId).abortSignal(AbortSignal.timeout(8_000)).maybeSingle();
      contact = legacy.data as typeof contact;
      contactError = legacy.error;
    }
    if (contactError) return retry("Consulta do contacto indisponível.");
    if ((contact as any)?.is_blocked === true) {
      return finish("failed", "Contacto pediu para parar mensagens promocionais (opt-out).", { attempts });
    }
    jid = scheduledContactJid(contact);
    contactId = item.contact_id;
  } else if (!statusPost && typeof item.phone === "string" && /^\+?[\d\s()-]+$/.test(item.phone)) {
    // Older jobs stored just a phone. Never fall back after a failed owner-scoped contact lookup.
    jid = scheduledContactJid({ phone: item.phone });
  }
  if (!jid) return finish("failed", "Contacto inválido para a conta.", { attempts });

  if (campaignId) {
    try {
      const prepared = await prepareCatalogCampaignDispatch(userId, campaignId, item.id, jid);
      if (!prepared) return finish("failed", "A campanha, o produto ou a imagem deixaram de estar disponíveis. Revê a campanha no Vendedor.", { attempts });
      message = prepared.message;
      media = prepared.image;
      mediaType = "image";
      mimetype = prepared.mimetype;
      filename = prepared.filename;
    } catch {
      return retry("Não foi possível preparar os dados e a imagem da campanha.");
    }
  }

  let quote;
  if (item.reply_to_message_id) {
    if (statusPost || item.target_type !== "contact" || !contactId || media || !message.trim()) {
      return finish("failed", "Uma resposta citada aceita apenas texto para um contacto.", { attempts });
    }
    try {
      quote = await loadWhatsAppQuote(userId, contactId, jid, item.reply_to_message_id);
    } catch {
      return retry("Não foi possível consultar a mensagem citada.");
    }
    if (!quote) return finish("failed", "A mensagem citada já não está disponível nesta conversa.", { attempts });
  }

  let pacingOrgId: string | null = null;
  // Apply strict proactive pacing ONLY to automated bulk campaigns,
  // NOT to explicitly user-scheduled Status, group posts, or 1-on-1 contact messages.
  if (!statusPost && Boolean(campaignId)) {
    const pacing = await checkProactivePacing({ userId, message });
    if (pacing.allowed === false) {
      const holdLabels: Record<string, string> = {
        fora_da_janela: "Retido pelo pacing: fora da janela permitida de envio.",
        domingo_bloqueado: "Retido pelo pacing: envios frios bloqueados ao domingo.",
        teto_diario: "Retido pelo pacing: teto diário atingido.",
        aquecimento: "Retido pelo pacing: limite de aquecimento do número atingido.",
        spinning_duplicado: "Retido pelo anti-repetição: mensagem muito semelhante a envios recentes.",
      };
      const holdReason = holdLabels[pacing.reason] || `Retido pelo pacing (${pacing.reason}).`;
      const retryAt = new Date(Date.now() + pacing.retryAfterMinutes * 60_000).toISOString();
      return finish("pending", holdReason, { dispatch_started_at: null, retry_at: retryAt });
    }
    pacingOrgId = pacing.organizationId;
  }

  let receipt: string;
  try {
    if (statusPost && mediaType === "video" && typeof media === "string") {
      const { segments, cleanup } = await prepareStatusVideoSegments(media);
      try {
        let lastReceipt = "";
        for (let i = 0; i < segments.length; i++) {
          const partCaption = i === 0 ? message : "";
          const partResult = await scheduleDeadline(
            whatsappManager.sendMessage(
              userId,
              jid,
              partCaption,
              segments[i],
              "video",
              undefined,
              "video/mp4",
              filename || `status_part_${i + 1}.mp4`,
              contactId,
            ),
            60_000,
          );
          if (!partResult?.key?.id) throw new Error("O WhatsApp não devolveu um identificador.");
          lastReceipt = partResult.key.id;
          if (i < segments.length - 1) {
            await new Promise((r) => setTimeout(r, 1_500));
          }
        }
        receipt = lastReceipt;
      } finally {
        cleanup();
      }
    } else {
      const sendArgs: Parameters<typeof whatsappManager.sendMessage> = [userId, jid, message,
        media ?? undefined, mediaType ?? undefined, undefined, mimetype, filename, contactId];
      if (quote) sendArgs.push(quote);
      const sendTimeout = media ? 120_000 : 45_000;
      const result = await scheduleDeadline(whatsappManager.sendMessage(...sendArgs), sendTimeout);
      if (!result?.key?.id) throw new Error("O WhatsApp não devolveu um identificador.");
      receipt = result.key.id;
    }
    if (!statusPost) {
      void recordPacingLedger({ userId, organizationId: pacingOrgId, resposta: false, abordagem: true });
    }
  } catch (failure) {
    const errMsg = failure instanceof Error ? failure.message : String(failure || "erro desconhecido");
    console.error("[Scheduler] Dispatch failed:", { table, id, jid, mediaType, error: errMsg });
    if (disconnectedSchedule(failure)) return retry("WhatsApp desligado.");
    if (/ENOENT|no such file|ficheiro.*n[aã]o encontrado/i.test(errMsg)) {
      return finish("failed", "Ficheiro de mídia não encontrado no servidor. Volta a anexar.", { attempts });
    }
    if (/timeout|tempo esgotado|timed out/i.test(errMsg)) {
      return finish("failed", "Tempo esgotado ao enviar a mídia para o WhatsApp. Consulta o grupo/Status antes de reenviar.", { attempts });
    }
    return finish("failed", "Envio por confirmar. Consulta a conversa ou o Status antes de criar outro agendamento.", { attempts });
  }
  // A gateway response alone is insufficient. Record the acknowledgement and
  // create a recurring successor (where configured) in the same DB update.
  const sentResult = await finish("sent", null, { attempts, dispatch_receipt_id: receipt });

  // Clean up one-off uploaded media from VPS disk only if no other pending schedule still references it
  const isRecurring = Number(item.repeat_days || 0) > 0 || Boolean((item as any).repeat_rule);
  if (!isRecurring && !campaignId && typeof item.media_url === "string" && item.media_url.includes("/uploads/")) {
    const uploadRel = item.media_url.slice(item.media_url.indexOf("/uploads/")).split("?")[0];
    const filename = path.basename(uploadRel);
    if (filename && !filename.startsWith("product-") && !filename.startsWith("cover-") && !filename.startsWith("logo-")) {
      const localPath = path.join(process.cwd(), "uploads", filename);
      if (fs.existsSync(localPath)) {
        try {
          const [{ count: msgRefs }, { count: statusRefs }] = await Promise.all([
            supabaseAdmin
              .from("scheduled_messages")
              .select("id", { count: "exact", head: true })
              .eq("status", "pending")
              .ilike("media_url", `%${filename}%`),
            supabaseAdmin
              .from("scheduled_status")
              .select("id", { count: "exact", head: true })
              .eq("status", "pending")
              .ilike("media_url", `%${filename}%`),
          ]);
          if ((msgRefs ?? 0) === 0 && (statusRefs ?? 0) === 0) {
            fs.unlinkSync(localPath);
            console.log(`[Scheduler] Cleaned up sent one-off media from VPS disk: ${filename}`);
          } else {
            console.log(`[Scheduler] Kept media ${filename} (still referenced by ${(msgRefs ?? 0) + (statusRefs ?? 0)} pending schedule(s)).`);
          }
        } catch {}
      }
    }
  }

  return sentResult;
}
