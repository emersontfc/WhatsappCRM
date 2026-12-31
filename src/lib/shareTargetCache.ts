export const SHARE_CACHE_NAME = "agentx-share-target-v1";
export const SHARE_MEDIA_KEY = "/__agentx_shared_media__";

export interface SharedMediaItem {
  blob: Blob;
  name: string;
  type: string;
}

export async function readSharedMedia(): Promise<SharedMediaItem | null> {
  try {
    if (typeof caches === "undefined") return null;
    const cache = await caches.open(SHARE_CACHE_NAME);
    const response = await cache.match(SHARE_MEDIA_KEY);
    if (!response) return null;
    const blob = await response.blob();
    const rawName = response.headers.get("X-AgentX-File-Name") || "ficheiro";
    const name = decodeURIComponent(rawName);
    const type = response.headers.get("Content-Type") || blob.type || "application/octet-stream";
    return { blob, name, type };
  } catch {
    return null;
  }
}

export async function clearSharedMedia(): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    const cache = await caches.open(SHARE_CACHE_NAME);
    await cache.delete(SHARE_MEDIA_KEY);
  } catch {
    // ignore
  }
}
