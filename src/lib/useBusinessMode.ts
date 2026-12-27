import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "./api";
import { DEFAULT_NICHE, getStoredNiche, saveBusinessProfile, toCanonicalNiche, type BusinessNiche, type CanonicalBusinessType } from "./niches";
import { resolveBusinessMode, type BusinessModeConfig } from "../config/businessModes";

type ProfileCache = { userId?: string; type: CanonicalBusinessType; timezone: string; fetchedAt: number };
let cachedProfile: ProfileCache | null = null;
let inFlightProfile: Promise<ProfileCache | null> | null = null;
const CACHE_TTL_MS = 60_000;

async function fetchRemoteProfile(accountId?: string): Promise<ProfileCache | null> {
  if (cachedProfile && Date.now() - cachedProfile.fetchedAt < CACHE_TTL_MS && (!accountId || !cachedProfile.userId || cachedProfile.userId === accountId)) {
    return cachedProfile;
  }
  if (inFlightProfile) return inFlightProfile;
  inFlightProfile = (async () => {
    try {
      const response = await apiFetch("/api/company/profile", { ...(accountId ? { accountId } : {}), timeout: 8000 });
      if (response?.success && typeof response.data?.type === "string") {
        const type = toCanonicalNiche(response.data.type);
        const timezone = typeof response.data.timezone === "string" && response.data.timezone.trim() ? response.data.timezone : "Africa/Maputo";
        if (typeof window !== "undefined") window.localStorage.setItem("crm_niche", type);
        cachedProfile = { userId: response.data.userId, type, timezone, fetchedAt: Date.now() };
        return cachedProfile;
      }
      return null;
    } catch { return null; } finally { inFlightProfile = null; }
  })();
  return inFlightProfile;
}

export function invalidateBusinessModeCache() { cachedProfile = null; }

export function useBusinessMode(accountId?: string): {
  modeKey: CanonicalBusinessType; mode: BusinessModeConfig; timezone: string; loading: boolean; setMode: (next: BusinessNiche) => Promise<boolean>;
} {
  const [modeKey, setModeKey] = useState<CanonicalBusinessType>(() => cachedProfile?.type ?? getStoredNiche() ?? DEFAULT_NICHE);
  const [timezone, setTimezone] = useState<string>(() => cachedProfile?.timezone ?? "Africa/Maputo");
  const [loading, setLoading] = useState<boolean>(!cachedProfile);

  useEffect(() => {
    let active = true;
    let editedLocally = false;
    const onNicheEvent = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      const next = typeof detail === "string" ? toCanonicalNiche(detail) : getStoredNiche();
      editedLocally = true;
      cachedProfile = cachedProfile ? { ...cachedProfile, type: next, fetchedAt: Date.now() } : { userId: accountId, type: next, timezone: "Africa/Maputo", fetchedAt: Date.now() };
      if (active) setModeKey(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "crm_niche" || !event.newValue) return;
      editedLocally = true;
      if (active) setModeKey(toCanonicalNiche(event.newValue));
    };
    window.addEventListener("crm_niche_changed", onNicheEvent);
    window.addEventListener("storage", onStorage);
    void fetchRemoteProfile(accountId).then((profile) => {
      if (!active) return;
      if (profile && !editedLocally && (!accountId || !profile.userId || profile.userId === accountId)) {
        setModeKey(profile.type);
        setTimezone(profile.timezone);
      }
      setLoading(false);
    });
    return () => { active = false; window.removeEventListener("crm_niche_changed", onNicheEvent); window.removeEventListener("storage", onStorage); };
  }, [accountId]);

  const setMode = useCallback(async (next: BusinessNiche) => {
    const canonical = toCanonicalNiche(next);
    cachedProfile = { userId: accountId, type: canonical, timezone, fetchedAt: Date.now() };
    setModeKey(canonical);
    return saveBusinessProfile(canonical, undefined, timezone);
  }, [accountId, timezone]);

  return { modeKey, mode: resolveBusinessMode(modeKey), timezone, loading, setMode };
}
