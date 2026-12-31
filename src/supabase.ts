import { createClient, type Session } from "@supabase/supabase-js";
import { isPublicSupabaseKey } from "../shared/publicConfig";

// Safely obtain runtime (window.__ENV__) or build-time (import.meta.env) credentials
const win = typeof window !== "undefined" ? (window as any) : {};
const env = win.__ENV__ || {};

const rawUrl = (
  env.VITE_SUPABASE_URL ||
  import.meta.env.VITE_SUPABASE_URL ||
  ""
);
let supabaseUrl = (typeof rawUrl === "string" ? rawUrl : "").replace(/^["']|["']$/g, "").trim();

const rawAnon = (
  env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ""
);
let supabaseAnonKey = (typeof rawAnon === "string" ? rawAnon : "").replace(/^["']|["']$/g, "").trim();

// Handle case where user only provides the project ref
if (supabaseUrl && !supabaseUrl.startsWith("http")) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`;
}

function getProjectUrl(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      && !url.search && !url.hash ? url.href.replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

const projectUrl = getProjectUrl(supabaseUrl);
export const supabaseConfigured = projectUrl !== null && isPublicSupabaseKey(supabaseAnonKey);
const SESSION_TIMEOUT_MS = 4_000;
const SUPABASE_REQUEST_TIMEOUT_MS = 10_000;

/**
 * Safari < 17.4 safe timeout wrapper using AbortController + setTimeout
 * (avoids AbortSignal.timeout / AbortSignal.any which throw TypeError on older Safari).
 * Applies to both /auth/v1/ and /rest/v1/ so a frozen Postgres never hangs the UI forever.
 */
const fetchSupabase: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const shouldTimeout =
    projectUrl !== null &&
    (url.startsWith(`${projectUrl}/auth/v1/`) || url.startsWith(`${projectUrl}/rest/v1/`));
  if (!shouldTimeout) return fetch(input, init);

  const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();

  if (callerSignal?.aborted) {
    controller.abort();
  } else if (callerSignal) {
    callerSignal.addEventListener("abort", onCallerAbort, { once: true });
  }

  const timer = setTimeout(() => controller.abort(), SUPABASE_REQUEST_TIMEOUT_MS);

  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timer);
    if (callerSignal) callerSignal.removeEventListener("abort", onCallerAbort);
  });
};

export const supabase = supabaseConfigured
  ? createClient(projectUrl, supabaseAnonKey, { global: { fetch: fetchSupabase } })
  : new Proxy({}, {
      get: (target, prop) => {
        if (prop === 'auth') {
          return new Proxy({}, {
            get: (target, authProp) => {
              if (authProp === 'getUser') {
                return async () => ({ data: { user: null }, error: null });
              }
              if (authProp === 'getSession') {
                return async () => ({ data: { session: null }, error: null });
              }
              if (authProp === 'onAuthStateChange') {
                return () => ({ data: { subscription: { unsubscribe: () => {} } } });
              }
              return () => { throw new Error("Supabase client not initialized."); };
            }
          });
        }
        return () => {
          throw new Error("Supabase client not initialized. Please configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
        };
      }
    }) as any;

if (!supabaseConfigured) {
  console.warn("[Supabase] VITE_SUPABASE_URL or valid VITE_SUPABASE_ANON_KEY is missing in frontend configuration.");
}

// Reuse the in-flight lookup while bounding how long each caller waits for it.
let sessionPromise: Promise<Session | null> | null = null;
let refreshPromise: Promise<Session | null> | null = null;

export const refreshSessionOnce = async (): Promise<Session | null> => {
  if (!supabaseConfigured) return null;
  if (!refreshPromise) {
    refreshPromise = supabase.auth.refreshSession()
      .then(({ data: { session }, error }) => (error ? null : session))
      .catch(() => null)
      .finally(() => { refreshPromise = null; });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SUPABASE_REQUEST_TIMEOUT_MS);
  });
  return Promise.race([refreshPromise, deadline]).finally(() => clearTimeout(timer));
};

export const getSession = async (): Promise<Session | null> => {
  if (!sessionPromise) {
    sessionPromise = supabase.auth.getSession()
      .then(({ data: { session } }) => session)
      .catch(() => null)
      .finally(() => { sessionPromise = null; });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SESSION_TIMEOUT_MS);
  });
  const session = await Promise.race([sessionPromise, deadline]).finally(() => clearTimeout(timer));
  if (session?.expires_at && session.expires_at * 1000 <= Date.now() + 30_000) {
    const refreshed = await refreshSessionOnce();
    if (refreshed) return refreshed;
  }
  return session;
};

export const getUser = async () => {
  return (await getSession())?.user ?? null;
};

// Helper to get current user ID
export const getUserId = async () => {
  const user = await getUser();
  return user?.id || "guest-user";
};

// Helper to get current user email
export const getUserEmail = async () => {
  const user = await getUser();
  return user?.email;
};

// Helper to get current user name (from metadata)
export const getUserName = async () => {
  const user = await getUser();
  return user?.user_metadata?.full_name || user?.email?.split("@")[0];
};

// Helper to check if current user is an admin
export const isAdmin = async () => {
  const user = await getUser();
  if (!user) {
    return false;
  }
  
  try {
    const { data: userData, error } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .single();
    
    if (error) {
      return false;
    }
    
    return userData?.role === "admin" || userData?.role === "superadmin";
  } catch (err) {
    return false;
  }
};
