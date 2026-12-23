import { supabaseAdmin } from "../supabaseAdmin.ts";
import { commerceService } from "./commerceService.ts";
import { executeToolByName, type ToolContext } from "../tools/index.ts";
import { parseMozambicanReceiptSMS } from "./paymentProofSms.ts";
import { normalizeContactPhone } from "../../shared/contactPhone.ts";
import {
  asksAboutAcceptedMethods,
  isExplicitPurchase,
  isPaymentQuestion,
  parseListedSelection,
  readCatalogReply,
  requestedCatalogQuantity,
  requestedPaymentMethods,
  requestsHumanHandoff,
  resolveCatalogOrderIntent,
  type CatalogOffer,
} from "./agentFallback.ts";
import { readAgentPaymentMethods, readAgentPaymentReply } from "./agentPaymentReply.ts";
import { requestHumanHandoff } from "./humanHandoff.ts";
import { acceptSellerQuote, saveSellerQuote } from "./sellerQuotes.ts";
import { clearGuidedCatalogState, processGuidedCatalogStep, saveGuidedCatalogList } from "./guidedCatalog.ts";
import { getBookingLinkTool } from "../tools/automations/getBookingLink.ts";
import { processGuidedAppointmentStep, startGuidedBooking } from "./guidedAppointments.ts";
import { isAiAgentReady } from "../agentManager.ts";

export const SALES_COMMANDS_HELP =
  "Olá! Como posso ajudar-te hoje? Responde com o número da opção:\n\n" +
  "1. Ver catálogo e preços\n" +
  "2. Meu pedido e pagamento\n" +
  "3. Marcar agendamento\n" +
  "4. Falar com a equipa";

const salesListCache = new Map<string, string[]>();

async function isAutoSalesEnabled(userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin
      .from("agentx_seller_settings")
      .select("auto_sales_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return true;
    return data?.auto_sales_enabled !== false;
  } catch {
    return true;
  }
}

async function isClinicMode(userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin
      .from("company_profile")
      .select("type")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return false;
    const raw = String(data?.type || "").trim().toLowerCase();
    return raw === "clinic" || raw === "clinica" || raw === "saude";
  } catch {
    return false;
  }
}

export async function handleSalesMessage(
  whatsappManager: any,
  userId: string,
  jid: string,
  text: string,
  sourceMessageId?: string,
  contactId?: string | null,
  quotedMessageId?: string
): Promise<boolean> {
  try {
    if (!text || !text.trim()) return false;
    if (jid.includes("@g.us") || jid.includes("@broadcast") || jid.includes("@newsletter")) return false;

    const isLid = jid.includes("@lid");
    const cleanPhone = isLid ? "" : normalizeContactPhone(jid.split("@")[0].split(":")[0]) || "";
    const cleanLid = isLid ? jid.split("@")[0].split(":")[0].replace(/\D/g, "") : "";

    let contact: any = null;
    if (contactId) {
      const { data } = await supabaseAdmin
        .from("contacts")
        .select("id, name, phone, ai_paused")
        .eq("user_id", userId)
        .eq("id", contactId)
        .maybeSingle();
      contact = data;
    } else if (isLid && cleanLid) {
      const { data } = await supabaseAdmin
        .from("contacts")
        .select("id, name, phone, ai_paused")
        .eq("user_id", userId)
        .eq("lid", cleanLid)
        .maybeSingle();
      contact = data;
    } else if (cleanPhone) {
      const { data } = await supabaseAdmin
        .from("contacts")
        .select("id, name, phone, ai_paused")
        .eq("user_id", userId)
        .eq("phone", cleanPhone)
        .maybeSingle();
      contact = data;
    }

    // Stop all automated sales/AI replies when human takeover is active
    if (contact?.ai_paused) {
      return true;
    }

    if (!(await isAutoSalesEnabled(userId))) {
      return false;
    }

    const toolPhone = normalizeContactPhone(contact?.phone) || cleanPhone;
    const resolvedContactId = contact?.id || contactId || undefined;
    const contextKey = `${userId}:${jid}`;

    const toolContext: ToolContext = {
      userId,
      phone: toolPhone,
      jid,
      contactId: resolvedContactId,
      contactName: contact?.name || undefined,
      messageId: sourceMessageId,
      incomingText: text,
      role: "lead",
      whatsappManager,
    };

    const sendAndSaveQuote = async (replyText: string, offer?: CatalogOffer, imageUrl?: string | null) => {
      let sent: any = null;
      if (imageUrl) {
        try {
          sent = await whatsappManager.sendMessage(userId, jid, replyText, imageUrl, "image");
        } catch (imgErr) {
          console.warn("[SalesEngine] Failed to send product image, falling back to text:", imgErr);
          sent = await whatsappManager.sendMessage(userId, jid, replyText);
        }
      } else {
        sent = await whatsappManager.sendMessage(userId, jid, replyText);
      }
      if (offer && resolvedContactId && sent?.key?.id && sent?.savedMessage?.contact_id === resolvedContactId) {
        try {
          await saveSellerQuote({
            ...offer,
            userId,
            contactId: resolvedContactId,
            outboundMessageId: sent.key.id,
          });
        } catch {
          console.warn("[SalesEngine] Could not save the displayed quote.");
        }
      }
      return true;
    };

    // 1. Human handoff ("falar com a equipa")
    if (requestsHumanHandoff(text)) {
      await clearGuidedCatalogState(userId, resolvedContactId);
      if (resolvedContactId && sourceMessageId) {
        const res = await requestHumanHandoff(userId, resolvedContactId, sourceMessageId);
        const msg =
          res === "missing"
            ? "Não consegui encaminhar agora. Aguarda um momento ou tenta novamente."
            : "Encaminhei a tua conversa para a nossa equipa humana. Em breve alguém irá responder-te.";
        await whatsappManager.sendMessage(userId, jid, msg);
      } else {
        await whatsappManager.sendMessage(userId, jid, "Encaminhei a tua conversa para a nossa equipa humana.");
      }
      return true;
    }

    // 2. Payment proof in text (M-Pesa / e-Mola SMS)
    const parsedSms = parseMozambicanReceiptSMS(text);
    if (parsedSms && parsedSms.confidenceScore >= 0.7) {
      const proofResult = await executeToolByName("submitPaymentProof", { proofText: text }, toolContext);
      if (proofResult?.message) {
        await whatsappManager.sendMessage(userId, jid, proofResult.message);
        return true;
      }
    }

    const normalized = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
    const orderNumber = text.match(/\bAGX-[A-Z0-9]+(?:-[A-Z0-9]+)*\b/i)?.[0];

    // 3. Order status ("meu pedido" or AGX-...)
    if (/^(?:meu pedido|meus pedidos|ver meu pedido|estado do pedido)[?!.]*$/.test(normalized) || (orderNumber && isPaymentQuestion(text))) {
      const reply = await readAgentPaymentReply({ userId, phone: toolPhone, orderNumber });
      await whatsappManager.sendMessage(userId, jid, reply);
      return true;
    }

    // 4. Cancel open order ("cancelar pedido" / "cancela" / "pode cancelar")
    if (/^(?:cancela|cancelar|pode cancelar|quero cancelar|desisto|desistir|nao quero mais)(?: (?:o |este |meu )?(?:pedido|compra|isso))?[?!.]*$/.test(normalized)) {
      if (toolPhone) {
        const { data: openOrders } = await supabaseAdmin
          .from("orders")
          .select("id, order_number")
          .eq("user_id", userId)
          .eq("customer_phone", toolPhone)
          .in("status", ["created", "awaiting_payment"])
          .order("created_at", { ascending: false })
          .limit(1);
        const target = openOrders?.[0];
        if (target) {
          const { error } = await supabaseAdmin.rpc("agentx_seller_cancel_order", {
            p_user: userId,
            p_order: target.id,
          });
          const msg = error
            ? `Não foi possível cancelar o pedido ${target.order_number} agora. Escreve "falar com a equipa".`
            : `O pedido ${target.order_number} foi cancelado e os itens voltaram ao stock disponível.`;
          await whatsappManager.sendMessage(userId, jid, msg);
          return true;
        }
      }
      await whatsappManager.sendMessage(
        userId,
        jid,
        'Não tens nenhum pedido em aberto para cancelar. Se precisares de ajuda, escreve "falar com a equipa".'
      );
      return true;
    }

    // Load products for guided catalog, catalog browsing, price questions, and explicit purchases
    const liveProducts = await commerceService.listAgentProducts(userId).catch(() => null);

    // 4B. Guided numbered catalog state machine (persisted in DB)
    const guidedReply = await processGuidedCatalogStep({
      userId,
      contactId: resolvedContactId,
      text,
      liveProducts,
      executeOrder: async (productId, quantity, paymentMethod) => {
        const res = await executeToolByName("createOrder", { productName: productId, quantity, paymentMethod }, toolContext);
        return res.message;
      },
      sendWithImage: async (imageUrl, caption) => {
        try {
          await whatsappManager.sendMessage(userId, jid, caption, imageUrl, "image");
          return true;
        } catch (imgErr) {
          console.warn("[SalesEngine] Failed to send guided product image, falling back to text:", imgErr);
          return false;
        }
      },
    });
    if (guidedReply) {
      if (guidedReply !== "__SENT_WITH_IMAGE__") {
        await whatsappManager.sendMessage(userId, jid, guidedReply);
      }
      return true;
    }

    // 4B2. Guided WhatsApp-native appointments state machine
    const appointmentReply = await processGuidedAppointmentStep({
      userId,
      contactId: resolvedContactId,
      customerName: contact?.name || undefined,
      customerPhone: toolPhone,
      text,
    });
    if (appointmentReply) {
      await whatsappManager.sendMessage(userId, jid, appointmentReply);
      return true;
    }

    // 4B3. Free-text booking intent
    if (/\b(?:marcacao|marcar|agendar|agendamento|consulta)\b/.test(normalized)) {
      const guidedStart = await startGuidedBooking({ userId, contactId: resolvedContactId });
      if (guidedStart) {
        await whatsappManager.sendMessage(userId, jid, guidedStart);
        return true;
      }
      const booking = await getBookingLinkTool.execute({}, toolContext).catch(() => null);
      if (booking?.success) {
        await whatsappManager.sendMessage(userId, jid, booking.message);
        return true;
      }
      return false;
    }

    // 4C. Clean numbered main menu (only when NOT inside an active guided catalog step)
    if (/^[1-4]$/.test(text.trim())) {
      const choice = text.trim();
      if (choice === "1") {
        const menuCatalog = readCatalogReply("catálogo", liveProducts, []);
        if (menuCatalog?.listedProductIds?.length) {
          salesListCache.set(contextKey, menuCatalog.listedProductIds);
          await saveGuidedCatalogList(userId, resolvedContactId, menuCatalog.listedProductIds);
        }
        return await sendAndSaveQuote(
          menuCatalog?.text || "Ainda não existem produtos publicados no catálogo.",
          menuCatalog?.offer
        );
      }
      if (choice === "2") {
        const reply = await readAgentPaymentReply({ userId, phone: toolPhone, orderNumber });
        await whatsappManager.sendMessage(userId, jid, reply);
        return true;
      }
      if (choice === "3") {
        const guidedStart = await startGuidedBooking({ userId, contactId: resolvedContactId });
        if (guidedStart) {
          await whatsappManager.sendMessage(userId, jid, guidedStart);
          return true;
        }
        const booking = await getBookingLinkTool.execute({}, toolContext).catch(() => null);
        const bookingMsg = booking?.success
          ? booking.message
          : "Para marcar um agendamento, diz-me qual serviço, data e horário preferes que a nossa equipa ajuda-te a confirmar.";
        await whatsappManager.sendMessage(userId, jid, bookingMsg);
        return true;
      }
      if (choice === "4") {
        await clearGuidedCatalogState(userId, resolvedContactId);
        if (resolvedContactId && sourceMessageId) {
          const res = await requestHumanHandoff(userId, resolvedContactId, sourceMessageId);
          const msg =
            res === "missing"
              ? "Não consegui encaminhar agora. Aguarda um momento ou tenta novamente."
              : "Encaminhei a tua conversa para a nossa equipa humana. Em breve alguém irá responder-te.";
          await whatsappManager.sendMessage(userId, jid, msg);
        } else {
          await whatsappManager.sendMessage(userId, jid, "Encaminhei a tua conversa para a nossa equipa humana.");
        }
        return true;
      }
    }

    // In clinic mode, do not hijack free-text messages with catalog/order fallbacks
    if (await isClinicMode(userId)) {
      return false;
    }

    const explicitPurchase = isExplicitPurchase(text);
    const shortQuantity = requestedCatalogQuantity(text);
    const methods = requestedPaymentMethods(text, explicitPurchase || shortQuantity !== null);

    // 5. Numbered list selection ("quero 2 do número 3")
    const listedSelection = parseListedSelection(text, salesListCache.get(contextKey) || []);
    if (listedSelection) {
      if (methods.length > 1) {
        await whatsappManager.sendMessage(userId, jid, "Escolhe um único método de pagamento para eu registar o pedido.");
        return true;
      }
      const res = await executeToolByName(
        "createOrder",
        { productName: listedSelection.productId, quantity: listedSelection.quantity, paymentMethod: methods[0] },
        toolContext
      );
      await whatsappManager.sendMessage(userId, jid, res.message);
      return true;
    }

    // 6. Short quantity acceptance ("quero 2")
    if (shortQuantity !== null) {
      if (!resolvedContactId || !sourceMessageId || !toolPhone) {
        await whatsappManager.sendMessage(userId, jid, "Qual é o produto que queres encomendar? Envia o nome para eu indicar o preço e o stock.");
        return true;
      }
      const quoteOutcome = await acceptSellerQuote({
        userId,
        contactId: resolvedContactId,
        sourceMessageId,
        phone: toolPhone,
        quantity: shortQuantity,
        paymentMethod: methods[0],
        quotedMessageId,
      });

      if (quoteOutcome.status === "expired") {
        const products = await commerceService.listAgentProducts(userId).catch(() => []);
        const target = quoteOutcome.productId ? products.find((p) => p.id === quoteOutcome.productId) : null;
        if (target && target.id && target.stock > 0 && target.price > 0) {
          const currency = target.currency || "MT";
          const offer = { productId: target.id, unitPrice: Number(target.price), currency };
          const refreshText = `A proposta anterior expirou, mas o produto continua disponível:\n• ${target.name} · ${Number(target.price).toLocaleString("pt-MZ")} ${currency} · ${target.stock} em stock\nPara encomendar, responde «quero ${shortQuantity}» (ou a quantidade).`;
          return await sendAndSaveQuote(refreshText, offer);
        }
      }

      if (quoteOutcome.status === "missing" && methods.length <= 1) {
        const products = await commerceService.listAgentProducts(userId).catch(() => []);
        const { data: lastOut } = await supabaseAdmin
          .from("messages")
          .select("text")
          .eq("user_id", userId)
          .eq("contact_id", resolvedContactId)
          .eq("type", "outbound")
          .order("timestamp", { ascending: false })
          .limit(1);
        const lastBotText = lastOut?.[0]?.text || "";
        const mentioned = lastBotText
          ? products.filter((p) => p.name && lastBotText.toLowerCase().includes(p.name.toLowerCase()))
          : [];
        if (mentioned.length === 1 && mentioned[0].id) {
          const orderRes = await executeToolByName(
            "createOrder",
            { productName: mentioned[0].id, quantity: shortQuantity, paymentMethod: methods[0] },
            toolContext
          );
          await whatsappManager.sendMessage(userId, jid, orderRes.message);
          return true;
        }
      }

      await whatsappManager.sendMessage(userId, jid, quoteOutcome.text);
      return true;
    }

    // 7. Explicit purchase with product name ("quero 2 camisetas da shein")
    if (explicitPurchase && liveProducts) {
      const resolution = resolveCatalogOrderIntent(text, liveProducts);
      if (resolution.status === "matched") {
        if (methods.length > 1) {
          await whatsappManager.sendMessage(userId, jid, "Escolhe um único método de pagamento para eu registar o pedido.");
          return true;
        }
        const res = await executeToolByName(
          "createOrder",
          { productName: resolution.productId, quantity: resolution.quantity, paymentMethod: methods[0] },
          toolContext
        );
        await whatsappManager.sendMessage(userId, jid, res.message);
        return true;
      }
      if (resolution.status === "ambiguous") {
        salesListCache.set(
          contextKey,
          resolution.candidates.map((c) => c.id).filter((id): id is string => Boolean(id))
        );
        await whatsappManager.sendMessage(userId, jid, resolution.reply);
        return true;
      }
      if (resolution.status === "not_found") {
        await whatsappManager.sendMessage(userId, jid, resolution.reply);
        return true;
      }
    }

    // 8. Catalog & price questions ("catálogo", "quanto custam 2 camisetas?", "iPhone X")
    // When the AI Agent is active, let open product questions (e.g. "o iphone 11 é normal?") pass straight through to the AI
    // so it answers like a real human salesperson instead of pasting a robotic catalog card.
    const isExplicitCatalogBrowse = /^(?:ver |mostra |mostre |lista |listar )?(?:o )?(?:catalogo|produtos|cardapio|menu de produtos)[?!.]*$/.test(normalized)
      || /\b(?:o ?que (?:tem|tens|vendem|vende|ha)(?: a venda| disponivel| ai)?|quais (?:sao )?(?:os )?produtos)\b/.test(normalized);
    const isDirectPriceOrStockQuestion = /\b(?:quanto cust[ao]|quanto e|qual (?:o )?preco|preco|valor|stock|estoque)\b/.test(normalized);
    const aiActive = await isAiAgentReady(userId).catch(() => false);
    if (!aiActive || isExplicitCatalogBrowse || isDirectPriceOrStockQuestion) {
      const catalogReply = readCatalogReply(text, liveProducts, []);
      if (catalogReply && (!catalogReply.askProvider || catalogReply.listedProductIds?.length)) {
        if (catalogReply.listedProductIds?.length) {
          salesListCache.set(contextKey, catalogReply.listedProductIds);
          await saveGuidedCatalogList(userId, resolvedContactId, catalogReply.listedProductIds);
        }
        return await sendAndSaveQuote(catalogReply.text, catalogReply.offer, catalogReply.imageUrl);
      }
    }

    // 9. Payment methods / "quero pagar"
    if (isPaymentQuestion(text)) {
      const reply = asksAboutAcceptedMethods(text)
        ? await readAgentPaymentMethods(userId)
        : await readAgentPaymentReply({ userId, phone: toolPhone, desiredMethod: methods.length === 1 ? methods[0] : undefined, orderNumber });
      await whatsappManager.sendMessage(userId, jid, reply);
      return true;
    }

    return false;
  } catch (err) {
    console.error("[SalesEngine] Error handling sales message:", err);
    return false;
  }
}
