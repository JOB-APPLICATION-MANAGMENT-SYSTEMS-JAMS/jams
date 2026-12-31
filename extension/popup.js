/** JAMS Autofill popup: sign in once, then fill or save from any job page. */

const $ = (id) => document.getElementById(id);

function send(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (res) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!res?.ok) return reject(new Error(res?.error || "Something went wrong"));
      resolve(res.result);
    });
  });
}

/** Human-readable status: fade only runs when the text actually changes. */
let lastSaid = "";
function say(text, tone = "") {
  const el = $("result");
  const key = tone + "\n" + text;
  el.textContent = text;
  el.className = tone;
  if (text && key !== lastSaid) {
    el.classList.add("animate");
    lastSaid = key;
  } else if (!text) {
    lastSaid = "";
  }
}

/** Backend messages are already phrased for humans; pass anything else through. */
function friendly(e) {
  const m = e?.message || String(e);
  if (/failed to fetch|networkerror|load failed/i.test(m)) {
    return "Can't reach the JAMS backend. Check your connection and try again.";
  }
  if (/token expired|not authenticated|request failed \(401\)|refresh token/i.test(m)) {
    return "Your session ended. Sign in again.";
  }
  if (/unknown message/i.test(m)) {
    return "JAMS Autofill was updated. Reload it in chrome://extensions, then try again.";
  }
  if (/invalid email or password/i.test(m)) {
    return "That email and password don't match an account.";
  }
  return m;
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || "")) {
    throw new Error("Open a normal web page (a job posting) first.");
  }
  return tab;
}

/** Buttons show a busy label while a job runs - the fade has a job to do. */
function busy(on, label) {
  for (const id of ["fill", "capture", "login", "logout", "edit"]) {
    const el = $(id);
    if (el) el.disabled = on;
  }
  const btn = $("fill");
  if (btn) btn.querySelector(".btn-label").textContent = on && label ? label : "Fill this page";
}

let apiBase = "";
/** The web app on the same backend - auth deep-links land back where you were. */
function webBase() {
  return apiBase.includes("localhost") ? "http://localhost:3000" : "https://frontend-v0-lilac.vercel.app";
}
/** Where "Edit" opens: saved answers, files and details. */
function profileUrl() {
  return `${webBase()}/autofill`;
}

/* password reveal + signup link - delegated so they register even if the DOM
   rearranges, and can never break the handlers registered after them */
document.addEventListener("click", (e) => {
  const t = e.target;
  if (!(t instanceof Element)) return;
  const peekBtn = t.closest("#peek");
  if (peekBtn) {
    e.preventDefault();
    const input = $("password");
    if (!input) return;
    const showing = input.type === "password";
    input.type = showing ? "text" : "password";
    peekBtn.classList.toggle("showing", showing);
    peekBtn.setAttribute("aria-pressed", String(showing));
    const label = showing ? "Hide password" : "Show password";
    peekBtn.setAttribute("aria-label", label);
    peekBtn.title = label;
    input.focus({ preventScroll: true });
    return;
  }
  if (t.closest("#signup")) {
    e.preventDefault();
    chrome.tabs.create({ url: `${webBase()}/auth/signup` });
  }
});

/** Profile card: who autofill answers as, and how much is saved. */
async function loadProfile() {
  try {
    const p = await send({ type: "jams:profile" });
    const name = p.name || "";
    $("pname").textContent = name || p.email || "Your profile";
    $("pmeta").textContent = `${p.saved} detail${p.saved === 1 ? "" : "s"} saved`;
    $("presume").textContent = p.resume ? `CV: ${p.resume}` : "No CV uploaded yet. Press Edit to add one.";
    $("avatar").textContent = (name || p.email || "?").trim().charAt(0).toUpperCase() || "?";
  } catch (e) {
    // degrade gracefully: keep WHO on the card, then recover or explain
    const who = $("who").textContent || localStorage.getItem("lastEmail") || "";
    $("avatar").textContent = "?";
    $("pname").textContent = who || "Your profile";
    $("pmeta").textContent = "Details not loaded";
    if (isSessionError(e)) return recoverSession();
    say(friendly(e), "err");
  }
}

/* ---- session recovery: a dead token returns to sign-in, not a dead card ---- */
function isSessionError(e) {
  return /session (expired|ended)|request failed \(401\)|refresh token|not authenticated|token expired/i.test(e?.message || "");
}

async function recoverSession() {
  const remembered = $("who").textContent || $("email").value || localStorage.getItem("lastEmail") || "";
  try {
    await send({ type: "jams:logout" });
  } catch {
    /* already out */
  }
  await refresh(); // sign-in pane, server and email prefilled
  if (remembered && !$("email").value) $("email").value = remembered;
  say("Your session ended. Sign in again.", "err");
}

async function refresh() {
  const s = await send({ type: "jams:status" });
  apiBase = s.apiBase || "";
  $("signin").hidden = s.signedIn;
  $("app").hidden = !s.signedIn;
  $("who").textContent = s.signedIn ? s.email : "";
  $("where").textContent = s.apiBase.includes("localhost") ? "This computer" : "";
  if (!s.signedIn) {
    $("api").value = s.apiBase;
      // prefill who was signed in before, so an expired session is one field to type
    if (!$("email").value) $("email").value = s.email || localStorage.getItem("lastEmail") || "";
    if (!localStorage.getItem("seen")) {
      say("Sign in with your JAMS account to fill forms.");
    }
  } else {
    loadProfile();
  }
}

$("signin").addEventListener("submit", async (e) => {
  e.preventDefault(); // Enter in any field signs in
  const email = $("email").value.trim();
  const password = $("password").value;
  if (!email || !password) return say("Enter your email and password.", "err");
  busy(true);
  say("Signing in…", "busy");
  try {
    await send({ type: "jams:login", email, password, apiBase: $("api").value });
    localStorage.setItem("seen", "1");
    localStorage.setItem("lastEmail", email);
    $("password").value = "";
    say("");
    await refresh();
  } catch (e2) {
    say(friendly(e2), "err");
  } finally {
    busy(false);
  }
});

$("edit").addEventListener("click", () => {
  // the profile master form is the single place details are added
  chrome.tabs.create({ url: profileUrl() });
});

$("fill").addEventListener("click", async () => {
  busy(true, "Filling…");
  say("Reading the form and choosing answers…", "busy");
  try {
    const tab = await activeTab();
    const r = await send({ type: "jams:fill", tabId: tab.id });
    if (!r.total) return say("There is no empty form on this page. Open the application form first.", "err");
    say(`Filled ${r.filled} of ${r.total} fields. The panel on the page shows what to check.`, "ok");
    setTimeout(() => window.close(), 1200); // the panel has the details, get out of its way
  } catch (e) {
    if (isSessionError(e)) await recoverSession();
    else say(friendly(e), "err");
  } finally {
    busy(false);
  }
});

$("capture").addEventListener("click", async () => {
  busy(true, "Saving…");
  say("Saving this page to JAMS…", "busy");
  try {
    const tab = await activeTab();
    const action = $("draft").checked ? "create_draft" : "log_only";
    const r = await send({ type: "jams:capture", tabId: tab.id, action });
    say(`${r?.application_id ? "Saved, and added to your tracker." : "Saved to JAMS."}${typeof r?.score === "number" ? ` Match score ${r.score}.` : ""}`, "ok");
  } catch (e) {
    if (isSessionError(e)) await recoverSession();
    else say(friendly(e), "err");
  } finally {
    busy(false);
  }
});

$("logout").addEventListener("click", async () => {
  await send({ type: "jams:logout" });
  say("");
  await refresh();
});

refresh().catch((e) => say(friendly(e), "err"));
