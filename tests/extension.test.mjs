/**
 * The real extension in a real browser, against a page built from the awkward
 * parts of real application forms.
 *
 *   node --test tests/extension.test.mjs
 *   JAMS_API=http://localhost:8000 JAMS_EMAIL=… JAMS_PASSWORD=… node --test tests/extension.test.mjs
 *
 * By default the API is a stand-in so this runs anywhere. With JAMS_API it fills
 * from a live backend instead.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const live = process.env.JAMS_API;
const calls = { plan: [], answers: [], documents: [] };
const PDF = Buffer.from("%PDF-1.4 test").toString("base64");

/** Just enough of the planner to exercise the browser side. */
const RULES = [
  [/first name/i, "Tobi"], [/^email/i, "tobi@example.com"], [/phone/i, "+2348012345678"], [/country/i, "Nigeria"], [/school/i, "University of Lagos"],
  [/location/i, "Lagos, Nigeria"], [/authorized/i, "Yes"], [/relocate/i, "Yes", "guess"], [/veteran/i, "I am not a protected veteran", "guess"],
  [/which of these/i, ["React", "TypeScript"]], [/why do you want/i, "Because I use the product.", "written"], [/notice/i, "Immediately", "guess"], [/salary/i, "Negotiable", "guess"], [/privacy/i, "Yes", "guess"],
];
function planFor({ fields }) {
  const out = { mappings: [], needs_you: [], skipped: [] };
  fields.forEach((f, field_index) => {
    const base = { field_index, question: f.label, intent: null };
    if (f.type === "file") {
      const kind = /cover/i.test(f.label) ? "cover_letter" : "resume";
      return out.mappings.push({ ...base, key: `document.${kind}`, value: `${kind}.pdf`, candidates: [], option_indexes: [], confidence: 1, method: "document", reason: "Your saved file", review: false, saveable: false });
    }
    const rule = RULES.find(([re]) => re.test(f.label));
    if (!rule) return (f.required ? out.needs_you : out.skipped).push({ ...base, field: f.label, reason: f.required ? "Only you can answer this" : "Optional", required: !!f.required });
    const values = [rule[1]].flat();
    const option_indexes = f.options ? values.map((v) => f.options.indexOf(v)).filter((i) => i >= 0) : [];
    out.mappings.push({ ...base, key: "x", value: values.join(", "), candidates: values, option_indexes, confidence: rule[2] ? 0.6 : 0.95, method: rule[2] ?? "profile", reason: "test", review: !!rule[2], saveable: !!rule[2] });
  });
  return out;
}

let server, context, worker, base, dir;
const send = (res, data, status = 200) => res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ status: "success", data }));

before(async () => {
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let raw = "";
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    if (url.pathname === "/embedded") return res.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><title>Careers</title><h1>Join us</h1><iframe src="http://127.0.0.1:${server.address().port}/form" width="800" height="1600"></iframe>`);
    if (url.pathname === "/form") return res.writeHead(200, { "Content-Type": "text/html" }).end(fs.readFileSync(path.join(here, "fixtures/application.html")));
    if (url.pathname.endsWith("/autofill/plan")) return calls.plan.push(body), send(res, planFor(body));
    if (url.pathname.endsWith("/autofill/file")) return send(res, { filename: `${body.kind}.pdf`, content_type: "application/pdf", content_base64: PDF, source: "saved" });
    if (url.pathname.endsWith("/autofill/answers")) return calls.answers.push(body), send(res, { saved: body.answers.length, answers: body.answers.length, profile: 0 }, 201);
    res.writeHead(404).end("{}");
  });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  base = `http://localhost:${port}`;

  // a copy with this machine's test hosts allowed and the panel readable
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "jams-ext-"));
  const ext = path.join(dir, "ext");
  fs.cpSync(path.join(here, "../extension"), ext, { recursive: true });
  const edit = (file, fn) => fs.writeFileSync(path.join(ext, file), fn(fs.readFileSync(path.join(ext, file), "utf8")));
  edit("manifest.json", (s) => JSON.stringify({ ...JSON.parse(s), host_permissions: ["http://localhost/*", "http://127.0.0.1/*"] }));
  edit("background.js", (s) => s.replace("http://localhost:8000/api/v1", `${live ?? base}/api/v1`));
  edit("panel.js", (s) => s.replace('mode: "closed"', 'mode: "open"'));

  context = await chromium.launchPersistentContext(path.join(dir, "profile"), {
    // JAMS_BROWSER points at any Chromium already on the machine
    ...(process.env.JAMS_BROWSER ? { executablePath: process.env.JAMS_BROWSER } : { channel: "chromium" }),
    headless: true,
    viewport: { width: 1280, height: 900 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  let session = { token: `x.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString("base64")}.x`, refreshToken: "" };
  if (live) {
    const r = await fetch(`${live}/api/v1/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: process.env.JAMS_EMAIL, password: process.env.JAMS_PASSWORD }) });
    session = { token: (await r.json()).data.access_token, refreshToken: "" };
  }
  await worker.evaluate((s) => chrome.storage.local.set(s), { ...session, apiBase: `${live ?? base}/api/v1`, email: "t@example.com" });
});
after(async () => {
  await context?.close();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

const fill = async (page) => {
  await page.bringToFront();
  return worker.evaluate(async (url) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
    return globalThis.fillTab ? fillTab(tab.id) : null;
  }, page.url());
};

test("one click fills the whole form and never submits it", async () => {
  const page = await context.newPage();
  await page.goto(`${base}/form`);
  const summary = await fill(page);
  const s = await page.evaluate(() => {
    const v = (q) => document.querySelector(q)?.value;
    const checked = (n) => [...document.querySelectorAll(`[name="${n}"]`)].map((r) => r.checked);
    return {
      first: v("#fn"), email: v("#em"), phone: v("#ph"), trap: v("#hp"), password: v("#pw"), search: v("nav input"), newsletter: v("#nl"), country: v("#country"),
      school: document.querySelector("#school .select__value").textContent, location: window.pickedLocation, cv: document.querySelector("#cv").files[0]?.name, letter: document.querySelector("#cl").files[0]?.name,
      auth: checked("auth"), follow: v("#np"), relocate: document.querySelector('#relocate [aria-pressed="true"]')?.textContent, veteran: document.querySelector('[role="radio"][aria-checked="true"]')?.textContent,
      tools: checked("tools"), why: v("#why"), gender: checked("gender"), salary: document.querySelector("x-notice").shadowRoot.querySelector("input").value,
      terms: document.querySelector("#terms").checked, news: document.querySelector("#news").checked, submits: window.submits, url: location.pathname,
    };
  });
  if (process.env.JAMS_SHOT) await page.screenshot({ path: process.env.JAMS_SHOT, fullPage: false });
  if (live) console.log(JSON.stringify({ summary, s }, null, 1));
  assert.equal(s.email, "typed-by-hand@example.com", "what the person typed is kept");
  assert.equal(s.trap, "", "bot traps stay empty");
  assert.equal(s.password, "");
  assert.equal(s.search, "");
  assert.equal(s.newsletter, "");
  assert.equal(s.submits, 0, "nothing was submitted");
  assert.equal(s.url, "/form");
  assert.ok(s.first && s.phone && s.why);
  assert.equal(s.country, "Nigeria");
  assert.equal(s.school, "University of Lagos");
  assert.equal(s.location, "Lagos, Nigeria");
  assert.ok(/\.pdf$/.test(s.cv) && /\.pdf$/.test(s.letter));
  assert.deepEqual(s.auth, [true, false]);
  assert.ok(s.follow, "the question that appeared afterwards is filled too");
  assert.equal(s.relocate, "Yes");
  assert.equal(s.veteran, "I am not a protected veteran");
  assert.deepEqual(s.tools, [true, false, true]);
  assert.equal(s.salary, "Negotiable", "fields inside web components are reached");
  assert.equal(s.terms, true);
  assert.equal(s.news, false);
  assert.deepEqual(s.gender, [false, false]);
  assert.equal(summary.ask, 1);

  if (!live) {
    const first = calls.plan[0];
    assert.equal(first.job.company, "Acme");
    assert.equal(first.job.location, "Lagos, NG");
    assert.ok(!JSON.stringify(calls.plan).includes("password"), "secret fields are never sent anywhere");
    assert.ok(first.fields.find((f) => /school/i.test(f.label)).options.includes("Covenant University"), "custom dropdowns send their real choices");
  }
  await page.close();
});

test("the panel fills what only the person knows, then saves approved answers", { skip: !!live }, async () => {
  const page = await context.newPage();
  await page.goto(`${base}/form`);
  await fill(page);
  const panel = page.locator("jams-panel");
  await panel.getByText("Needs you").waitFor();
  await panel.getByLabel("Gender *", { exact: true }).selectOption("Female");
  await page.waitForFunction(() => document.querySelectorAll('[name="gender"]')[1].checked);
  // a guess corrected on the page itself is saved as corrected
  await page.locator("#np").selectOption("1 month");
  calls.answers.length = 0;
  await panel.getByRole("button", { name: "Yes, save them" }).click();
  await panel.getByText(/^Saved \d+ answers/).waitFor();
  const saved = Object.fromEntries(calls.answers[0].answers.map((a) => [a.question, a.answer]));
  assert.equal(saved["Gender *"], "Female");
  assert.equal(saved["Notice period *"], "1 month");
  assert.equal(saved["Veteran status"], "I am not a protected veteran");
  assert.ok(!("First name *" in saved), "facts already in the profile are not saved again");
  assert.equal(await page.evaluate(() => window.submits), 0);
  await panel.getByRole("button", { name: "Close" }).click();
  assert.equal(await page.locator("jams-panel").count(), 0);
  await page.close();
});

test("a form embedded from another site is filled", { skip: !!live }, async () => {
  const page = await context.newPage();
  await page.goto(`${base}/embedded`);
  const frame = page.frames().find((f) => f.url().includes("127.0.0.1"));
  await frame.waitForSelector("#fn");
  const summary = await fill(page);
  assert.ok(summary.filled > 10);
  assert.equal(await frame.evaluate(() => document.querySelector("#fn").value), "Tobi");
  await page.close();
});

test("a second fill leaves finished answers alone", { skip: !!live }, async () => {
  const page = await context.newPage();
  await page.goto(`${base}/form`);
  await fill(page);
  await page.locator("#why").fill("My own words");
  await fill(page);
  assert.equal(await page.locator("#why").inputValue(), "My own words");
  assert.equal(await page.evaluate(() => window.submits), 0);
  await page.close();
});
