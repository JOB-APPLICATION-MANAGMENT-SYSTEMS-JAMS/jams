"use strict";

/**
 * JAMS service worker: every screen that was opened, or saved in the background,
 * stays readable whatever the network does.
 *
 *   files  build output and images, never change under the same name: saved copy first
 *   pages  screens, by path: network first
 *   routes the router's own fragments of those screens: network first
 *   data   GET answers from the API, by address: network first
 *
 * "Network first" is patient for a few seconds only. After that the saved copy is
 * shown, the request carries on, and open tabs are told if the answer was different.
 * Private data is dropped on sign-out (see lib/saved.ts). Writes are never touched.
 */
const FILES = "jams-files-v3";
const PAGES = "jams-pages-v3";
const ROUTES = "jams-routes-v3";
const DATA = "jams-data-v3";
const LIMITS = { [FILES]: 600, [PAGES]: 80, [ROUTES]: 120, [DATA]: 300 };
const PATIENCE = 4000;
const SHORT_PATIENCE = 700;
const NOT_SAVED = "/offline.html";

let account = 0; // goes up when the saved copies are forgotten, so late answers are not stored for the next person
let slowUntil = 0; // after one timeout, stop making every other request wait as long

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(FILES)
      .then((cache) => cache.addAll([NOT_SAVED, "/pwa-icon-192.png", "/pwa-icon-512.png", "/jams-logo.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("jams-") && !(n in LIMITS)).map((n) => caches.delete(n)));
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })()
  );
});

async function save(name, key, response) {
  const cache = await caches.open(name);
  await cache.delete(key, { ignoreVary: true }); // re-adding moves it to the end, so the oldest are trimmed
  await cache.put(key, response);
  const keys = await cache.keys();
  if (keys.length > LIMITS[name]) await Promise.all(keys.slice(0, keys.length - LIMITS[name]).map((k) => cache.delete(k, { ignoreVary: true })));
}

const saved = (name, key) => caches.open(name).then((cache) => cache.match(key, { ignoreVary: true }));
const worthKeeping = (response) => response.ok && response.type === "basic" && !response.redirected && /json|text\//.test(response.headers.get("content-type") || "");

async function networkFirst(event, name, key, request, onLateAnswer) {
  const owner = account;
  const copy = await saved(name, key);
  let answered = false;
  const live = request().then(async (response) => {
    if (worthKeeping(response) && owner === account) {
      const fresh = response.clone();
      if (answered && onLateAnswer) {
        const [before, after] = await Promise.all([copy.clone().text(), response.clone().text()]);
        await save(name, key, fresh);
        if (before !== after) await onLateAnswer();
      } else event.waitUntil(save(name, key, fresh));
    }
    return response;
  });
  if (!copy) return live;

  event.waitUntil(live.catch(() => null));
  const patience = Date.now() < slowUntil ? SHORT_PATIENCE : PATIENCE;
  const first = await Promise.race([live.catch(() => null), wait(patience).then(() => "late")]);
  if (first && first !== "late" && first.status < 500) return first;
  if (first === "late") slowUntil = Date.now() + 30_000;
  answered = true;
  return copy.clone();
}

async function fileFirst(event) {
  const copy = await saved(FILES, event.request.url);
  if (copy) return copy;
  const response = await fetch(event.request);
  if (response.ok && response.type === "basic") event.waitUntil(save(FILES, event.request.url, response.clone()));
  return response;
}

async function screen(event, url) {
  // /dashboard only forwards to /discover, and a redirect cannot be saved
  if (url.pathname === "/dashboard") return Response.redirect(new URL("/discover", url), 302);
  try {
    return await networkFirst(event, PAGES, url.origin + url.pathname, async () => (await event.preloadResponse) || fetch(event.request));
  } catch {
    return (await saved(FILES, new URL(NOT_SAVED, url).href)) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || request.headers.has("range")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/_next/image" || /\.(?:png|jpe?g|svg|webp|ico|woff2)$/.test(url.pathname)) {
    return event.respondWith(fileFirst(event));
  }
  if (url.pathname.startsWith("/api/proxy/")) {
    // uploaded files are large and private: always from the server
    if (/\/(documents\/[^/]+\/content|attachments?)\b/.test(url.pathname)) return;
    const tellTab = async () => (await self.clients.get(event.clientId))?.postMessage({ type: "jams:newer-data" });
    return event.respondWith(networkFirst(event, DATA, url.href, () => fetch(request), tellTab));
  }
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") return event.respondWith(screen(event, url));
  // in-app navigation; if this has no saved copy the router loads the page itself, which does
  if (request.headers.get("RSC") === "1") event.respondWith(networkFirst(event, ROUTES, url.href, () => fetch(request)));
});

/* ------------------------------------------------ saving screens ahead of time */

/** A screen is only useful with its scripts, styles and fonts, so follow what it names. */
async function savePage(path) {
  const url = new URL(path, self.location.origin);
  const response = await fetch(url, { credentials: "same-origin" });
  if (!worthKeeping(response)) return;
  const html = await response.clone().text();
  await save(PAGES, url.origin + url.pathname, response);
  await saveFiles(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g));
}

async function saveFiles(paths) {
  for (const path of new Set(paths || [])) {
    const href = new URL(path, self.location.origin).href;
    if (await saved(FILES, href)) continue;
    const response = await fetch(href).catch(() => null);
    if (!response?.ok) continue;
    if (path.endsWith(".css")) {
      const css = await response.clone().text();
      await save(FILES, href, response);
      await saveFiles([...css.matchAll(/url\(["']?([^"')]+)/g)].map((m) => new URL(m[1], href)).filter((u) => u.origin === self.location.origin && u.pathname.startsWith("/_next/")).map((u) => u.pathname));
    } else await save(FILES, href, response);
  }
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "jams:forget") {
    account++;
    event.waitUntil(Promise.all([PAGES, ROUTES, DATA].map((n) => caches.delete(n))).then(() => event.ports[0]?.postMessage("done")));
    return;
  }
  if (event.data?.type !== "jams:save-pages" || !Array.isArray(event.data.paths)) return;
  event.waitUntil(
    (async () => {
      const owner = account;
      for (const path of event.data.paths.slice(0, 60)) if (owner === account) await savePage(String(path)).catch(() => null);
      event.ports[0]?.postMessage("done");
    })()
  );
});
