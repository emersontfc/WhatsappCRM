/**
 * Safely updates the installed PWA app icon badge (Android, Windows, macOS).
 * Silently no-ops on browsers that do not support the Badging API.
 */
export async function updateAppBadge(count: number): Promise<void> {
  try {
    if (typeof navigator === "undefined") return;
    const nav = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    if (safeCount > 0 && typeof nav.setAppBadge === "function") {
      await nav.setAppBadge(safeCount);
    } else if (typeof nav.clearAppBadge === "function") {
      await nav.clearAppBadge();
    }
  } catch {
    // ignore unsupported/blocked badge calls
  }
}
