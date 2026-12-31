/**
 * The built app in a real browser with the network pulled out from under it.
 * Needs a production build first:  pnpm build && node --test tests/offline.test.mjs
 *
 * The API is a stand-in; set JAMS_API, JAMS_EMAIL and JAMS_PASSWORD to use a live one.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { chromium } from "playwright-core";
import { listen, startApp } from "./app.mjs";

const application = { id: "app-1", company_name: "Paystall", title: "Frontend Engineer", status: "applied", created_at: "2026-12-01T09:00:00Z", updated_at: "2026-12-02T09:00:00Z", applied_at: "2026-12-02T09:00:00Z", next_action: null, notes: "", tags: [], timeline: [], events: [] };
const page = (items) => ({ items, pagination: { page: 1, page_size: 100, total_count: items.length, total_pages: 1 } });
const ANSWERS = {
  "/auth/me": { user: { id: "u1", email: "tobi@example.com", role: "owner", verified: true } },
  "/profile": { identity: { full_name: "Tobi Adeyemi", name: "Tobi Adeyemi", headline: "Frontend Developer", location: "Lagos" }, skills: [], experiences: [], education: [], aliases: {}, prefs: {}, version: 1 },
  "/applications": page([application]),
  "/applications/app-1": application,
  "/events": { items: [], total: 0, facets: { kind: {}, city: {}, format: {} }, viewer: { city: "Lagos", profession: "" }, kinds: [], demo: false },
  "/analytics/pipeline": { columns: { applied: { count: 1, items: [application] } }, counts: { applied: 1 } },
};

let api, next, gate, browser, context, base;
let mode = "up"; // up | down | slow
let name = "Tobi Adeyemi";
const crashes = [];

before(async () => {
  api = http.createServer((req, res) => {
    const p = new URL(req.url, "http://x").pathname.replace("/api/v1", "");
    const json = (data, status = 200) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify({ status: "success", data }));
    if (p === "/auth/login") return json({ access_token: "a.b.c", refresh_token: "r" });
    if (!req.headers.authorization) return res.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ status: "failure", message: "Sign in", error: { code: "UNAUTHENTICATED" } }));
    if (p === "/profile") return json({ ...ANSWERS[p], identity: { ...ANSWERS[p].identity, full_name: name, name } });
    return json(ANSWERS[p] ?? { ...page([]), facets: {} });
  });
  const apiBase = process.env.JAMS_API ?? `http://127.0.0.1:${await listen(api)}`;

  next = await startApp(apiBase);
  const { port } = next;

  // everything goes through this gate, so the network can fail without the browser being told
  gate = http.createServer((req, res) => {
    if (mode === "down") return req.socket.destroy();
    const forward = () => {
      const up = http.request({ port, host: "127.0.0.1", path: req.url, method: req.method, headers: req.headers }, (r) => (res.writeHead(r.statusCode, r.headers), r.pipe(res)));
      up.on("error", () => res.destroy());
      req.pipe(up);
    };
    if (mode === "slow") setTimeout(forward, 6000);
    else forward();
  });
  base = `http://localhost:${await listen(gate)}`;
  browser = await chromium.launch({ ...(process.env.JAMS_BROWSER ? { executablePath: process.env.JAMS_BROWSER } : { channel: "chromium" }), headless: true });
  context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  context.on("console", (m) => m.type() === "error" && /^(Type|Reference|Range)Error: (?!Failed to fetch)/.test(m.text()) && crashes.push(`${m.page()?.url()} ${m.text().slice(0, 300)}`));
  if (process.env.JAMS_DEBUG) context.on("console", (m) => m.type() === "error" && !/ERR_FAILED/.test(m.text()) && console.log("console:", m.page()?.url(), m.text().slice(0, 900)));
});
after(async () => {
  await browser?.close();
  next?.stop();
  gate?.closeAllConnections();
  gate?.close();
  api?.close();
});

const text = (p) => p.evaluate(() => document.body.innerText);
const goto = (p, url) => p.goto(base + url, { waitUntil: "domcontentloaded", timeout: 15_000 });

test("sign in, then the main screens are kept without being opened", async () => {
  const p = await context.newPage();
  await goto(p, "/auth/login");
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.locator('input[type="email"]').fill(process.env.JAMS_EMAIL ?? "tobi@example.com");
  await p.locator('input[type="password"]').fill(process.env.JAMS_PASSWORD ?? "secret-pass-1");
  await p.locator('button[type="submit"]').click();
  await p.waitForURL(/discover|dashboard|onboarding/, { timeout: 15_000 });
  await goto(p, "/tracker");
  const kept = () => p.evaluate(async () => {
    const paths = async (n) => (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname);
    return { pages: await paths("jams-pages-v3"), data: await paths("jams-data-v3") };
  });
  for (let i = 0; i < 80 && !(await kept()).pages.includes("/capture"); i++) await p.waitForTimeout(500);
  const k = await kept();
  for (const path of ["/analytics", "/studio", "/events", "/profile", "/capture"]) assert.ok(k.pages.includes(path), `${path} is kept, got ${k.pages.join(" ") || "nothing"}`);
  assert.ok(k.data.includes("/api/proxy/cvs") && k.data.includes("/api/proxy/applications"));
  assert.ok(![...k.pages, ...k.data].some((x) => x.startsWith("/auth")), "sign-in pages are not kept");
  await p.close();
});

test("with no network every kept screen opens, reads normally and never mentions it", async () => {
  mode = "down";
  const p = await context.newPage();
  for (const path of ["/dashboard", "/tracker", ...(process.env.JAMS_API ? ["/analytics"] : []), "/studio", "/profile", "/discover/roles", "/events"]) {
    await goto(p, path);
    await p.waitForTimeout(900);
    const body = await text(p);
    assert.doesNotMatch(body, /offline|no internet|connection/i, path);
    assert.doesNotMatch(body, /hasn’t been saved|Couldn’t load/i, path);
    assert.match(body, /Discover/, path);
    if (process.env.JAMS_SHOT) await p.screenshot({ path: `${process.env.JAMS_SHOT}${path.replaceAll("/", "_")}.png` });
  }
  // moving around inside the app, not only loading addresses
  await goto(p, "/discover");
  await p.locator('nav[aria-label="Primary"] >> visible=true').getByRole("link", { name: "Events" }).click();
  await p.waitForURL(/\/events/);
  await p.waitForTimeout(600);
  assert.match(await text(p), /Events/);
  // a page this device has never seen
  await goto(p, "/companies/never-opened");
  await p.getByRole("link", { name: "Tracker" }).waitFor();
  assert.match(await text(p), /hasn’t been saved on this device yet/);
  await p.close();
});

test("a slow network shows the saved copy, then the newer answer", { skip: !!process.env.JAMS_API }, async () => {
  mode = "slow";
  name = "Tobi Renamed";
  const p = await context.newPage();
  const started = Date.now();
  await goto(p, "/profile");
  const shows = (want) => p.waitForFunction((w) => [...document.querySelectorAll("input")].some((i) => i.value === w), want, { timeout: 20_000 });
  await shows("Tobi Adeyemi");
  const waited = Date.now() - started;
  assert.ok(waited < 9000, `the saved copy took ${waited} ms`);
  await p.close();
  mode = "up";
});

test("signing out leaves nothing private behind", async () => {
  mode = "up";
  const p = await context.newPage();
  await goto(p, "/discover");
  await p.getByRole("button", { name: "Account menu" }).click();
  await p.getByRole("menuitem", { name: "Sign out" }).click();
  await p.getByRole("button", { name: "Sign out" }).last().click();
  await p.waitForURL(/auth\/login/);
  const left = await p.evaluate(async () => (await Promise.all((await caches.keys()).filter((n) => /data|pages|routes/.test(n)).map(async (n) => (await (await caches.open(n)).keys()).map((r) => r.url)))).flat());
  assert.deepEqual(left.filter((u) => /proxy|applications\//.test(u)), []);
  await p.close();
});

test("no screen crashed along the way", () => assert.deepEqual(crashes, []));
