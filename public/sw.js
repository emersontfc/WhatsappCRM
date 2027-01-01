const CACHE_NAME = "agentx-pwa-v5";
const SHARE_CACHE_NAME = "agentx-share-target-v1";
const SHARE_MEDIA_KEY = "/__agentx_shared_media__";
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/agentx-mark-v2.svg",
  "/agentx-touch-v2.png",
  "/pwa-192.png",
  "/pwa-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => undefined))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== SHARE_CACHE_NAME)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("push", (event) => {
  let payload = { title: "AgentX", body: "Tens uma nova atualização.", url: "/dashboard" };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        url: parsed.url || payload.url,
      };
    }
  } catch {
    if (event.data) payload.body = event.data.text() || payload.body;
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/pwa-192.png",
      badge: "/pwa-192.png",
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client) client.navigate(targetUrl).catch(() => undefined);
          return;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Handle Web Share Target POST /share (images, videos, text)
  if (request.method === "POST" && url.origin === self.location.origin && url.pathname === "/share") {
    event.respondWith((async () => {
      try {
        const formData = await request.formData();
        const title = String(formData.get("title") || "");
        const text = String(formData.get("text") || "");
        const linkUrl = String(formData.get("url") || "");
        const files = formData.getAll("media").filter((item) => item && typeof item !== "string");
        let hasMedia = "0";
        if (files.length > 0) {
          const file = files[0];
          const cache = await caches.open(SHARE_CACHE_NAME);
          const headers = new Headers({
            "Content-Type": file.type || "application/octet-stream",
            "X-AgentX-File-Name": encodeURIComponent(file.name || "ficheiro"),
          });
          await cache.put(SHARE_MEDIA_KEY, new Response(file, { headers }));
          hasMedia = "1";
        }
        const redirect = new URL("/share", url.origin);
        if (title) redirect.searchParams.set("title", title);
        if (text) redirect.searchParams.set("text", text);
        if (linkUrl) redirect.searchParams.set("url", linkUrl);
        if (hasMedia === "1") redirect.searchParams.set("hasMedia", "1");
        return Response.redirect(redirect.toString(), 303);
      } catch {
        return Response.redirect(new URL("/share", url.origin).toString(), 303);
      }
    })());
    return;
  }

  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/uploads/")) return;

  // SPA navigation: network-first, fallback to cached app shell when offline
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/", copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match("/").then((cached) => cached || Response.error()))
    );
    return;
  }

  // Hashed Vite assets & static icons: cache-first for fast offline opening
  const isStaticAsset =
    url.pathname.startsWith("/assets/") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".woff2") ||
    url.pathname.endsWith(".webmanifest");

  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      });
    })
  );
});
