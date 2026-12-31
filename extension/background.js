/**
 * JAMS Autofill, background service worker.
 *
 * Owns the network and the session: pages and content scripts never see the
 * token. One fill is a short loop: read the page, ask the API for a plan, carry
 * it out, then look again for questions that only appeared because of an answer.
 *
 * Nothing here submits a form. The person reads it and presses Apply.
 */

const APIS = ["https://backend-v0-3aeu-omega.vercel.app/api/v1", "http://localhost:8000/api/v1"];
const MAX_PASSES = 4;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------- session */

async function settings() {
  const s = await chrome.storage.local.get(["apiBase", "token", "refreshToken", "email"]);
  return { apiBase: APIS.includes(s.apiBase) ? s.apiBase : APIS[0], token: s.token || "", refreshToken: s.refreshToken || "", email: s.email || "" };
}

/** True within a minute of expiry, or when the token cannot be read. */
function expiring(token) {
  try {
    const { exp } = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return !exp || exp - 60 <= Date.now() / 1000;
  } catch {
    return true;
  }
}

let refreshing = null;
/** Access tokens last minutes, the refresh token weeks: renew quietly, once at a time. */
function refreshSession() {
  refreshing ??= (async () => {
    const { apiBase, refreshToken } = await settings();
    if (!refreshToken) return false;
    try {
      const res = await fetch(`${apiBase}/auth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: refreshToken }) });
      const token = res.ok ? (await res.json())?.data : null;
      if (!token?.access_token) return false;
      await chrome.storage.local.set({ token: token.access_token, refreshToken: token.refresh_token || refreshToken });
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function api(path, { method = "GET", body, retried } = {}) {
  const { apiBase, token, refreshToken } = await settings();
  if (token && refreshToken && !retried && !path.startsWith("/auth/") && expiring(token)) await refreshSession();
  const { token: bearer } = await settings();
  const res = await fetch(`${apiBase}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && !retried && !path.startsWith("/auth/") && refreshToken && (await refreshSession())) return api(path, { method, body, retried: true });
  if (!res.ok) throw new Error(data?.message || data?.detail?.[0]?.msg || `Request failed (${res.status})`);
  return data?.data ?? data;
}

/* --------------------------------------------------------------- frames */

/** Inject into every frame we are allowed to read (application forms are often embedded). */
async function inject(tabId) {
  try {
    const done = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["content.js"] });
    return done.map((r) => r.frameId);
  } catch {
    const done = await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    return done.map((r) => r.frameId ?? 0);
  }
}

async function ask(tabId, frameId, type, payload = {}) {
  const res = await chrome.tabs.sendMessage(tabId, { type: `page:${type}`, ...payload }, { frameId });
  if (res?.error) throw new Error(res.error);
  return res;
}

const byFrame = (items) => {
  const out = new Map();
  for (const it of items) out.set(it.frameId, [...(out.get(it.frameId) ?? []), it]);
  return [...out];
};

/** The embedding page knows the company, the embedded form knows the rest. */
function mergeJob(jobs) {
  const out = {};
  for (const key of ["title", "company", "location", "url", "description", "salary_text", "source"]) {
    const v = jobs.map((j) => j?.[key]).filter(Boolean);
    if (v.length) out[key] = key === "description" ? v.sort((a, b) => b.length - a.length)[0] : v[0];
  }
  return out;
}

/* ----------------------------------------------------------------- fill */

const FILE_KIND = (key) => (key.startsWith("document.") ? key.slice(9) : null);

async function fillTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const host = new URL(tab.url).host;
  const items = [];
  const files = new Map();
  let job = {};
  const fileFor = (kind) => {
    if (!files.has(kind)) files.set(kind, api("/autofill/file", { method: "POST", body: { kind, host, job } }).catch(() => null));
    return files.get(kind);
  };

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const frames = await inject(tabId);
    const pages = (await Promise.all(frames.map((frameId) => ask(tabId, frameId, "collect").then((r) => ({ frameId, ...r }), () => null)))).filter(Boolean);
    if (!items.length) job = mergeJob(pages.sort((a, b) => Number(b.top) - Number(a.top)).map((p) => p.job));
    const fields = pages.flatMap((p) => p.fields.map((f) => ({ ...f, frameId: p.frameId }))).slice(0, 400);
    if (!fields.length) {
      // the form may still be loading; give it a moment before deciding there is none
      if (items.length || pass === MAX_PASSES - 1) break;
      await wait(700);
      continue;
    }

    const plan = await api("/autofill/plan", { method: "POST", body: { host, job, fields: fields.map((f) => ({ ...f, ref: undefined, frameId: undefined })) } });
    const entry = (index, extra) => {
      const f = fields[index];
      const it = { frameId: f.frameId, ref: f.ref, question: f.label || f.name || "Field", type: f.type, options: f.options, required: !!f.required, ...extra };
      items.push(it);
      return it;
    };
    const work = await Promise.all(
      plan.mappings.map(async (m) => {
        const it = entry(m.field_index, { value: m.value, reason: m.reason, status: m.review ? "review" : "ok", saveable: m.saveable });
        const kind = FILE_KIND(m.key);
        it.kind = kind ?? undefined;
        return { it, item: { ref: it.ref, value: m.value, candidates: m.candidates, option_indexes: m.option_indexes, review: m.review, file: kind ? await fileFor(kind) : undefined } };
      })
    );
    for (const q of plan.needs_you) entry(q.field_index, { value: "", reason: q.reason, status: "ask", saveable: true });
    for (const s of plan.skipped) entry(s.field_index, { value: "", reason: s.reason, status: "blank" });

    let changed = 0;
    for (const [frameId, list] of byFrame(work.map((w) => ({ ...w, frameId: w.it.frameId })))) {
      const { results } = await ask(tabId, frameId, "apply", { items: list.map((w) => w.item) }).catch(() => ({ results: [] }));
      for (const w of list) {
        const r = results.find((x) => x.ref === w.it.ref);
        if (r?.ok) {
          changed++;
          if (r.value) w.it.value = r.value;
        } else if (r?.value) w.it.status = "blank"; // it was answered by hand in the meantime
        else Object.assign(w.it, { status: w.it.required || w.it.status === "ok" ? "ask" : "blank", reason: "The page did not take this answer. Please set it yourself" });
      }
    }
    if (!changed) break;
    await wait(350); // follow-up questions render after an answer
  }

  // anything required that is still empty is the person's to see, whatever the reason
  const missing = [];
  for (const frameId of new Set(items.map((i) => i.frameId))) {
    const r = await ask(tabId, frameId, "audit").catch(() => ({ missing: [] }));
    missing.push(...r.missing.map((m) => ({ ...m, frameId })));
  }
  for (const m of missing) {
    const it = items.find((i) => i.frameId === m.frameId && i.ref === m.ref);
    if (it && it.status !== "ask") Object.assign(it, { status: "ask", value: "" });
    else if (!it && m.ref !== undefined) items.push({ frameId: m.frameId, ref: m.ref, question: m.label, status: "ask", reason: "Required, and still empty", required: true, value: "" });
  }
  for (const [frameId, list] of byFrame(items.filter((i) => i.status === "ask"))) await ask(tabId, frameId, "mark", { refs: list.map((i) => i.ref), tone: "ask" }).catch(() => null);

  const count = (s) => items.filter((i) => i.status === s).length;
  const summary = { filled: count("ok") + count("review"), review: count("review"), ask: count("ask"), blank: count("blank"), total: items.length };
  chrome.action?.setBadgeBackgroundColor?.({ color: "#ea580c", tabId });
  chrome.action?.setBadgeText?.({ text: summary.ask ? String(summary.ask) : "", tabId });
  if (items.length) {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["panel.js"] });
    await chrome.tabs.sendMessage(tabId, { type: "panel:show", items, job, host, summary }, { frameId: 0 });
  }
  return summary;
}

/* ---------------------------------------------------------- panel requests */

/** Set one field from the panel: an answered question or a corrected guess. */
async function setField(tabId, { frameId, ref, value, file }) {
  const { results } = await ask(tabId, frameId, "apply", { items: [{ ref, value, candidates: [value], force: true, review: false, file }] });
  return { ok: !!results[0]?.ok, value: results[0]?.value ?? "" };
}

/** Save what the form says now, so a correction typed into the page is what is kept. */
async function saveAnswers(tabId, { items, job, host }) {
  const answers = [];
  for (const [frameId, list] of byFrame(items)) {
    const { values } = await ask(tabId, frameId, "read", { refs: list.map((i) => i.ref) });
    for (const it of list) {
      const answer = (values.find((v) => v.ref === it.ref)?.value || it.value || "").trim();
      if (answer) answers.push({ question: it.question, answer, type: it.type, options: it.options });
    }
  }
  if (!answers.length) return { saved: 0 };
  return api("/autofill/answers", { method: "POST", body: { host, job, answers } });
}

const PANEL = {
  "panel:set": (tabId, msg) => setField(tabId, msg),
  "panel:focus": (tabId, msg) => ask(tabId, msg.frameId, "focus", { ref: msg.ref }),
  "panel:save": (tabId, msg) => saveAnswers(tabId, msg),
  "panel:track": (tabId) => capture(tabId, "create_draft"),
  "panel:close": async (tabId, msg) => {
    for (const [frameId, list] of byFrame(msg.items)) await ask(tabId, frameId, "mark", { refs: list.map((i) => i.ref), tone: null }).catch(() => null);
    chrome.action?.setBadgeText?.({ text: "", tabId });
    return {};
  },
  "panel:upload": async (tabId, msg) => {
    const { filename, content_base64, content_type, kind } = msg.file;
    const put = await setField(tabId, { ...msg, value: filename, file: { filename, content_base64, content_type } });
    await api("/autofill/documents", { method: "POST", body: { kind, filename, content_base64 } });
    return put;
  },
};

async function capture(tabId, action) {
  await inject(tabId);
  const page = await ask(tabId, 0, "page");
  const { url, ...rest } = page;
  return api("/capture", { method: "POST", body: { source: "extension", url, action, kind: "application", page: rest } });
}

/* ---------------------------------------------------------- popup requests */

const POPUP = {
  async "jams:status"() {
    const s = await settings();
    if (s.token && s.refreshToken && expiring(s.token)) await refreshSession();
    const { token, email, apiBase } = await settings();
    return { signedIn: !!token, email, apiBase };
  },
  async "jams:login"({ email, password, apiBase }) {
    if (!APIS.includes(apiBase)) throw new Error("Unknown server");
    await chrome.storage.local.set({ apiBase });
    const res = await api("/auth/login", { method: "POST", body: { email, password } });
    if (!res?.access_token) throw new Error("Sign in failed. Try again.");
    await chrome.storage.local.set({ token: res.access_token, refreshToken: res.refresh_token || "", email });
    return { email };
  },
  async "jams:logout"() {
    await chrome.storage.local.remove(["token", "refreshToken", "email"]);
    return {};
  },
  async "jams:profile"() {
    const [profile, docs] = await Promise.all([api("/profile"), api("/autofill/documents").catch(() => ({ items: [] }))]);
    const { links = {}, ...identity } = profile?.identity ?? {};
    const facts = Object.values({ ...identity, ...links }).filter((v) => typeof v !== "object" && String(v ?? "").trim()).length;
    return {
      name: identity.full_name || identity.name || "",
      email: identity.email || "",
      saved: facts + (profile?.experiences?.length ?? 0) + (profile?.education?.length ?? 0) + (profile?.skills?.length ?? 0),
      resume: docs.items.find((d) => d.kind === "resume" && d.is_default)?.filename ?? "",
    };
  },
  "jams:fill": ({ tabId }) => fillTab(tabId),
  "jams:capture": ({ tabId, action }) => capture(tabId, action),
};

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return;
  // a page-side script may only drive its own tab's panel, never the session
  const fromPage = !!sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(""));
  const run = fromPage ? PANEL[msg?.type] && (() => PANEL[msg.type](sender.tab.id, msg)) : POPUP[msg?.type] && (() => POPUP[msg.type](msg));
  if (!run) return;
  Promise.resolve()
    .then(run)
    .then((result) => respond({ ok: true, result }), (e) => respond({ ok: false, error: e?.message || String(e) }));
  return true;
});

chrome.commands?.onCommand.addListener(async (command, tab) => {
  if (command !== "fill-page" || !tab?.id) return;
  const { token } = await settings();
  if (!token) return void chrome.action.openPopup?.().catch(() => null);
  chrome.action.setBadgeText({ text: "…", tabId: tab.id });
  await fillTab(tab.id).catch(() => chrome.action.setBadgeText({ text: "!", tabId: tab.id }));
});
