/**
 * JAMS Autofill, the review panel shown on the page after a fill.
 *
 * It answers three questions in order: what still needs you, what was guessed,
 * and whether those answers should be remembered. It lives in its own shadow
 * root so the site's styles cannot reach it, and it has no submit button: the
 * site's own Apply button is the only one that sends anything.
 */
(() => {
  if (window.__jamsPanel) return;
  window.__jamsPanel = true;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel { --bg: #fcfbf9; --fg: #211812; --muted: #756b63; --line: #e7e2dc; --card: #f6f3ef; --accent: #d9500b; --on: #fffaf5; --ok: #0b7f60; --warn: #9a5f06; --bad: #b93232;
      position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 372px; max-width: calc(100vw - 24px); max-height: min(680px, calc(100vh - 32px)); display: flex; flex-direction: column;
      background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 18px 48px rgba(33, 24, 18, .24); font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; overflow: hidden; }
    @media (prefers-color-scheme: dark) { .panel { --bg: #1d1a18; --fg: #f2efec; --muted: #a89f98; --line: #3a3531; --card: #26221f; --accent: #f08237; --on: #241609; --ok: #50c8a5; --warn: #e0ab52; --bad: #ec8080; } }
    header { display: flex; align-items: flex-start; gap: 10px; padding: 14px 14px 12px; border-bottom: 1px solid var(--line); }
    header div { flex: 1; min-width: 0; }
    h2 { margin: 0; font-size: 15px; line-height: 1.3; }
    header p { margin: 2px 0 0; color: var(--muted); font-size: 12px; }
    .icon { border: 0; background: none; color: var(--muted); width: 28px; height: 28px; border-radius: 8px; font-size: 18px; line-height: 1; cursor: pointer; }
    .icon:hover { background: var(--card); color: var(--fg); }
    .body { overflow: auto; overscroll-behavior: contain; padding: 4px 14px 10px; }
    .panel.small .body, .panel.small footer { display: none; }
    h3 { margin: 12px 0 6px; font-size: 12px; font-weight: 700; }
    h3.ask { color: var(--bad); } h3.review { color: var(--warn); }
    details { border-top: 1px solid var(--line); margin-top: 10px; }
    summary { padding: 9px 0; cursor: pointer; font-weight: 600; font-size: 12px; color: var(--muted); }
    .item { padding: 9px 0; border-top: 1px solid var(--line); }
    h3 + .item { border-top: 0; padding-top: 2px; }
    .q { display: block; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 600; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
    .q:hover { text-decoration: underline; }
    .why { margin: 1px 0 5px; color: var(--muted); font-size: 11.5px; }
    .set { width: 100%; padding: 7px 9px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); color: var(--fg); font: inherit; }
    textarea.set { min-height: 68px; max-height: 200px; resize: vertical; }
    .plain { margin: 0; overflow-wrap: anywhere; color: var(--muted); }
    .keep { display: inline-flex; align-items: center; gap: 6px; margin-top: 5px; color: var(--muted); font-size: 11.5px; cursor: pointer; }
    .keep input { accent-color: var(--accent); margin: 0; }
    .note { margin: 4px 0 0; font-size: 11.5px; } .note.good { color: var(--ok); } .note.bad { color: var(--bad); }
    footer { padding: 11px 14px 13px; border-top: 1px solid var(--line); background: var(--bg); }
    footer p { margin: 0 0 8px; }
    .row { display: flex; gap: 8px; }
    .btn { flex: 1; min-height: 36px; padding: 7px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); color: var(--fg); font: inherit; font-weight: 650; cursor: pointer; }
    .btn.main { background: var(--accent); border-color: transparent; color: var(--on); }
    .btn:disabled { opacity: .55; cursor: default; }
    .link { border: 0; background: none; padding: 0; margin-top: 9px; color: var(--accent); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    @media (max-width: 480px) { .panel { right: 0; left: 0; bottom: 0; width: auto; max-width: none; max-height: 62vh; border-radius: 16px 16px 0 0; } .set { font-size: 16px; } .btn { min-height: 44px; } }
  `;

  const send = (type, payload = {}) =>
    new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type, ...payload }, (res) => {
        if (chrome.runtime.lastError) return reject(new Error("JAMS was updated. Reload this page to continue."));
        if (!res?.ok) return reject(new Error(res?.error || "Something went wrong"));
        resolve(res.result);
      });
    });
  const h = (tag, props = {}, ...kids) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...kids.filter((k) => k !== null && k !== undefined));
    return el;
  };
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const FILE_KINDS = [[/cover|motivation/i, "cover_letter"], [/transcript/i, "transcript"], [/certificat|nysc/i, "certificate"], [/photo|passport|headshot/i, "photo"], [/portfolio|sample/i, "portfolio"], [/resume|résumé|cv|curriculum/i, "resume"]];

  let host = null;

  function show({ items, job, host: site, summary }) {
    host?.remove();
    host = document.createElement("jams-panel");
    const root = host.attachShadow({ mode: "closed" });
    const keep = new Set(items.filter((i) => i.status === "review" && i.saveable));
    const pick = (s) => items.filter((i) => i.status === s);

    /* one editable answer */
    const row = (it) => {
      const note = h("p", { className: "note", hidden: true });
      note.setAttribute("role", "status");
      const say = (text, tone) => Object.assign(note, { textContent: text, className: `note ${tone}`, hidden: !text });
      const box = h("input", { type: "checkbox", checked: keep.has(it), onchange: () => (box.checked ? keep.add(it) : keep.delete(it)) });
      const change = async (value) => {
        if (!value) return;
        try {
          const r = await send("panel:set", { frameId: it.frameId, ref: it.ref, value });
          if (!r.ok) return say("The page did not take that. Please set it in the form.", "bad");
          it.value = r.value || value;
          say("Filled in", "good");
          if (it.saveable !== false) {
            keep.add(it);
            box.checked = true;
          }
          refresh();
        } catch (e) {
          say(e.message, "bad");
        }
      };

      let control;
      if (it.type === "file") {
        control = h("input", { type: "file", className: "set" });
        control.onchange = async () => {
          const f = control.files[0];
          if (!f) return;
          if (f.size > 3 * 1024 * 1024) return say("That file is over 3 MB. Choose a smaller one.", "bad");
          say("Attaching…", "");
          try {
            const url = await new Promise((ok, no) => Object.assign(new FileReader(), { onload: (e) => ok(e.target.result), onerror: no }).readAsDataURL(f));
            const r = await send("panel:upload", { frameId: it.frameId, ref: it.ref, file: { filename: f.name, content_type: f.type, content_base64: String(url).split(",")[1], kind: FILE_KINDS.find(([re]) => re.test(it.question))?.[1] ?? "other" } });
            say(r.ok ? "Attached, and kept for next time" : "Saved to JAMS, but the page did not take it. Attach it in the form.", r.ok ? "good" : "bad");
          } catch (e) {
            say(e.message, "bad");
          }
        };
      } else if (it.type === "checkboxes") {
        control = h("p", { className: "plain", textContent: it.value ? `Ticked: ${it.value}. Change this in the form.` : "Tick what applies in the form." });
      } else if (it.options?.length || it.type === "checkbox" || it.type === "radio") {
        const choices = it.options?.length ? it.options : ["Yes", "No"];
        control = h("select", { className: "set" }, h("option", { value: "", textContent: "Choose…" }), ...choices.map((o) => h("option", { value: o, textContent: o, selected: o === it.value })));
        control.onchange = () => change(control.value);
      } else {
        const long = it.type === "textarea" || (it.value ?? "").length > 60;
        control = h(long ? "textarea" : "input", { className: "set", value: it.value ?? "" });
        if (!long) control.type = ["date", "month", "number", "email", "url", "tel"].includes(it.type) ? it.type : "text";
        control.onchange = () => change(control.value.trim());
      }
      control.setAttribute("aria-label", it.question);
      return h("div", { className: "item" },
        h("button", { className: "q", type: "button", textContent: it.question, title: "Show this in the form", onclick: () => send("panel:focus", { frameId: it.frameId, ref: it.ref }).catch(() => null) }),
        h("p", { className: "why", textContent: it.reason }),
        control,
        it.saveable && it.type !== "file" ? h("label", { className: "keep" }, box, "Remember this answer") : null,
        note);
    };
    const brief = (it) =>
      h("div", { className: "item" },
        h("button", { className: "q", type: "button", textContent: it.question, onclick: () => send("panel:focus", { frameId: it.frameId, ref: it.ref }).catch(() => null) }),
        h("p", { className: "plain", textContent: it.status === "blank" ? it.reason : it.value }));

    const asks = pick("ask");
    const reviews = pick("review");
    const done = pick("ok");
    const blanks = pick("blank");

    const saveBtn = h("button", { className: "btn main", type: "button", textContent: "Yes, save them" });
    const laterBtn = h("button", { className: "btn", type: "button", textContent: "Not now" });
    const prompt = h("p");
    const choice = h("div", { className: "row" }, saveBtn, laterBtn);
    const track = h("button", { className: "link", type: "button", textContent: "Track this application in JAMS" });
    const refresh = () => {
      const n = keep.size;
      choice.hidden = false;
      choice.style.display = n ? "" : "none";
      prompt.textContent = n ? `Are these answers right? JAMS can save ${n === 1 ? "it" : `all ${n}`} and use ${n === 1 ? "it" : "them"} next time.` : "Read the form once, then press the site's own apply button.";
    };
    saveBtn.onclick = async () => {
      saveBtn.disabled = laterBtn.disabled = true;
      try {
        const r = await send("panel:save", { items: [...keep].map(({ frameId, ref, question, type, options, value }) => ({ frameId, ref, question, type, options, value })), job, host: site });
        keep.clear();
        refresh();
        prompt.textContent = `Saved ${plural(r.saved, "answer")}. Read the form once, then press the site's own apply button.`;
      } catch (e) {
        prompt.textContent = `Those were not saved. ${e.message}`;
      } finally {
        saveBtn.disabled = laterBtn.disabled = false;
      }
    };
    laterBtn.onclick = () => {
      keep.clear();
      root.querySelectorAll(".keep input").forEach((b) => (b.checked = false));
      refresh();
    };
    track.onclick = async () => {
      track.disabled = true;
      try {
        await send("panel:track");
        track.textContent = "Saved to your JAMS tracker";
      } catch (e) {
        track.disabled = false;
        track.textContent = `Could not save it. ${e.message}`;
      }
    };

    const panel = h("section", { className: "panel" });
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "JAMS Autofill");
    const fold = h("button", { className: "icon", type: "button", textContent: "–", title: "Shrink" });
    fold.setAttribute("aria-label", "Shrink or open the panel");
    fold.onclick = () => (fold.textContent = panel.classList.toggle("small") ? "+" : "–");
    const close = h("button", { className: "icon", type: "button", textContent: "×", title: "Close" });
    close.setAttribute("aria-label", "Close");
    close.onclick = () => {
      send("panel:close", { items: items.map(({ frameId, ref }) => ({ frameId, ref })) }).catch(() => null);
      host.remove();
    };
    const fold2 = (title, list) => (list.length ? h("details", {}, h("summary", { textContent: title }), ...list.map(brief)) : null);

    panel.append(
      h("header", {},
        h("div", {},
          h("h2", { textContent: `Filled ${plural(summary.filled, "field")}` }),
          h("p", { textContent: asks.length ? `${plural(asks.length, "question")} only you can answer${reviews.length ? `, ${reviews.length} to check` : ""}.` : reviews.length ? `${plural(reviews.length, "answer")} to check before you apply.` : "Everything came from your saved details." })),
        fold, close),
      h("div", { className: "body" },
        asks.length ? h("h3", { className: "ask", textContent: "Needs you" }) : null, ...asks.map(row),
        reviews.length ? h("h3", { className: "review", textContent: "Please check" }) : null, ...reviews.map(row),
        fold2(`From your saved details (${done.length})`, done),
        fold2(`Left blank (${blanks.length})`, blanks)),
      h("footer", {}, prompt, choice, track));
    // keystrokes in the panel are not shortcuts for the page underneath
    for (const t of ["keydown", "keyup", "keypress"]) panel.addEventListener(t, (e) => e.stopPropagation());
    refresh();
    root.append(h("style", { textContent: CSS }), panel);
    document.documentElement.append(host);
  }

  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (sender.id !== chrome.runtime.id || msg?.type !== "panel:show") return;
    show(msg);
    respond({ ok: true });
  });
})();
