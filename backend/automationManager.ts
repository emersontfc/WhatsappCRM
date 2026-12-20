import { supabaseAdmin } from "./supabaseAdmin.ts";
import { normalizeContactPhone } from "../shared/contactPhone.ts";
import { commerceService } from "./services/commerceService.ts";
import { readCatalogReply } from "./services/agentFallback.ts";
import { clearGuidedCatalogState, loadGuidedCatalogState, saveGuidedCatalogList } from "./services/guidedCatalog.ts";
import { hasActiveGuidedAppointment, startGuidedBooking } from "./services/guidedAppointments.ts";
import { loadActiveSmartMenu } from "./services/nicheFlows.ts";
import { AI_NEXT_MENU_TTL_MS, isAiQuickMenuId } from "./services/aiQuickOptions.ts";
import { readAgentPaymentReply } from "./services/agentPaymentReply.ts";
import { requestHumanHandoff } from "./services/humanHandoff.ts";
import { getBookingLinkTool } from "./tools/automations/getBookingLink.ts";

// In-memory state fallback for smart menus
const menuStateCache = new Map<string, { menuId: string; options: any[]; timestamp: number }>();

const foldText = (value: string) =>
  value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();

export function matchesKeyword(text: string, keyword: string): boolean {
  const cleanKeyword = foldText(keyword);
  if (!cleanKeyword) return false;
  const cleanText = foldText(text);
  const escaped = cleanKeyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, "u");
  return pattern.test(cleanText);
}

async function loadMenuState(userId: string, jid: string) {
  const stateKey = `${userId}:${jid}`;
  try {
    const { data, error } = await supabaseAdmin
      .from("smart_menu_states")
      .select("menu_id, options, updated_at")
      .eq("user_id", userId)
      .eq("jid", jid)
      .maybeSingle();
    if (!error && data) {
      const ts = new Date(data.updated_at).getTime();
      const ttl = isAiQuickMenuId(data.menu_id) ? AI_NEXT_MENU_TTL_MS : 3600000;
      if (Date.now() - ts < ttl && Array.isArray(data.options)) {
        return { menuId: data.menu_id, options: data.options, timestamp: ts };
      }
    }
  } catch {
    // Fallback to in-memory cache
  }
  const cached = menuStateCache.get(stateKey);
  if (!cached) return null;
  const cachedTtl = isAiQuickMenuId(cached.menuId) ? AI_NEXT_MENU_TTL_MS : 3600000;
  return Date.now() - cached.timestamp < cachedTtl ? cached : null;
}

export async function saveMenuState(userId: string, jid: string, menuId: string, options: any[]) {
  const stateKey = `${userId}:${jid}`;
  menuStateCache.set(stateKey, { menuId, options, timestamp: Date.now() });
  try {
    await supabaseAdmin.from("smart_menu_states").upsert(
      { user_id: userId, jid, menu_id: menuId, options, updated_at: new Date().toISOString() },
      { onConflict: "user_id,jid" }
    );
  } catch {
    // Non-fatal fallback
  }
}

export async function clearMenuState(userId: string, jid: string) {
  menuStateCache.delete(`${userId}:${jid}`);
  try {
    await supabaseAdmin.from("smart_menu_states").delete().eq("user_id", userId).eq("jid", jid);
  } catch {
    // Non-fatal
  }
}

export async function clearUserMenuStates(userId: string) {
  const prefix = `${userId}:`;
  for (const key of menuStateCache.keys()) {
    if (key.startsWith(prefix)) menuStateCache.delete(key);
  }
  try {
    await supabaseAdmin.from("smart_menu_states").delete().eq("user_id", userId);
  } catch {
    // Non-fatal
  }
}

async function isContactAiPaused(userId: string, jid: string, savedContactId?: string | null): Promise<boolean> {
  try {
    if (savedContactId) {
      const { data } = await supabaseAdmin
        .from("contacts")
        .select("ai_paused")
        .eq("user_id", userId)
        .eq("id", savedContactId)
        .maybeSingle();
      return Boolean(data?.ai_paused);
    }
    const cleanPhone = normalizeContactPhone(jid);
    if (cleanPhone) {
      const { data } = await supabaseAdmin
        .from("contacts")
        .select("ai_paused")
        .eq("user_id", userId)
        .eq("phone", cleanPhone)
        .maybeSingle();
      return Boolean(data?.ai_paused);
    }
  } catch {
    // Non-fatal
  }
  return false;
}

async function captureInboundLead(userId: string, contactId: string, jid: string, text: string) {
  const incomingPhone = /@(?:s\.whatsapp\.net|c\.us)$/i.test(jid) ? normalizeContactPhone(jid) : null;
  const incomingLid = /^(\d{5,20})(?::\d+)?@lid$/i.exec(jid)?.[1];
  if (!incomingPhone && !incomingLid) return;

  try {
    const signal = AbortSignal.timeout(5_000);
    const { data: contact, error } = await supabaseAdmin.from("contacts")
      .select("id, name, phone, lid").eq("user_id", userId).eq("id", contactId)
      .abortSignal(signal).maybeSingle();
    if (error) throw error;
    if (!contact) return;
    const phone = normalizeContactPhone(contact.phone);
    const storedLid = contact.lid?.split(/[:@]/)[0];
    const matchesSender = incomingPhone ? phone === incomingPhone : incomingLid === storedLid;
    if (!phone || !matchesSender || phone === normalizeContactPhone(storedLid)) return;

    const { data: leadId, error: captureError } = await supabaseAdmin.rpc("agentx_capture_sales_lead", {
      p_user: userId, p_phone: phone, p_contact: contact.id,
      p_name: contact.name, p_activity: "inbound", p_message: text
    }).abortSignal(signal);
    if (captureError || !leadId) {
      console.warn("[Automation] Lead capture unavailable:", captureError?.code || "no_result");
    }
  } catch (error) {
    console.warn("[Automation] Lead capture unavailable:", (error as { code?: string })?.code || "request_failed");
  }
}

async function resolvePhoneForMenuAction(userId: string, jid: string, savedContactId?: string | null): Promise<string> {
  const direct = normalizeContactPhone(jid);
  if (direct) return direct;
  if (savedContactId) {
    try {
      const { data } = await supabaseAdmin
        .from("contacts")
        .select("phone")
        .eq("user_id", userId)
        .eq("id", savedContactId)
        .maybeSingle();
      return normalizeContactPhone(data?.phone) || "";
    } catch {
      return "";
    }
  }
  return "";
}

export async function handleIncomingMessage(
  whatsappManager: any,
  userId: string,
  jid: string,
  text: string,
  isButton = false,
  savedContactId?: string | null,
  sourceMessageId?: string
) {
  try {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(userId)) return false;

    if (savedContactId) await captureInboundLead(userId, savedContactId, jid, text);

    // Respect human takeover: never run automations, menus, or quick replies when ai_paused is true
    if (await isContactAiPaused(userId, jid, savedContactId)) {
      return true;
    }

    const normalizedText = text.trim().toLowerCase();
    let triggered = false;
    
    console.log(`[Automation] Checking automations for user ${userId}`);

    // 0. Check if user is responding to a menu (skip if in active guided checkout/booking)
    const inGuidedFlow = Boolean(
      savedContactId && (
        hasActiveGuidedAppointment(userId, savedContactId) ||
        (await loadGuidedCatalogState(userId, savedContactId))
      )
    );
    const activeMenuState = inGuidedFlow ? null : await loadMenuState(userId, jid);
    
    if (activeMenuState) { // TTL checked in loadMenuState (15m for ai_next:*, 1h for static menus)
      console.log(`[Automation] User is in an active menu state. Checking options...`);
      const selectedOption = activeMenuState.options.find((opt: any) => opt.key.toLowerCase() === normalizedText);
      
      if (selectedOption) {
        console.log(`[Automation] Matched menu option: ${selectedOption.key}`);
        triggered = true;
        
        // Simulate typing
        const presenceType = (selectedOption.response_type === "audio" && selectedOption.media_url) ? "recording" : "composing";
        await whatsappManager.sendPresenceUpdate(userId, jid, presenceType);
        await new Promise(resolve => setTimeout(resolve, 1500));
        await whatsappManager.sendPresenceUpdate(userId, jid, "paused");

        const actionType = selectedOption.response_type || "text";
        if (actionType === "dynamic_catalog") {
          const liveProducts = await commerceService.listAgentProducts(userId).catch(() => null);
          const menuCatalog = readCatalogReply("catálogo", liveProducts, []);
          if (menuCatalog?.listedProductIds?.length) {
            await saveGuidedCatalogList(userId, savedContactId || undefined, menuCatalog.listedProductIds);
          }
          await whatsappManager.sendMessage(
            userId,
            jid,
            menuCatalog?.text || "Ainda não existem produtos publicados no catálogo."
          );
        } else if (actionType === "dynamic_services") {
          const guidedStart = await startGuidedBooking({ userId, contactId: savedContactId || undefined });
          if (guidedStart) {
            await whatsappManager.sendMessage(userId, jid, guidedStart);
          } else {
            const phone = await resolvePhoneForMenuAction(userId, jid, savedContactId);
            const booking = await getBookingLinkTool.execute(
              {},
              {
                userId,
                phone,
                jid,
                contactId: savedContactId || undefined,
                messageId: sourceMessageId,
                incomingText: text,
                role: "lead",
                whatsappManager,
              }
            ).catch(() => null);
            const bookingMsg = booking?.success
              ? booking.message
              : "Para marcar um agendamento, diz-me qual serviço, data e horário preferes que a nossa equipa ajuda-te a confirmar.";
            await whatsappManager.sendMessage(userId, jid, bookingMsg);
          }
        } else if (actionType === "order_status") {
          const phone = await resolvePhoneForMenuAction(userId, jid, savedContactId);
          const reply = await readAgentPaymentReply({ userId, phone });
          await whatsappManager.sendMessage(userId, jid, reply);
        } else if (actionType === "handoff") {
          await clearGuidedCatalogState(userId, savedContactId || undefined);
          if (savedContactId && sourceMessageId) {
            const res = await requestHumanHandoff(userId, savedContactId, sourceMessageId);
            const msg =
              res === "missing"
                ? "Não consegui encaminhar agora. Aguarda um momento ou tenta novamente."
                : "Encaminhei a tua conversa para a nossa equipa humana. Em breve alguém irá responder-te.";
            await whatsappManager.sendMessage(userId, jid, msg);
          } else {
            await whatsappManager.sendMessage(userId, jid, "Encaminhei a tua conversa para a nossa equipa humana.");
          }
        } else if (actionType === "main_menu") {
          await clearGuidedCatalogState(userId, savedContactId || undefined);
          await clearMenuState(userId, jid);
          const mainMenu = await loadActiveSmartMenu(userId);
          if (mainMenu) {
            await whatsappManager.sendMenu(userId, jid, mainMenu);
            if (Array.isArray(mainMenu.options)) {
              await saveMenuState(userId, jid, mainMenu.id, mainMenu.options);
            }
          } else {
            const fallbackMenu = [
              "*Menu principal*",
              "",
              "1. Ver catálogo de produtos",
              "2. Marcar consulta / serviço",
              "3. Ver estado do pedido",
              "4. Falar com a equipa",
              "",
              "Responde com o número da opção desejada.",
            ].join("\n");
            await whatsappManager.sendMessage(userId, jid, fallbackMenu);
            await saveMenuState(userId, jid, "ai_next:main", [
              { key: "1", label: "Ver catálogo de produtos", response_type: "dynamic_catalog" },
              { key: "2", label: "Marcar consulta / serviço", response_type: "dynamic_services" },
              { key: "3", label: "Ver estado do pedido", response_type: "order_status" },
              { key: "4", label: "Falar com a equipa", response_type: "handoff" },
            ]);
          }
          await whatsappManager.log(userId, "success", `Opção de menu "${selectedOption.label}" disparada para ${jid}`);
          return true;
        } else if (actionType === "product_detail" && selectedOption.product_id) {
          const liveProducts = await commerceService.listAgentProducts(userId).catch(() => []);
          const product = liveProducts.find((p: any) => p.id === selectedOption.product_id);
          if (product) {
            const priceLabel = `${Number(product.price).toLocaleString("pt-MZ")} ${product.currency || "MT"}`;
            const stockLabel = Number(product.stock ?? 0) > 0 ? `${product.stock} em stock` : "Esgotado";
            const desc = product.description ? `\n_${String(product.description).trim().slice(0, 260)}_` : "";
            const detailMsg = `*${product.name}*\n💰 ${priceLabel} · ${stockLabel}${desc}\n\nResponde com *1* para encomendar (ou *0* para cancelar).`;
            if (Number(product.stock ?? 0) > 0) {
              await saveGuidedCatalogList(userId, savedContactId || undefined, [product.id]);
            }
            await whatsappManager.sendMessage(userId, jid, detailMsg);
          } else {
            const fallbackCatalog = readCatalogReply("catálogo", liveProducts, []);
            if (fallbackCatalog?.listedProductIds?.length) {
              await saveGuidedCatalogList(userId, savedContactId || undefined, fallbackCatalog.listedProductIds);
            }
            await whatsappManager.sendMessage(
              userId,
              jid,
              fallbackCatalog?.text || "Este produto já não está disponível no catálogo."
            );
          }
        } else if (actionType === "ai_prompt") {
          const followUpText = String(selectedOption.prompt || selectedOption.label || "").trim();
          await clearMenuState(userId, jid);
          if (followUpText) {
            const { handleAgentMessage } = await import("./agentManager.ts");
            await handleAgentMessage(
              whatsappManager,
              userId,
              jid,
              followUpText,
              false,
              sourceMessageId,
              savedContactId || undefined
            );
          }
          await whatsappManager.log(userId, "success", `Atalho IA "${selectedOption.label}" disparado para ${jid}`);
          return true;
        } else {
          const staticText = typeof selectedOption.response === "string" ? selectedOption.response.trim() : "";
          const hasMedia = Boolean(selectedOption.media_url);
          if (staticText || hasMedia) {
            await whatsappManager.sendMessage(userId, jid, staticText, selectedOption.media_url, selectedOption.response_type);
          } else {
            console.warn(`[Automation] Skipping blank menu option "${selectedOption.label}" for user ${userId}`);
            triggered = false;
          }
        }
        await whatsappManager.log(userId, "success", `Opção de menu "${selectedOption.label}" disparada para ${jid}`);
        
        // Clear state to avoid getting stuck
        await clearMenuState(userId, jid);
        return true; // Stop processing other automations
      }
    }

    // 1. Check automations (when AI is active & ready, bypass keyword menu automations unless explicitly requested)
    const foldedText = foldText(text);
    const isExplicitMenuRequest = /^(?:menu|0|opcoes)$/.test(foldedText);
    const isGroup = jid.includes("@g.us");
    const aiPriority = !isGroup && !isExplicitMenuRequest
      ? await (await import("./agentManager.ts")).isAiAgentReady(userId)
      : false;

    const { data: automations, error } = await supabaseAdmin
      .from("automations")
      .select("*")
      .eq("user_id", userId)
      .eq("active", true);

    if (error) {
      console.error("[Automation] Error fetching automations:", error);
      throw error;
    }

    if (automations && automations.length > 0) {
      console.log(`[Automation] Found ${automations.length} active automations`);
      for (const automation of automations) {
        let shouldTrigger = false;

        if (automation.trigger === "keyword") {
          const keywordStr = automation.keyword || "";
          const keywords = keywordStr
            .split(",")
            .map((k: string) => k.trim())
            .filter(Boolean);
          if (keywords.some((k: string) => matchesKeyword(text, k))) {
            shouldTrigger = true;
            console.log(`[Automation] Matched keyword in automation: ${automation.name}`);
          }
        }

        if (shouldTrigger && aiPriority && automation.response_type === "menu") {
          console.log(`[Automation] AI priority active — bypassing keyword menu "${automation.name}" for ${jid}`);
          continue;
        }

        if (shouldTrigger) {
          triggered = true;
          const delayMs = (automation.delay || 0) * 1000;
          if (delayMs > 0) {
            await new Promise(resolve => setTimeout(resolve, delayMs + (Math.random() * 1000)));
          }

          const presenceType = (automation.response_type === "audio" && automation.media_url) ? "recording" : "composing";
          await whatsappManager.sendPresenceUpdate(userId, jid, presenceType);
          await new Promise(resolve => setTimeout(resolve, 2000));
          await whatsappManager.sendPresenceUpdate(userId, jid, "paused");

          if (automation.response_type === "menu") {
            if (!automation.smart_menu_id) {
              console.warn(`[Automation] Menu automation "${automation.name}" has no smart_menu_id (user ${userId}); skipping.`);
              triggered = false;
              continue;
            }
            const { data: menu, error: menuError } = await supabaseAdmin
              .from("smart_menus")
              .select("*")
              .eq("id", automation.smart_menu_id)
              .eq("active", true)
              .maybeSingle();

            if (menu && !menuError) {
              await whatsappManager.sendMenu(userId, jid, menu);
              await whatsappManager.log(userId, "success", `Menu Inteligente "${menu.name}" disparado para ${jid}`, { trigger: normalizedText });
              
              // Save menu state so we can handle the user's reply
              if (menu.options && Array.isArray(menu.options)) {
                await saveMenuState(userId, jid, menu.id, menu.options);
                console.log(`[Automation] Saved menu state for ${userId}:${jid}`);
              }
            } else {
              console.warn(`[Automation] Menu "${automation.smart_menu_id}" unavailable or paused for automation "${automation.name}"`);
              triggered = false;
              continue;
            }
          } else {
            const finalMediaType = automation.media_type || (automation.response_type === "audio" ? "audio" : undefined);
            const autoText = typeof automation.response === "string" ? automation.response.trim() : "";
            if (!autoText && !automation.media_url) {
              console.warn(`[Automation] Skipping blank automation "${automation.name}" for user ${userId}`);
              triggered = false;
              continue;
            }
            await whatsappManager.sendMessage(userId, jid, autoText, automation.media_url, finalMediaType, undefined, automation.media_mimetype, automation.media_filename);
            await whatsappManager.log(userId, "success", `Bot "${automation.name}" disparado para ${jid}`, { trigger: normalizedText, response: autoText, media_type: finalMediaType });
          }
          
          break; // Stop processing other automations if one triggered
        }
      }
    } else {
      console.log(`[Automation] No active automations found for ${userId}`);
    }

    // 1b. Explicit "menu" / "0" / "opções" always opens the active smart menu even if no keyword automation matched
    if (!triggered && !isGroup && isExplicitMenuRequest) {
      const explicitMenu = await loadActiveSmartMenu(userId);
      if (explicitMenu) {
        triggered = true;
        await whatsappManager.sendMenu(userId, jid, explicitMenu);
        if (Array.isArray(explicitMenu.options)) {
          await saveMenuState(userId, jid, explicitMenu.id, explicitMenu.options);
        }
        await whatsappManager.log(userId, "success", `Menu explícito "${explicitMenu.name}" disparado para ${jid}`, { trigger: normalizedText });
      }
    }

    // 2. Check quick_replies if not already triggered by automation
    if (!triggered) {
      console.log(`[Automation] Checking quick replies for ${userId}`);
      const { data: quickReplies, error: qrError } = await supabaseAdmin
        .from("quick_reply")
        .select("*")
        .eq("user_id", userId);
        
      if (qrError) console.error("Error fetching quick replies:", qrError);
      
      if (quickReplies && quickReplies.length > 0) {
        for (const qr of quickReplies) {
          let match = false;
          const trigger = qr.trigger.toLowerCase();
          
          if (qr.match_type === 'exact') {
            match = normalizedText === trigger;
          } else { // Default to whole-word matching
            match = matchesKeyword(text, qr.trigger);
          }
          
          if (match) {
            console.log(`[Automation] Matched quick reply: ${qr.trigger}`);
            triggered = true;
            await whatsappManager.sendMessage(userId, jid, qr.response_text);
            await whatsappManager.log(userId, "success", `Quick reply "${qr.trigger}" disparado para ${jid}`);
            break; // Stop after first match
          }
        }
      }
    }

    if (!triggered && isButton) {
      console.log(`[Automation] Button clicked but no match found`);
      await whatsappManager.sendMessage(userId, jid, "Opção ainda não configurada");
    }

    return triggered;
  } catch (err) {
    console.error("Automation handler error:", err);
    return false;
  }
}
