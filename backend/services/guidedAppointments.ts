import { randomUUID } from "node:crypto";
import { formatInTimeZone } from "date-fns-tz";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { readContactPhone } from "../../shared/contactPhone.ts";
import { appointmentZone, getAppointmentTimeZone } from "./appointmentReminders.ts";
import { syncAppointmentToGoogleCalendar } from "./googleCalendar.ts";

export type AppointmentStep = "choose_service" | "choose_professional" | "choose_slot" | "ask_phone" | "ask_name" | "reminder_action" | "reschedule_slot";

interface ServiceOption {
  id: string;
  name: string;
  duration_minutes: number;
  price: number;
}

interface SlotOption {
  date: string;
  startTime: string;
  label: string;
}

interface ProfessionalOption {
  id: string;
  name: string;
  role?: string | null;
}

export interface GuidedAppointmentState {
  userId: string;
  contactId: string;
  step: AppointmentStep;
  services?: ServiceOption[];
  selectedService?: ServiceOption;
  professionals?: ProfessionalOption[];
  selectedProfessional?: ProfessionalOption | null;
  slots?: SlotOption[];
  pendingSlot?: SlotOption;
  pendingPhone?: string;
  appointmentId?: string;
  timeZone: string;
  expiresAt: number;
}

const TTL_MS = 30 * 60 * 1000;
const stateCache = new Map<string, GuidedAppointmentState>();
const keyFor = (userId: string, contactId: string) => `${userId}:${contactId}`;

function loadState(userId: string, contactId?: string): GuidedAppointmentState | null {
  if (!contactId) return null;
  const key = keyFor(userId, contactId);
  const state = stateCache.get(key);
  if (!state) return null;
  if (state.expiresAt <= Date.now()) {
    stateCache.delete(key);
    return null;
  }
  return state;
}

function saveState(state: Omit<GuidedAppointmentState, "expiresAt">) {
  stateCache.set(keyFor(state.userId, state.contactId), {
    ...state,
    expiresAt: Date.now() + TTL_MS,
  });
}

export function hasActiveGuidedAppointment(userId: string, contactId?: string): boolean {
  return Boolean(loadState(userId, contactId));
}

export function clearGuidedAppointmentState(userId: string, contactId?: string) {
  if (!contactId) return;
  stateCache.delete(keyFor(userId, contactId));
}

export function setReminderActionState(userId: string, contactId: string | undefined | null, appointmentId: string, timeZone?: string) {
  if (!contactId || !appointmentId) return;
  saveState({
    userId,
    contactId,
    step: "reminder_action",
    appointmentId,
    timeZone: appointmentZone(timeZone),
  });
}

function isFreeFormEscape(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.endsWith("?")) return true;
  const normalized = trimmed.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (/^(?:catalogo|produtos|meu pedido|meus pedidos|quero pagar|cancelar pedido)$/.test(normalized)) {
    return true;
  }
  if (/^(?:ola|oi|bom dia|boa tarde|boa noite|obrigad[oa]|valeu|tchau|ate logo|ate ja)(?:\s|[!.,])*$/.test(normalized)) {
    return true;
  }
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length > 3 && !/^[1-9]\d*$/.test(trimmed)) {
    return true;
  }
  return false;
}

function hasRealName(name?: string | null): boolean {
  const clean = (name ?? "").trim();
  if (!clean || clean.toLowerCase() === "cliente" || clean.includes("@lid")) return false;
  return /\p{L}/u.test(clean);
}

async function fetchUpcomingSlots(userId: string, serviceId: string | null, timeZone: string, maxSlots = 6, professionalId: string | null = null): Promise<SlotOption[]> {
  const slots: SlotOption[] = [];
  const now = new Date();
  const nowLocalDate = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const nowLocalTime = formatInTimeZone(now, timeZone, "HH:mm");

  for (let offset = 0; offset < 7 && slots.length < maxSlots; offset++) {
    const dayDate = new Date(now.getTime() + offset * 86_400_000);
    const dateStr = formatInTimeZone(dayDate, timeZone, "yyyy-MM-dd");
    const displayDate = formatInTimeZone(dayDate, timeZone, "dd/MM");
    const { data, error } = await supabaseAdmin.rpc("agentx_available_appointment_slots", {
      p_user: userId,
      p_service: serviceId,
      p_professional: professionalId,
      p_date: dateStr,
    }).abortSignal(AbortSignal.timeout(6_000));
    if (error || !Array.isArray(data?.slots)) continue;
    for (const startTime of data.slots as string[]) {
      const hhmm = startTime.slice(0, 5);
      if (dateStr === nowLocalDate && hhmm <= nowLocalTime) continue;
      slots.push({ date: dateStr, startTime: hhmm, label: `${displayDate} às ${hhmm}` });
      if (slots.length >= maxSlots) break;
    }
  }
  return slots;
}

export async function startGuidedBooking(params: {
  userId: string;
  contactId?: string;
}): Promise<string | null> {
  const { userId, contactId } = params;
  if (!contactId) return null;
  try {
    const [servicesRes, timeZone] = await Promise.all([
      supabaseAdmin.from("services").select("id,name,duration_minutes,price")
        .eq("user_id", userId).eq("active", true).order("name").limit(10)
        .abortSignal(AbortSignal.timeout(6_000)),
      getAppointmentTimeZone(userId),
    ]);
    if (servicesRes.error || !servicesRes.data?.length) return null;
    const services = servicesRes.data as ServiceOption[];
    saveState({ userId, contactId, step: "choose_service", services, timeZone });
    const lines = services.map((s, i) => `${i + 1}. ${s.name} (${s.duration_minutes} min)`);
    return `Que serviço queres marcar?\n\n${lines.join("\n")}\n\nResponde com o número (ou 0 para cancelar).`;
  } catch (err) {
    console.warn("[GuidedAppointments] Failed to start booking:", err instanceof Error ? err.message : err);
    return null;
  }
}

export async function processGuidedAppointmentStep(params: {
  userId: string;
  contactId?: string;
  customerName?: string;
  customerPhone?: string;
  text: string;
}): Promise<string | null> {
  const { userId, contactId, customerName, customerPhone, text } = params;
  if (!contactId) return null;
  const trimmed = text.trim();
  const normalized = trimmed.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

  let state = loadState(userId, contactId);
  if (!state && (trimmed === "1" || trimmed === "2" || trimmed === "3")) {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
      const normalizedPhone = readContactPhone(customerPhone || "");
      const { data: candidates } = await supabaseAdmin
        .from("appointments")
        .select("id,time_zone,appointment_date,start_time,contact_id,customer_phone,status")
        .eq("user_id", userId)
        .in("status", ["scheduled", "confirmed"])
        .gte("appointment_date", today)
        .lte("appointment_date", tomorrow)
        .or("reminder_24h_sent.eq.true,reminder_2h_sent.eq.true")
        .order("appointment_date", { ascending: true })
        .order("start_time", { ascending: true })
        .limit(25)
        .abortSignal(AbortSignal.timeout(6_000));
      const matched = (candidates ?? []).find((row) => {
        if (row.contact_id && row.contact_id === contactId) return true;
        if (normalizedPhone && row.customer_phone) {
          return readContactPhone(row.customer_phone) === normalizedPhone;
        }
        return false;
      });
      if (matched) {
        const tz = appointmentZone(matched.time_zone || (await getAppointmentTimeZone(userId)));
        state = {
          userId,
          contactId,
          step: "reminder_action",
          appointmentId: matched.id,
          timeZone: tz,
          expiresAt: Date.now() + TTL_MS,
        };
        saveState(state);
      }
    } catch (err) {
      console.warn("[GuidedAppointments] Reminder DB fallback failed:", err instanceof Error ? err.message : err);
    }
  }
  if (!state) return null;

  if (normalized === "0" || normalized === "cancelar") {
    clearGuidedAppointmentState(userId, contactId);
    return "Marcação cancelada. Quando quiseres agendar, envia 3 no menu principal.";
  }

  if (state.step !== "ask_phone" && state.step !== "ask_name" && isFreeFormEscape(trimmed)) {
    clearGuidedAppointmentState(userId, contactId);
    return null;
  }

  const loadSlotsAndPrompt = async (service: ServiceOption, professional: ProfessionalOption | null): Promise<string> => {
    const slots = await fetchUpcomingSlots(userId, service.id, state.timeZone, 6, professional?.id ?? null);
    if (!slots.length) {
      clearGuidedAppointmentState(userId, contactId);
      return `Não encontrei horários livres nos próximos dias para *${service.name}*. Podes falar com a equipa enviando 4.`;
    }
    saveState({ ...state, step: "choose_slot", selectedService: service, selectedProfessional: professional, slots });
    const lines = slots.map((s, i) => `${i + 1}. ${s.label}`);
    const profLabel = professional ? ` com *${professional.name}*` : "";
    return `Horários disponíveis para *${service.name}*${profLabel}:\n\n${lines.join("\n")}\n\nResponde com o número do horário (ou 0 para cancelar).`;
  };

  if (state.step === "choose_service") {
    const services = state.services ?? [];
    const idx = /^[1-9]\d*$/.test(trimmed) ? Number(trimmed) - 1 : -1;
    if (idx < 0 || idx >= services.length) {
      return `Escolhe um serviço da lista (1 a ${services.length}) ou envia 0 para cancelar.`;
    }
    const selectedService = services[idx];
    const { data: profData } = await supabaseAdmin
      .from("professionals")
      .select("id,name,role")
      .eq("user_id", userId)
      .eq("active", true)
      .order("name")
      .limit(10)
      .abortSignal(AbortSignal.timeout(6_000));
    const professionals = (profData ?? []) as ProfessionalOption[];
    if (professionals.length >= 2) {
      saveState({ ...state, step: "choose_professional", selectedService, professionals });
      const lines = professionals.map((p, i) => `${i + 1}. ${p.name}${p.role ? ` (${p.role})` : ""}`);
      lines.push(`${professionals.length + 1}. Primeiro disponível`);
      return `Com que profissional preferes marcar *${selectedService.name}*?\n\n${lines.join("\n")}\n\nResponde com o número (ou 0 para cancelar).`;
    }
    return loadSlotsAndPrompt(selectedService, professionals.length === 1 ? professionals[0] : null);
  }

  if (state.step === "choose_professional" && state.selectedService) {
    const professionals = state.professionals ?? [];
    const maxOption = professionals.length + 1;
    const idx = /^[1-9]\d*$/.test(trimmed) ? Number(trimmed) - 1 : -1;
    if (idx < 0 || idx >= maxOption) {
      return `Escolhe uma opção da lista (1 a ${maxOption}) ou envia 0 para cancelar.`;
    }
    const selectedProfessional = idx === professionals.length ? null : professionals[idx];
    return loadSlotsAndPrompt(state.selectedService, selectedProfessional);
  }

  const finalizeBooking = async (chosen: SlotOption, phone: string, name: string): Promise<string> => {
    try {
      const { data: saved, error } = await supabaseAdmin.rpc("agentx_save_appointment", {
        p_user: userId,
        p_appointment: null,
        p_input: {
          service_id: state.selectedService?.id ?? null,
          professional_id: state.selectedProfessional?.id ?? null,
          contact_id: contactId,
          customer_name: name,
          customer_phone: phone,
          appointment_date: chosen.date,
          start_time: chosen.startTime,
          request_id: randomUUID(),
        },
        p_public: true,
      }).abortSignal(AbortSignal.timeout(8_000));
      if (error) {
        if (error.code === "23P01") {
          saveState({ ...state, step: "choose_slot", pendingSlot: undefined, pendingPhone: undefined });
          return "Esse horário acabou de ser ocupado. Escolhe outro número da lista (ou 0 para cancelar).";
        }
        throw error;
      }
      if (saved?.appointment) {
        void syncAppointmentToGoogleCalendar(saved.appointment).catch((err) =>
          console.error("[GuidedAppointments] Google Calendar sync failed on create:", err instanceof Error ? err.message : err)
        );
      }
      clearGuidedAppointmentState(userId, contactId);
      const profLabel = state.selectedProfessional ? ` com *${state.selectedProfessional.name}*` : "";
      return `Marcação confirmada! *${state.selectedService?.name ?? "Serviço"}*${profLabel} em *${chosen.label}* (${state.timeZone}).`;
    } catch (err) {
      console.error("[GuidedAppointments] Failed to save appointment:", err instanceof Error ? err.message : err);
      return "Não foi possível confirmar a marcação agora. Tenta novamente ou envia 0 para cancelar.";
    }
  };

  if (state.step === "choose_slot") {
    const slots = state.slots ?? [];
    const idx = /^[1-9]\d*$/.test(trimmed) ? Number(trimmed) - 1 : -1;
    if (idx < 0 || idx >= slots.length) {
      return `Escolhe um horário da lista (1 a ${slots.length}) ou envia 0 para cancelar.`;
    }
    const chosen = slots[idx];
    const phone = readContactPhone(customerPhone);
    if (!phone) {
      saveState({ ...state, step: "ask_phone", pendingSlot: chosen });
      return "Para concluir a tua marcação, escreve o teu número de telefone ou WhatsApp (ex.: 84 123 4567):";
    }
    if (!hasRealName(customerName)) {
      saveState({ ...state, step: "ask_name", pendingSlot: chosen, pendingPhone: phone });
      return "Para concluir a tua marcação, como te chamas?";
    }
    return finalizeBooking(chosen, phone, customerName!.trim());
  }

  if (state.step === "ask_phone" && state.pendingSlot) {
    const digits = trimmed.replace(/\D/g, "");
    const candidate = /^8[2-7]\d{7}$/.test(digits) ? `258${digits}` : digits;
    const phone = readContactPhone(candidate);
    if (!phone) {
      return "Número inválido. Escreve o teu número de telefone ou WhatsApp (ex.: 84 123 4567) ou envia 0 para cancelar.";
    }
    if (!hasRealName(customerName)) {
      saveState({ ...state, step: "ask_name", pendingPhone: phone });
      return "Para concluir a tua marcação, como te chamas?";
    }
    return finalizeBooking(state.pendingSlot, phone, customerName!.trim());
  }

  if (state.step === "ask_name" && state.pendingSlot && state.pendingPhone) {
    if (!hasRealName(trimmed) || trimmed.length < 2) {
      return "Nome inválido. Escreve o teu nome completo (ou envia 0 para cancelar).";
    }
    return finalizeBooking(state.pendingSlot, state.pendingPhone, trimmed.slice(0, 150));
  }

  if (state.step === "reminder_action" && state.appointmentId) {
    if (trimmed === "1") {
      try {
        const { data: saved } = await supabaseAdmin.rpc("agentx_save_appointment", {
          p_user: userId,
          p_appointment: state.appointmentId,
          p_input: { status: "confirmed" },
          p_public: false,
        }).abortSignal(AbortSignal.timeout(8_000));
        if (saved?.appointment) {
          void syncAppointmentToGoogleCalendar(saved.appointment).catch((err) =>
            console.error("[GuidedAppointments] Google Calendar sync failed on confirm:", err instanceof Error ? err.message : err)
          );
        }
        clearGuidedAppointmentState(userId, contactId);
        return "Presença confirmada! Até breve.";
      } catch {
        return "Não consegui confirmar agora. Tenta novamente ou fala com a equipa.";
      }
    }
    if (trimmed === "2") {
      const { data: app } = await supabaseAdmin.from("appointments")
        .select("service_id").eq("id", state.appointmentId).eq("user_id", userId).maybeSingle();
      const slots = await fetchUpcomingSlots(userId, app?.service_id ?? null, state.timeZone, 6);
      if (!slots.length) {
        clearGuidedAppointmentState(userId, contactId);
        return "Não encontrei horários livres nos próximos dias para remarcar. Envia 4 para falar com a equipa.";
      }
      saveState({ ...state, step: "reschedule_slot", slots });
      const lines = slots.map((s, i) => `${i + 1}. ${s.label}`);
      return `Escolhe o novo horário:\n\n${lines.join("\n")}\n\nResponde com o número (ou 0 para cancelar).`;
    }
    if (trimmed === "3") {
      try {
        const { data: saved } = await supabaseAdmin.rpc("agentx_save_appointment", {
          p_user: userId,
          p_appointment: state.appointmentId,
          p_input: { status: "cancelled" },
          p_public: false,
        }).abortSignal(AbortSignal.timeout(8_000));
        if (saved?.appointment) {
          void syncAppointmentToGoogleCalendar(saved.appointment).catch((err) =>
            console.error("[GuidedAppointments] Google Calendar sync failed on cancel:", err instanceof Error ? err.message : err)
          );
        }
        clearGuidedAppointmentState(userId, contactId);
        return "A tua marcação foi cancelada e o horário ficou livre novamente.";
      } catch {
        return "Não consegui cancelar a marcação agora. Tenta novamente ou fala com a equipa.";
      }
    }
    return "Responde com:\n1. Confirmar presença\n2. Remarcar horário\n3. Cancelar marcação\n(ou 0 para sair)";
  }

  if (state.step === "reschedule_slot" && state.appointmentId) {
    const slots = state.slots ?? [];
    const idx = /^[1-9]\d*$/.test(trimmed) ? Number(trimmed) - 1 : -1;
    if (idx < 0 || idx >= slots.length) {
      return `Escolhe um horário da lista (1 a ${slots.length}) ou envia 0 para cancelar.`;
    }
    const chosen = slots[idx];
    try {
      const { data: saved, error } = await supabaseAdmin.rpc("agentx_save_appointment", {
        p_user: userId,
        p_appointment: state.appointmentId,
        p_input: { appointment_date: chosen.date, start_time: chosen.startTime },
        p_public: false,
      }).abortSignal(AbortSignal.timeout(8_000));
      if (error) {
        if (error.code === "23P01") {
          return "Esse horário acabou de ser ocupado. Escolhe outro número da lista (ou 0 para cancelar).";
        }
        throw error;
      }
      if (saved?.appointment) {
        void syncAppointmentToGoogleCalendar(saved.appointment).catch((err) =>
          console.error("[GuidedAppointments] Google Calendar sync failed on reschedule:", err instanceof Error ? err.message : err)
        );
      }
      clearGuidedAppointmentState(userId, contactId);
      return `Marcação remarcada com sucesso para *${chosen.label}* (${state.timeZone}).`;
    } catch (err) {
      console.error("[GuidedAppointments] Failed to reschedule:", err instanceof Error ? err.message : err);
      return "Não foi possível remarcar agora. Tenta novamente ou envia 0 para cancelar.";
    }
  }

  return null;
}
