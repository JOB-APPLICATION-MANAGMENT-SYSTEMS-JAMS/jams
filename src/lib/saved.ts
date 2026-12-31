/**
 * What this device keeps so JAMS stays readable on a bad connection. The service
 * worker (public/sw.js) does the storing; this decides what is worth having before
 * it is asked for, and forgets everything private when the account changes.
 */
const STAMP = "jams.saved-at";
const EVERY = 6 * 60 * 60 * 1000;

const PAGES = ["/discover", "/tracker", "/discover/roles", "/studio", "/hirers", "/higher-as", "/higher-as/me", "/events", "/analytics", "/profile", "/autofill", "/companies", "/outreach", "/inbox-sync", "/streaks", "/settings", "/capture"];

/** The first request each of those pages makes. Addresses must match theirs exactly. */
const DATA = [
  "/profile", "/auth/me", "/analytics/pipeline", "/applications?page=1&page_size=100&sort=recent", "/jobs/search?page=1&page_size=12", "/jobs/sources", "/events", "/cvs", "/templates?kind=cv", "/streaks/today",
  "/analytics/summary?period=week", "/analytics/timeseries?metric=applied&bucket=day", "/analytics/timeseries?metric=replied&bucket=day", "/analytics/heatmap", "/analytics/breakdown?by=source", "/analytics/time-to-reply",
  "/hirers/jobs", "/higher-as/feed", "/higher-as/me", "/people", "/profile/completeness", "/autofill/schema", "/autofill/documents", "/autofill/answers", "/companies", "/applications?page_size=200", "/templates?kind=email", "/outreach", "/outreach/cadence",
  "/inbox/threads", "/mailboxes", "/streaks/badges", "/streaks/history?days=120", "/sources",
];

/** The worker once it controls this tab: until then, what is fetched here is not kept. */
async function controllingWorker(): Promise<ServiceWorker | null> {
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
  return new Promise((resolve) => {
    const done = () => resolve(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", done, { once: true });
    setTimeout(done, 60_000);
  });
}

/** Ask the worker to keep these screens, and wait until it has. */
const savePages = (worker: ServiceWorker, paths: string[]): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => resolve();
    worker.postMessage({ type: "jams:save-pages", paths }, [port2]);
  });

type Listed = { data?: { items?: { id?: string }[] } };

/** Save the main screens and the newest records quietly, a few times a day at most. */
export async function saveForLater(): Promise<void> {
  if (!("serviceWorker" in navigator) || Date.now() - Number(localStorage.getItem(STAMP) ?? 0) < EVERY) return;
  const link = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!navigator.onLine || link?.saveData || /2g/.test(link?.effectiveType ?? "")) return;
  const worker = await controllingWorker();
  if (!worker) return;

  const screens = savePages(worker, PAGES);
  const ids: Record<string, string[]> = {};
  const queue = [...DATA];
  let signedOut = false;
  const next = async (): Promise<void> => {
    const path = queue.shift();
    if (!path) return;
    const res = await fetch(`/api/proxy${path}`, { headers: { "X-Use-Auth": "true" } }).catch(() => null);
    if (res?.status === 401) {
      signedOut = true;
      return void queue.splice(0);
    }
    if (res?.ok && (path.startsWith("/applications?page=1") || path === "/cvs")) {
      const items = ((await res.json().catch(() => null)) as Listed | null)?.data?.items ?? [];
      const kind = path === "/cvs" ? "cvs" : "applications";
      ids[kind] = items.map((i) => String(i.id ?? "")).filter(Boolean).slice(0, kind === "cvs" ? 5 : 10);
      queue.push(...ids[kind].map((id) => `/${kind}/${id}`));
    }
    return next();
  };
  await Promise.all([next(), next()]);
  await screens;
  await savePages(worker, [...(ids.applications ?? []).map((id) => `/applications/${id}`), ...(ids.cvs ?? []).map((id) => `/studio/cvs/${id}`)]);
  // only now: a tab closed halfway through starts again next time
  if (!signedOut) localStorage.setItem(STAMP, String(Date.now()));
}

/** Signed out, signed in as someone else, or the session died: nothing private stays behind. */
export async function forgetSaved(): Promise<void> {
  try {
    localStorage.removeItem(STAMP);
    const worker = navigator.serviceWorker?.controller;
    if (worker) {
      // the worker does it, so an answer still on its way is dropped too
      await new Promise<void>((resolve) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => resolve();
        setTimeout(resolve, 1500);
        worker.postMessage({ type: "jams:forget" }, [port2]);
      });
    }
    const names = await caches.keys();
    await Promise.all(names.filter((n) => /^jams-(data|pages|routes)-/.test(n)).map((n) => caches.delete(n)));
  } catch {
    /* storage is unavailable in some private windows, where nothing was saved either */
  }
}
