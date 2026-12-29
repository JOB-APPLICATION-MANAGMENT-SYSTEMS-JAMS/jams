"use strict";

const SHELL_CACHE = "jams-shell-v2";
const PUBLIC_CACHE = "jams-public-v1";
const APP_SHELL = ["/offline.html", "/pwa-icon-192.png", "/pwa-icon-512.png", "/jams-logo.png"];
const MAX_PUBLIC_ENTRIES = 60;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith("jams-shell-") && name !== SHELL_CACHE)
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function trimCache(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PUBLIC_ENTRIES)).map((key) => cache.delete(key)));
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const offlinePage = await caches.match("/offline.html");
        return offlinePage || new Response("Offline", { status: 503, statusText: "Service Unavailable" });
      })
    );
    return;
  }

  const isPublicPortfolio = url.pathname.startsWith("/api/proxy/higher-as/public/");
  if (!isPublicPortfolio) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(PUBLIC_CACHE);
      const cached = await cache.match(request);
      const isImage = url.pathname.includes("/images/");
      if (isImage && cached) return cached;

      try {
        const response = await fetch(request);
        const isPublicResponse = (response.headers.get("cache-control") || "").includes("public");
        if (response.ok && isPublicResponse && !request.headers.has("X-Use-Auth")) {
          await cache.put(request, response.clone());
          await trimCache(cache);
        }
        return response;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    })()
  );
});
