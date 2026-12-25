import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { encrypt, decrypt } from "../agentManager.ts";

function decryptIfEncrypted(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^[0-9a-fA-F]{32}:[0-9a-fA-F]+$/.test(value)) {
    try { return decrypt(value); } catch { return value; }
  }
  return value;
}

function encryptToken(value: string | null | undefined): string | null {
  if (!value) return null;
  return /^[0-9a-fA-F]{32}:[0-9a-fA-F]+$/.test(value) ? value : encrypt(value);
}

const DEFAULT_REDIRECT_URI = "https://agentx.kazix.site/api/integrations/google-calendar/callback";
const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";
const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

const DEFAULT_TIMEZONE = "Africa/Maputo";
const STATE_TTL_MS = 10 * 60 * 1000;

export interface GoogleCalendarStatus {
  configured: boolean;
  connected: boolean;
  googleEmail: string | null;
  calendarId: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface SyncAppointmentInput {
  id: string;
  user_id: string;
  appointment_date: string;
  start_time: string;
  end_time?: string | null;
  time_zone?: string | null;
  status?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  notes?: string | null;
  service_id?: string | null;
  professional_id?: string | null;
  google_event_id?: string | null;
}

interface ConnectionRow {
  user_id: string;
  google_email: string | null;
  calendar_id: string | null;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
  last_synced_at: string | null;
  last_error: string | null;
}

function getOAuthConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const redirectUri = (process.env.GOOGLE_CALENDAR_REDIRECT_URI || DEFAULT_REDIRECT_URI).trim();
  return { clientId, clientSecret, redirectUri };
}

export function isGoogleCalendarConfigured(): boolean {
  const { clientId, clientSecret } = getOAuthConfig();
  return Boolean(clientId && clientSecret);
}

function getStateSecret(): string {
  const secret = (
    process.env.GOOGLE_CALENDAR_STATE_SECRET ||
    process.env.JWT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.GOOGLE_CLIENT_SECRET ||
    ""
  ).trim();
  if (!secret) {
    throw new Error("Missing server secret for Google OAuth state signing");
  }
  return secret;
}

export function signOAuthState(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, exp: Date.now() + STATE_TTL_MS }),
    "utf8"
  ).toString("base64url");
  const sig = createHmac("sha256", getStateSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyOAuthState(state: string): { userId: string } {
  const parts = state.split(".");
  if (parts.length !== 2) throw new Error("invalid_state");
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) throw new Error("invalid_state");

  const expectedSig = createHmac("sha256", getStateSecret()).update(payload).digest("base64url");
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("invalid_state");
  }

  let parsed: { userId?: unknown; exp?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new Error("invalid_state");
  }

  if (typeof parsed.userId !== "string" || !parsed.userId) {
    throw new Error("invalid_state");
  }
  if (typeof parsed.exp !== "number" || parsed.exp <= Date.now()) {
    throw new Error("expired_state");
  }
  return { userId: parsed.userId };
}

export function buildGoogleCalendarAuthUrl(userId: string): string {
  const { clientId, redirectUri } = getOAuthConfig();
  if (!clientId) throw new Error("Google Calendar OAuth is not configured");
  const state = signOAuthState(userId);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function exchangeToken(params: URLSearchParams): Promise<{
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error_description || json.error || `Token exchange failed (${res.status})`);
  }
  return json;
}

export async function handleGoogleCalendarCallback(
  code: string,
  state: string
): Promise<{ userId: string; googleEmail: string | null }> {
  const { userId } = verifyOAuthState(state);
  const { clientId, clientSecret, redirectUri } = getOAuthConfig();
  if (!clientId || !clientSecret) {
    throw new Error("not_configured");
  }

  const tokens = await exchangeToken(
    new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    })
  );

  if (!tokens.access_token) {
    throw new Error("token_missing");
  }

  let googleEmail: string | null = null;
  try {
    const infoRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { email?: string };
      if (typeof info.email === "string" && info.email.trim()) {
        googleEmail = info.email.trim();
      }
    }
  } catch (err) {
    console.warn("[GoogleCalendar] Could not fetch userinfo email:", err instanceof Error ? err.message : err);
  }

  let refreshToken = tokens.refresh_token || null;
  if (!refreshToken) {
    const { data: existing } = await supabaseAdmin
      .from("google_calendar_connections")
      .select("refresh_token")
      .eq("user_id", userId)
      .maybeSingle();
    refreshToken = existing?.refresh_token ?? null;
  }

  const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();
  const nowIso = new Date().toISOString();

  const { error } = await supabaseAdmin
    .from("google_calendar_connections")
    .upsert(
      {
        user_id: userId,
        google_email: googleEmail,
        calendar_id: "primary",
        access_token: encryptToken(tokens.access_token),
        refresh_token: encryptToken(refreshToken),
        token_expires_at: expiresAt,
        connected_at: nowIso,
        updated_at: nowIso,
        last_error: null,
      },
      { onConflict: "user_id" }
    );

  if (error) throw error;
  return { userId, googleEmail };
}

export async function getGoogleCalendarStatus(userId: string): Promise<GoogleCalendarStatus> {
  const configured = isGoogleCalendarConfigured();
  const { data, error } = await supabaseAdmin
    .from("google_calendar_connections")
    .select("google_email,calendar_id,last_synced_at,last_error")
    .eq("user_id", userId)
    .abortSignal(AbortSignal.timeout(8_000))
    .maybeSingle();

  if (error) {
    const schemaMissing = ["42P01", "PGRST205"].includes(error.code ?? "");
    if (schemaMissing) {
      return {
        configured,
        connected: false,
        googleEmail: null,
        calendarId: null,
        lastSyncedAt: null,
        lastError: "A migração 45 do Supabase ainda não foi aplicada.",
      };
    }
    throw error;
  }

  if (!data) {
    return {
      configured,
      connected: false,
      googleEmail: null,
      calendarId: null,
      lastSyncedAt: null,
      lastError: null,
    };
  }

  return {
    configured,
    connected: true,
    googleEmail: data.google_email ?? null,
    calendarId: data.calendar_id ?? "primary",
    lastSyncedAt: data.last_synced_at ?? null,
    lastError: data.last_error ?? null,
  };
}

export async function disconnectGoogleCalendar(userId: string): Promise<void> {
  const { data } = await supabaseAdmin
    .from("google_calendar_connections")
    .select("access_token,refresh_token")
    .eq("user_id", userId)
    .maybeSingle();

  const tokenToRevoke = decryptIfEncrypted(data?.refresh_token) || decryptIfEncrypted(data?.access_token);
  if (tokenToRevoke) {
    try {
      await fetch(GOOGLE_REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: tokenToRevoke }).toString(),
        signal: AbortSignal.timeout(6_000),
      });
    } catch (err) {
      console.warn("[GoogleCalendar] Best-effort token revoke failed:", err instanceof Error ? err.message : err);
    }
  }

  const { error } = await supabaseAdmin
    .from("google_calendar_connections")
    .delete()
    .eq("user_id", userId);
  if (error) throw error;
}

async function getConnectionWithValidToken(
  userId: string
): Promise<{ accessToken: string; calendarId: string } | null> {
  if (!isGoogleCalendarConfigured()) return null;

  const { data, error } = await supabaseAdmin
    .from("google_calendar_connections")
    .select("user_id,google_email,calendar_id,access_token,refresh_token,token_expires_at,last_synced_at,last_error")
    .eq("user_id", userId)
    .abortSignal(AbortSignal.timeout(8_000))
    .maybeSingle();

  if (error || !data) return null;
  const conn = data as ConnectionRow;
  const calendarId = conn.calendar_id || "primary";

  const expiresMs = conn.token_expires_at ? Date.parse(conn.token_expires_at) : 0;
  const accessToken = decryptIfEncrypted(conn.access_token);
  const refreshToken = decryptIfEncrypted(conn.refresh_token);
  const stillValid = Boolean(accessToken) && expiresMs > Date.now() + 60_000;
  if (stillValid && accessToken) {
    return { accessToken, calendarId };
  }

  if (!refreshToken) {
    await recordConnectionError(userId, "Token expirado sem refresh_token. Volta a ligar a conta Google.");
    return null;
  }

  try {
    const { clientId, clientSecret } = getOAuthConfig();
    const refreshed = await exchangeToken(
      new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      })
    );
    if (!refreshed.access_token) {
      throw new Error("Refresh response missing access_token");
    }
    const newExpiresAt = new Date(Date.now() + (refreshed.expires_in ?? 3600) * 1000).toISOString();
    await supabaseAdmin
      .from("google_calendar_connections")
      .update({
        access_token: encryptToken(refreshed.access_token),
        token_expires_at: newExpiresAt,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId);

    return { accessToken: refreshed.access_token, calendarId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[GoogleCalendar] Token refresh failed:", msg);
    await recordConnectionError(userId, "Não foi possível renovar a sessão Google. Volta a ligar a conta.");
    return null;
  }
}

async function recordConnectionError(userId: string, message: string): Promise<void> {
  try {
    await supabaseAdmin
      .from("google_calendar_connections")
      .update({ last_error: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("user_id", userId);
  } catch {
    // non-blocking
  }
}

async function recordConnectionSynced(userId: string): Promise<void> {
  try {
    const nowIso = new Date().toISOString();
    await supabaseAdmin
      .from("google_calendar_connections")
      .update({ last_synced_at: nowIso, last_error: null, updated_at: nowIso })
      .eq("user_id", userId);
  } catch {
    // non-blocking
  }
}

function normalizeTime(raw: string | null | undefined, fallback: string): string {
  if (!raw || typeof raw !== "string") return fallback;
  const match = raw.match(/^(\d{2}:\d{2})/);
  return match ? `${match[1]}:00` : fallback;
}

function addMinutesToTime(dateStr: string, timeStr: string, minutes: number): { date: string; time: string } {
  const [hh, mm] = timeStr.split(":").map(Number);
  const dt = new Date(`${dateStr}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00Z`);
  dt.setUTCMinutes(dt.getUTCMinutes() + minutes);
  return {
    date: dt.toISOString().slice(0, 10),
    time: `${dt.toISOString().slice(11, 16)}:00`,
  };
}

export async function deleteAppointmentFromGoogleCalendar(
  userId: string,
  googleEventId: string | null | undefined
): Promise<void> {
  if (!userId || !googleEventId) return;
  try {
    const auth = await getConnectionWithValidToken(userId);
    if (!auth) return;

    const url = `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(auth.calendarId)}/events/${encodeURIComponent(googleEventId)}`;
    const res = await fetch(url, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${auth.accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok && res.status !== 404 && res.status !== 410) {
      const body = await res.text().catch(() => "");
      console.error("[GoogleCalendar] Delete event failed:", res.status, body.slice(0, 200));
      await recordConnectionError(userId, `Falha ao remover evento do Google Calendar (${res.status}).`);
      return;
    }

    await recordConnectionSynced(userId);
  } catch (err) {
    console.error("[GoogleCalendar] Delete event error:", err instanceof Error ? err.message : err);
  }
}

export async function syncAppointmentToGoogleCalendar(appointment: SyncAppointmentInput): Promise<void> {
  if (!appointment?.id || !appointment?.user_id) return;
  try {
    const auth = await getConnectionWithValidToken(appointment.user_id);
    if (!auth) return;

    let existingEventId = appointment.google_event_id ?? null;
    if (existingEventId === undefined || existingEventId === null) {
      const { data: row } = await supabaseAdmin
        .from("appointments")
        .select("google_event_id")
        .eq("id", appointment.id)
        .eq("user_id", appointment.user_id)
        .maybeSingle();
      existingEventId = row?.google_event_id ?? null;
    }

    if (appointment.status === "cancelled") {
      if (existingEventId) {
        await deleteAppointmentFromGoogleCalendar(appointment.user_id, existingEventId);
        await supabaseAdmin
          .from("appointments")
          .update({ google_event_id: null })
          .eq("id", appointment.id)
          .eq("user_id", appointment.user_id);
      }
      return;
    }

    const [svcRes, profRes] = await Promise.all([
      appointment.service_id
        ? supabaseAdmin
            .from("services")
            .select("name,duration_minutes")
            .eq("id", appointment.service_id)
            .eq("user_id", appointment.user_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      appointment.professional_id
        ? supabaseAdmin
            .from("professionals")
            .select("name")
            .eq("id", appointment.professional_id)
            .eq("user_id", appointment.user_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const serviceName = svcRes.data?.name ?? null;
    const professionalName = profRes.data?.name ?? null;
    const duration = svcRes.data?.duration_minutes ?? 30;
    const timeZone = appointment.time_zone || DEFAULT_TIMEZONE;

    const startTime = normalizeTime(appointment.start_time, "09:00:00");
    let endDate = appointment.appointment_date;
    let endTime: string;
    if (appointment.end_time) {
      endTime = normalizeTime(appointment.end_time, "09:30:00");
    } else {
      const computed = addMinutesToTime(appointment.appointment_date, startTime, duration);
      endDate = computed.date;
      endTime = computed.time;
    }

    const customer = appointment.customer_name || "Cliente";
    const summary = serviceName ? `${serviceName} — ${customer}` : `Marcação — ${customer}`;
    const descParts: string[] = [];
    if (appointment.customer_phone) descParts.push(`Telefone: ${appointment.customer_phone}`);
    if (professionalName) descParts.push(`Profissional: ${professionalName}`);
    if (appointment.status) descParts.push(`Estado: ${appointment.status}`);
    if (appointment.notes) descParts.push(`Notas: ${appointment.notes}`);
    descParts.push("Sincronizado automaticamente via AgentX.");

    const eventBody = {
      summary,
      description: descParts.join("\n"),
      start: {
        dateTime: `${appointment.appointment_date}T${startTime}`,
        timeZone,
      },
      end: {
        dateTime: `${endDate}T${endTime}`,
        timeZone,
      },
    };

    const baseEventsUrl = `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(auth.calendarId)}/events`;
    let savedEventId: string | null = null;

    if (existingEventId) {
      const patchRes = await fetch(`${baseEventsUrl}/${encodeURIComponent(existingEventId)}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(eventBody),
        signal: AbortSignal.timeout(10_000),
      });

      if (patchRes.ok) {
        const patched = (await patchRes.json()) as { id?: string };
        savedEventId = patched.id || existingEventId;
      } else if (patchRes.status !== 404 && patchRes.status !== 410) {
        const body = await patchRes.text().catch(() => "");
        console.error("[GoogleCalendar] Update event failed:", patchRes.status, body.slice(0, 200));
        await recordConnectionError(appointment.user_id, `Falha ao atualizar evento no Google Calendar (${patchRes.status}).`);
        return;
      }
    }

    if (!savedEventId) {
      const createRes = await fetch(baseEventsUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(eventBody),
        signal: AbortSignal.timeout(10_000),
      });

      if (!createRes.ok) {
        const body = await createRes.text().catch(() => "");
        console.error("[GoogleCalendar] Create event failed:", createRes.status, body.slice(0, 200));
        await recordConnectionError(appointment.user_id, `Falha ao criar evento no Google Calendar (${createRes.status}).`);
        return;
      }

      const created = (await createRes.json()) as { id?: string };
      savedEventId = created.id || null;
    }

    if (savedEventId && savedEventId !== existingEventId) {
      await supabaseAdmin
        .from("appointments")
        .update({ google_event_id: savedEventId })
        .eq("id", appointment.id)
        .eq("user_id", appointment.user_id);
    }

    await recordConnectionSynced(appointment.user_id);
  } catch (err) {
    console.error("[GoogleCalendar] Sync appointment error:", err instanceof Error ? err.message : err);
  }
}
