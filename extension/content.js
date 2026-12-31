/**
 * JAMS Autofill, page side. Injected on demand into every frame we may read.
 *
 *   scan()   finds every control on the page, including the ones sites draw
 *            themselves (ARIA radios, custom dropdowns, drop zones, shadow DOM)
 *            and describes each one: question, options, required, section.
 *   apply()  carries out the plan the server sends back, the way a person would:
 *            real clicks and input events, so React/Vue/Angular forms notice.
 *
 * Three rules hold everywhere: nothing the person typed is overwritten, secrets
 * are never read or filled, and no form is ever submitted.
 */
(() => {
  if (window.__jams) return;

  const SECRET = /passw|pwd|one.?time|\botp\b|captcha|credit.?card|card.?number|\bcvv\b|\bcvc\b|\bssn\b|social.?security/i;
  const IGNORE = '[id*="cookie" i], [class*="cookie" i], [id*="onetrust" i], [aria-label*="cookie" i], [role="search"], nav, footer, jams-panel';
  const CONTROLS = 'input:not([type="hidden"]), select, textarea, [role="combobox"], [role="radio"], [role="checkbox"], [role="switch"], [contenteditable="true"]';
  const OPTION = '[role="option"], [class*="select__option"], .select2-results__option, .pac-item';
  const PLACEHOLDER = /^(|-+|select\b.*|choose\b.*|please (select|choose)\b.*|search\b.*|start typing.*|type (here|to).*|enter\b.*|pick\b.*|\.+)$/i;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  const norm = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, " ").trim();

  /* ------------------------------------------------------------ the DOM */

  /** The document plus every shadow root in it. */
  function roots() {
    const out = [document];
    for (let i = 0; i < out.length; i++) {
      for (const el of out[i].querySelectorAll("*")) {
        const root = el.shadowRoot ?? (el.localName.includes("-") ? globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el) : null);
        if (root && el.localName !== "jams-panel") out.push(root);
      }
    }
    return out;
  }
  const every = (selector) => roots().flatMap((r) => [...r.querySelectorAll(selector)]);

  /** On screen and visible: hidden text boxes are usually traps for bots. */
  function shown(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom + window.scrollY <= 0) return false;
    return el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : true;
  }
  /** Sites hide the native radio/checkbox/file input and draw their own on top. */
  function drawn(el, levels = 3) {
    if (shown(el) || [...(el.labels ?? [])].some(shown)) return true;
    for (let n = el.parentElement, i = 0; n && i < levels; i++, n = n.parentElement) if (shown(n) && n.getBoundingClientRect().height < 480) return true;
    return false;
  }

  /** Visible words of a node, leaving out whatever sits inside controls. */
  function words(node, max = 600) {
    if (!node) return "";
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let out = "";
    while (walker.nextNode() && out.length < max) {
      const holder = walker.currentNode.parentElement;
      if (!holder) continue;
      const inside = holder.closest("select, textarea, button, script, style, option, svg, [role=listbox], [role=option]");
      if (inside && inside !== node && node.contains(inside)) continue;
      if (holder.checkVisibility && !holder.checkVisibility({ checkVisibilityCSS: true })) continue;
      out += ` ${walker.currentNode.data}`;
    }
    return clean(out).slice(0, max);
  }

  const byIds = (el, ids) => {
    const root = el.getRootNode();
    return clean(ids.split(/\s+/).map((id) => words(root.getElementById?.(id) ?? document.getElementById(id))).join(" "));
  };

  /** The text above or beside a control when nothing is linked to it properly. */
  function nearby(start, levels = 5) {
    for (let node = start, i = 0; node && i < levels; i++, node = node.parentElement ?? node.getRootNode().host) {
      const texts = [];
      let blocked = false;
      for (let sib = node.previousSibling; sib; sib = sib.previousSibling) {
        if (sib.nodeType === Node.TEXT_NODE) {
          if (clean(sib.data)) texts.push({ text: clean(sib.data), rank: 1 });
          continue;
        }
        if (sib.nodeType !== Node.ELEMENT_NODE) continue;
        if (sib.matches(CONTROLS) || sib.querySelector(CONTROLS)) {
          blocked = true; // what is above belongs to that other control
          break;
        }
        const text = words(sib, 400);
        if (text.length > 1) texts.push({ text, rank: sib.matches("label, legend, [class*=label i], [class*=question i], [class*=title i]") ? 0 : /^H[1-6]$/.test(sib.tagName) ? 2 : 1 });
      }
      if (texts.length) return texts.reverse().sort((a, b) => a.rank - b.rank)[0].text.slice(0, 400);
      if (blocked) return "";
      if (node.matches?.("form, fieldset, body")) return "";
    }
    return "";
  }

  function labelOf(el) {
    const linked = [...(el.labels ?? [])].map((l) => words(l)).filter(Boolean).join(" ");
    const root = el.getRootNode();
    const pointed = !linked && el.id ? words(root.querySelector?.(`label[for="${CSS.escape(el.id)}"]`)) : "";
    const candidates = [linked, pointed, el.hasAttribute("aria-labelledby") ? byIds(el, el.getAttribute("aria-labelledby")) : "", el.getAttribute("aria-label")];
    for (const c of candidates) if (clean(c) && !PLACEHOLDER.test(clean(c))) return clean(c).slice(0, 600);
    return nearby(el) || clean(el.getAttribute("placeholder")) || clean(el.title) || clean(candidates.find(Boolean));
  }

  const commonAncestor = (els) => {
    let a = els[0].parentElement;
    while (a && !els.every((e) => a.contains(e))) a = a.parentElement;
    return a ?? els[0];
  };

  /** What a set of radios or tick boxes is asking. */
  function questionOf(els) {
    const box = els[0].closest('fieldset, [role="radiogroup"], [role="group"]');
    if (box && els.every((e) => box.contains(e)) && [...box.querySelectorAll(CONTROLS)].filter((c) => !els.includes(c) && !els.some((e) => e.contains(c) || c.contains(e))).length <= 1) {
      const named = words(box.querySelector("legend")) || (box.hasAttribute("aria-labelledby") ? byIds(box, box.getAttribute("aria-labelledby")) : "") || clean(box.getAttribute("aria-label"));
      if (named) return named.slice(0, 600);
    }
    const top = els.length > 1 ? commonAncestor(els) : els[0].parentElement;
    let branch = els[0];
    while (branch.parentElement && branch.parentElement !== top) branch = branch.parentElement;
    return nearby(branch, 5);
  }

  /** The words next to one choice, never the words of its neighbours. */
  function choiceText(el, group) {
    const own = [...(el.labels ?? [])].map((l) => words(l)).find(Boolean) || (el.matches("input") ? "" : clean(el.innerText)) || clean(el.getAttribute("aria-label")) || (el.hasAttribute("aria-labelledby") ? byIds(el, el.getAttribute("aria-labelledby")) : "");
    if (own) return own.slice(0, 300);
    for (let n = el, i = 0; n && i < 4; i++, n = n.parentElement) {
      if (group.some((g) => g !== el && n.contains(g))) break;
      const t = words(n, 300) || clean(n.nextSibling?.textContent).slice(0, 300);
      if (t) return t;
    }
    return clean(el.value);
  }

  function isRequired(el, label) {
    if (el.required || el.getAttribute("aria-required") === "true" || el.closest('[aria-required="true"], [data-required="true"]')) return true;
    if (/[*✱]([\s:)]|$)|^\s*[*✱]|\(required\)/i.test(label)) return true;
    const mark = el.labels?.[0] ?? el.closest("fieldset")?.querySelector("legend");
    return !!mark && ["::after", "::before"].some((p) => /[*✱]/.test(getComputedStyle(mark, p).content));
  }

  /* ------------------------------------------------------- the registry */

  /** Every control we know, by number. A handle outlives re-renders by its signature. */
  const handles = [];
  const known = new WeakMap();
  const settled = new Set(); // signatures already planned once

  function sectionOf(el, headings) {
    let best = "";
    for (const h of headings) {
      if (h.contains(el) && h.tagName !== "LEGEND") continue;
      if (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) best = words(h, 120);
      else break;
    }
    return best;
  }

  function scan() {
    const found = [];
    const claimed = new Set();
    const usable = (el) => !claimed.has(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true" && !el.closest(IGNORE) && !(el.closest("header") && !el.closest("form"));
    const secret = (el, label = "") => SECRET.test(`${el.name ?? ""} ${el.id ?? ""} ${el.type ?? ""} ${el.getAttribute("autocomplete") ?? ""} ${label}`);
    const add = (kind, el, extra = {}) => {
      claimed.add(el);
      for (const g of extra.group ?? []) claimed.add(g);
      found.push({ kind, el, ...extra });
    };

    const inputs = every("input, select, textarea");

    // radios, one entry per question
    for (const el of inputs.filter((i) => i.type === "radio")) {
      if (!usable(el) || !drawn(el) || (el.getAttribute("aria-hidden") === "true" && el.parentElement?.querySelector('[role="radio"]'))) continue;
      const group = el.name ? inputs.filter((r) => r.type === "radio" && r.name === el.name && r.form === el.form && r.getRootNode() === el.getRootNode()) : [el];
      const label = questionOf(group);
      if (label) add("radio", el, { group, label, options: group.map((g) => choiceText(g, group)) });
    }

    // two bare buttons reading Yes and No
    for (const el of every("button, [role=button]")) {
      if (!/^yes$/i.test(clean(el.innerText)) || !usable(el) || !shown(el)) continue;
      const no = [...(el.parentElement?.children ?? [])].find((s) => s !== el && s.matches("button, [role=button]") && /^no$/i.test(clean(s.innerText)));
      const label = no && questionOf([el, no]);
      if (!label) continue;
      add("widget-radio", el, { group: [el, no], label, options: ["Yes", "No"] });
      for (const c of el.parentElement.querySelectorAll("input")) claimed.add(c); // the hidden box that mirrors the pair
    }

    // tick boxes: a shared name or a captioned group is one question with many answers
    const boxes = inputs.filter((i) => i.type === "checkbox" && usable(i) && drawn(i) && !(i.getAttribute("aria-hidden") === "true" && i.parentElement?.querySelector('[role="checkbox"], [role="switch"], button')));
    for (const el of boxes) {
      if (claimed.has(el)) continue;
      const holder = el.closest('fieldset, [role="group"]');
      let group = el.name ? boxes.filter((b) => b.name === el.name && b.form === el.form) : [];
      if (group.length < 2 && holder) {
        const inside = boxes.filter((b) => holder.contains(b) && b.closest('fieldset, [role="group"]') === holder);
        const others = [...holder.querySelectorAll(CONTROLS)].filter((c) => !inside.includes(c));
        if (inside.length > 1 && !others.length) group = inside;
      }
      if (group.length > 1) {
        const label = questionOf(group);
        if (label) {
          add("checkboxes", el, { group, label, options: group.map((g) => choiceText(g, group)) });
          continue;
        }
      }
      const label = labelOf(el) || choiceText(el, [el]);
      if (label && !secret(el, label)) add("checkbox", el, { label });
    }

    // the same three shapes drawn with ARIA roles or toggle buttons
    for (const el of every('[role="radio"], button[aria-pressed]')) {
      if (el.matches("input") || !usable(el) || !shown(el) || [...claimed].some((c) => el.contains(c))) continue;
      const holder = el.closest('[role="radiogroup"], fieldset') ?? el.parentElement;
      const group = [...holder.querySelectorAll('[role="radio"], button[aria-pressed]')].filter((g) => shown(g) && !g.matches("input"));
      const label = questionOf(group);
      if (label && group.length > 1) add("widget-radio", el, { group, label, options: group.map((g) => choiceText(g, group)) });
    }
    for (const el of every('[role="checkbox"], [role="switch"]')) {
      if (el.matches("input") || !usable(el) || !shown(el) || [...claimed].some((c) => el.contains(c))) continue;
      const label = labelOf(el) || clean(el.innerText);
      if (label) add("widget-check", el, { label });
    }
    // custom dropdowns
    for (const el of every('[role="combobox"], [aria-haspopup="listbox"], input[aria-autocomplete="list"], input[aria-autocomplete="both"]')) {
      if (el.matches("select") || !usable(el)) continue;
      const input = el.matches("input") ? el : el.querySelector("input:not([type=hidden])");
      const target = input ?? el;
      if (claimed.has(target) || !(shown(target) || shown(el) || (target.parentElement && shown(target.parentElement)))) continue;
      const label = labelOf(target) || labelOf(el);
      if (!label || secret(target, label) || /^search\b/i.test(label)) continue;
      claimed.add(el);
      add("combo", target, { label, anchor: el });
    }

    for (const el of inputs) {
      const type = (el.type || el.localName).toLowerCase();
      if (!usable(el) || ["radio", "checkbox", "hidden", "submit", "button", "reset", "image", "search", "range", "color"].includes(type)) continue;
      if (type === "file") {
        if (!drawn(el, 6)) continue;
        const own = labelOf(el);
        const label = /^(attach|upload|browse|choose|select|drop|drag|add)\b.{0,24}$/i.test(own) ? clean(`${words(el.closest('[role="group"], fieldset')?.querySelector("legend, label, [class*=label i]")) || nearby(el.parentElement, 6) || own}`) : own || questionOf([el]);
        if ((/auto.?fill|parse|import from/i.test(label) || el.closest('[class*="autofill" i]')) && inputs.some((o) => o !== el && o.type === "file")) continue; // the site's own résumé reader rewrites the form
        add("file", el, { label });
        continue;
      }
      if (el.localName === "select") {
        if (drawn(el)) add("select", el, { label: labelOf(el), options: [...el.options].map((o) => clean(o.text)), group: null });
        continue;
      }
      if (el.readOnly || !shown(el) || el.closest('[aria-hidden="true"]')) continue;
      const label = labelOf(el);
      if (secret(el, label) || (!label && !el.name && !el.id) || /^search\b/i.test(label)) continue;
      add("text", el, { label });
    }
    for (const el of every('[contenteditable="true"], [contenteditable=""]')) {
      if (!usable(el) || !shown(el)) continue;
      const label = labelOf(el);
      if (label) add("rich", el, { label });
    }

    // a two-field newsletter box beside a real application is not part of it
    const formSize = new Map();
    for (const f of found) formSize.set(f.el.form ?? null, (formSize.get(f.el.form ?? null) ?? 0) + 1);
    const biggest = Math.max(0, ...formSize.values());
    const kept = found.filter((f) => !f.el.form || biggest < 5 || formSize.get(f.el.form) > 2);
    kept.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    return kept;
  }

  const signature = (h) => [h.kind, h.el.name || h.el.id || "", norm(h.label).slice(0, 120), h.section ?? ""].join("|");

  /** Is there already an answer here, whoever gave it? */
  function answered(h) {
    const { el } = h;
    switch (h.kind) {
      case "radio":
      case "checkboxes":
        return h.group.some((g) => g.checked);
      case "checkbox":
        return el.checked;
      case "widget-radio":
        return h.group.some(isOn);
      case "widget-check":
        return isOn(el);
      case "file":
        return el.files?.length > 0;
      case "select":
        return [...el.selectedOptions].some((o) => !PLACEHOLDER.test(clean(o.text)) && (h.mine || !o.defaultSelected) && (o.index > 0 || h.mine));
      case "combo":
        return !!comboValue(h);
      case "rich":
        return !!clean(el.innerText);
      default: {
        const v = el.value.trim();
        // a lone dial code, an empty date mask or a zero is not an answer
        return !!v && !/^\+?\d{1,4}$/.test(el.type === "tel" ? v : "x") && !/^[_/\-.\s()]+$/.test(v) && v !== "0";
      }
    }
  }
  const isOn = (el) => el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-pressed") === "true" || /^(checked|on|active)$/.test(el.dataset?.state ?? "");

  function valueOf(h) {
    const { el } = h;
    switch (h.kind) {
      case "radio":
      case "checkboxes":
        return h.group.map((g, i) => (g.checked ? h.options[i] : "")).filter(Boolean).join(", ");
      case "checkbox":
        return el.checked ? "Yes" : "";
      case "widget-radio":
        return h.group.map((g, i) => (isOn(g) ? h.options[i] : "")).filter(Boolean).join(", ") || h.chosen || "";
      case "widget-check":
        return isOn(el) ? "Yes" : "";
      case "file":
        return el.files?.[0]?.name ?? h.chosen ?? "";
      case "select":
        return [...el.selectedOptions].map((o) => clean(o.text)).filter((t) => !PLACEHOLDER.test(t)).join(", ");
      case "combo":
        return comboValue(h);
      case "rich":
        return clean(el.innerText);
      default:
        return el.value.trim();
    }
  }

  /* ----------------------------------------------------------- dropdowns */

  function comboBox(h) {
    let box = h.anchor ?? h.el;
    // react-select keeps the chosen value beside the input, not in it
    for (let n = h.el, i = 0; n && i < 5; i++, n = n.parentElement) if (/(control|select__control|-container|select2-selection)/.test(String(n.className))) box = n;
    return box;
  }
  function comboValue(h) {
    if (h.el.matches("input") && h.el.value.trim() && !h.el.matches('[aria-expanded="true"]')) return h.el.value.trim();
    const box = comboBox(h);
    const chips = [...box.querySelectorAll('[class*="singleValue" i], [class*="single-value" i], [class*="multiValue" i] > div:first-child, [class*="multi-value__label" i]')].map((n) => clean(n.innerText)).filter(Boolean);
    if (chips.length) return chips.join(", ");
    if (h.el.matches("input")) return "";
    const t = clean(h.el.innerText);
    return PLACEHOLDER.test(t) || t === clean(h.el.getAttribute("placeholder")) || h.el.hasAttribute("data-placeholder") ? "" : t;
  }

  function press(el) {
    const r = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent("pointerdown", { ...at, buttons: 1, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    el.dispatchEvent(new MouseEvent("mousedown", { ...at, buttons: 1 }));
    if (el.matches("input, button, [tabindex]")) el.focus({ preventScroll: true });
    el.dispatchEvent(new PointerEvent("pointerup", { ...at, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    el.dispatchEvent(new MouseEvent("mouseup", at));
    el.dispatchEvent(new MouseEvent("click", { ...at, detail: 1 }));
  }
  const key = (el, k) => ["keydown", "keyup"].forEach((t) => el.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, bubbles: true, cancelable: true, composed: true })));

  /** The list this dropdown opened: the linked one, else whatever just appeared. */
  function openOptions(h, before) {
    const id = h.el.getAttribute("aria-controls") || h.el.getAttribute("aria-owns") || h.anchor?.getAttribute("aria-controls") || h.anchor?.getAttribute("aria-owns");
    const list = id ? (h.el.getRootNode().getElementById?.(id.split(" ")[0]) ?? document.getElementById(id.split(" ")[0])) : null;
    const pool = list ? [...list.querySelectorAll(OPTION)] : every(OPTION).filter((o) => !before.has(o));
    return pool.filter((o) => shown(o) && o.getAttribute("aria-disabled") !== "true" && !/^(no (options|results|matches)|loading)/i.test(clean(o.innerText)));
  }
  async function settle(h, before, ms, check = () => true) {
    const end = Date.now() + ms;
    for (;;) {
      const options = openOptions(h, before);
      if (options.length && check(options)) return options;
      if (Date.now() > end) return options;
      await wait(40);
    }
  }
  async function openCombo(h, ms = 320) {
    const before = new Set(every(OPTION).filter(shown));
    if (h.el.getAttribute("aria-expanded") !== "true") press(h.el.matches("input") && comboBox(h) !== h.el && shown(comboBox(h)) && !shown(h.el) ? comboBox(h) : h.el);
    let options = await settle(h, before, ms);
    if (!options.length && h.el.getAttribute("aria-expanded") !== "true") {
      key(h.el, "ArrowDown");
      options = await settle(h, before, ms / 2);
    }
    return { options, before };
  }
  async function closeCombo(h) {
    key(h.el, "Escape");
    await wait(20);
    if (h.el.getAttribute("aria-expanded") === "true") h.el.blur();
  }

  /** Read a dropdown's choices up front so the server can pick from the real ones. */
  async function readCombo(h) {
    if (h.options !== undefined) return;
    const { options } = await openCombo(h);
    const list = options[0]?.closest('[role="listbox"], [class*="menu"], ul');
    const total = Number(options[0]?.getAttribute("aria-setsize") ?? 0);
    // a long list that only renders what is on screen has to be searched instead
    const partial = total > options.length || (!!list && list.scrollHeight > list.clientHeight * 1.6 && options.length < 25 && h.el.matches("input"));
    h.options = options.length && !partial ? options.map((o) => clean(o.innerText)) : null;
    await closeCombo(h);
  }

  /** Closest option to any wanted phrasing: exact, then prefix, then containing. */
  function closest(options, wants) {
    const texts = options.map((o) => norm(o.innerText));
    for (const test of [(t, w) => t === w, (t, w) => t.startsWith(`${w} `) || w.startsWith(`${t} `), (t, w) => w.length > 2 && ` ${t} `.includes(` ${w} `)]) {
      for (const w of wants.map(norm).filter(Boolean)) {
        const i = texts.findIndex((t) => t && test(t, w));
        if (i >= 0) return options[i];
      }
    }
    return null;
  }

  async function chooseCombo(h, item) {
    const wants = [item.value, ...(item.candidates ?? [])].filter(Boolean);
    // nothing appeared when it was first opened: this one only lists results for typed text
    const { options, before } = await openCombo(h, h.options ? undefined : 60);
    let hit = closest(options, h.options ? [item.value] : wants);
    if (!hit && h.el.matches("input") && !h.el.readOnly) {
      for (const w of wants.slice(0, 4)) {
        const typed = w.split(",")[0].trim();
        write(h.el, typed);
        const matches = await settle(h, before, 2200, (o) => !!closest(o, wants) || o.some((x) => norm(x.innerText).includes(norm(typed).split(" ")[0])));
        hit = closest(matches, wants) ?? matches.find((o) => norm(o.innerText).includes(norm(typed))) ?? null;
        if (hit) break;
      }
      if (!hit) write(h.el, "");
    }
    if (!hit) {
      await closeCombo(h);
      return false;
    }
    h.chosen = clean(hit.innerText);
    hit.scrollIntoView?.({ block: "nearest" });
    press(hit);
    await wait(60);
    if (!comboValue(h)) await wait(200);
    return !!comboValue(h) || h.el.getAttribute("aria-expanded") !== "true";
  }

  /* -------------------------------------------------------------- filling */

  /** Set text the way typing does, so frameworks that track the value notice. */
  function write(el, value) {
    el.focus({ preventScroll: true });
    const proto = el.localName === "textarea" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: value }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /**
   * Address and school boxes that throw typed text away unless a suggestion is
   * clicked, drawn without any ARIA to say so: pick the entry that shows up.
   */
  async function pickSuggestion(el, wants) {
    const area = el.closest("label, li, fieldset") ?? el.parentElement?.parentElement ?? el.parentElement;
    if (!area) return false;
    const leaves = () => [...area.querySelectorAll("div, li, span, button, a")].filter((n) => !n.children.length && shown(n) && clean(n.innerText).length > 2);
    for (const want of wants.slice(0, 3)) {
      const first = norm(want.split(",")[0]);
      if (!first) continue;
      write(el, "");
      const before = new Set(leaves());
      write(el, want.split(",")[0].trim());
      key(el, first.slice(-1));
      for (const end = Date.now() + 2200; Date.now() < end; ) {
        await wait(80);
        const fresh = leaves().filter((n) => !before.has(n) && norm(n.innerText).startsWith(first));
        const hit = closest(fresh, wants) ?? fresh[0];
        if (!hit) continue;
        press(hit);
        await wait(80);
        return !!el.value;
      }
    }
    return false;
  }

  function attach(el, file) {
    const bytes = Uint8Array.from(atob(file.content_base64), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], file.filename, { type: file.content_type }));
    el.files = data.files;
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return el.files.length > 0 || !el.isConnected; // some widgets take the file and reset the input
  }

  async function put(h, item) {
    const { el } = h;
    const picks = item.option_indexes ?? [];
    // answers edited in the panel come back as text, so find the choice by its words
    const chosen = () => (picks.length ? picks : (h.options ?? []).map((o, i) => (norm(o) === norm(item.value) ? i : -1)).filter((i) => i >= 0));
    switch (h.kind) {
      case "radio":
      case "checkboxes": {
        const want = chosen();
        if (!want.length) return false;
        for (const i of want) {
          const g = h.group[i];
          if (g.checked) continue;
          g.click();
          if (!g.checked) {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked").set.call(g, true);
            g.dispatchEvent(new Event("input", { bubbles: true }));
            g.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        return h.kind === "radio" ? h.group[want[0]].checked : want.every((i) => h.group[i].checked);
      }
      case "checkbox": {
        const want = !/^no$/i.test(item.value);
        if (el.checked !== want) el.click();
        return el.checked === want;
      }
      case "widget-radio": {
        const i = chosen()[0];
        if (i === undefined) return false;
        if (!isOn(h.group[i])) press(h.group[i]);
        h.chosen = h.options[i];
        return true;
      }
      case "widget-check": {
        const want = !/^no$/i.test(item.value);
        if (isOn(el) !== want) press(el);
        return true;
      }
      case "select": {
        const want = chosen();
        if (!want.length) return false;
        if (el.multiple) for (const i of want) el.options[i].selected = true;
        else el.selectedIndex = want[0];
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return el.multiple || el.selectedIndex === want[0];
      }
      case "combo":
        return chooseCombo(h, item);
      case "file":
        return item.file ? attach(el, item.file) : false;
      case "rich":
        el.focus();
        document.getSelection()?.selectAllChildren(el);
        document.execCommand("insertText", false, item.value);
        if (!clean(el.innerText)) {
          el.textContent = item.value;
          el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: item.value }));
        }
        return !!clean(el.innerText);
      default: {
        const wants = [item.value, ...(item.candidates ?? [])].filter(Boolean);
        if (el.type === "text" && /location|city|address|school|university/i.test(`${el.name} ${el.id} ${el.className}`) && /typeahead|autocomplete|location-input|places/i.test(`${el.id} ${el.className} ${el.dataset.qa ?? ""}`) && (await pickSuggestion(el, wants))) return true;
        write(el, item.value);
        el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        el.blur();
        await wait(30);
        if (el.value || !item.value) return true;
        if (el.type === "text" && (await pickSuggestion(el, wants))) return true;
        write(el, item.value); // a masked input that wiped the first try
        return !!el.value;
      }
    }
  }

  /** While JAMS works, a click on a "submit" button that is really a choice goes nowhere. */
  let guards = 0;
  const stop = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  async function guarded(work) {
    if (guards++ === 0) window.addEventListener("submit", stop, true);
    try {
      return await work();
    } finally {
      await wait(30);
      if (--guards === 0) window.removeEventListener("submit", stop, true);
    }
  }

  /** The same question after the framework replaced its elements. */
  function live(h) {
    if (h.el.isConnected) return h;
    const again = scan().find((f) => signature({ ...f, section: h.section }) === h.signature);
    if (again) Object.assign(h, { el: again.el, group: again.group ?? h.group, anchor: again.anchor ?? h.anchor });
    return h;
  }

  /* ------------------------------------------------------------ the marks */

  const COLOR = { ok: "#0f9d76", review: "#d9860b", ask: "#d64545" };
  function target(h) {
    if (h.kind === "combo") return comboBox(h);
    if (h.group && h.kind !== "select") return h.el.closest('fieldset, [role="radiogroup"], [role="group"]') ?? commonAncestor(h.group);
    return shown(h.el) ? h.el : (h.el.closest("label") ?? h.el.parentElement ?? h.el);
  }
  function mark(h, tone) {
    const t = target(h);
    if (!t) return;
    h.outline ??= { el: t, was: t.style.outline, off: t.style.outlineOffset };
    t.style.outline = tone ? `2px solid ${COLOR[tone]}` : h.outline.was;
    t.style.outlineOffset = tone ? "2px" : h.outline.off;
  }

  /* --------------------------------------------------------------- the job */

  const SOURCES = [[/linkedin/, "LinkedIn"], [/indeed/, "Indeed"], [/glassdoor/, "Glassdoor"], [/jobberman/, "Jobberman"], [/myjobmag/, "MyJobMag"], [/wellfound|angel\.co/, "Wellfound"], [/ziprecruiter/, "ZipRecruiter"], [/google\./, "Google"], [/twitter|x\.com|t\.co/, "Twitter"], [/facebook/, "Facebook"], [/github/, "GitHub"]];

  function posting() {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const data = JSON.parse(s.textContent);
        const hit = [data, ...(Array.isArray(data) ? data : []), ...(data["@graph"] ?? [])].find((o) => String(o?.["@type"] ?? "").includes("JobPosting"));
        if (hit) return hit;
      } catch {
        /* someone else's broken JSON */
      }
    }
    return null;
  }

  function job() {
    const ld = posting();
    const meta = (p) => document.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.content ?? "";
    const place = [ld?.jobLocation].flat().filter(Boolean)[0]?.address ?? {};
    const country = typeof place.addressCountry === "object" ? place.addressCountry?.name : place.addressCountry;
    const host = location.hostname;
    const slug = (host.match(/greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|recruitee\.com/) ? new URLSearchParams(location.search).get("for") || location.pathname.split("/")[1] : host.match(/^([^.]+)\.(?:[^.]+\.)?(myworkdayjobs|bamboohr|recruitee|teamtailor|icims|breezy|workable)\./)?.[1]) ?? "";
    const fromTitle = document.title.match(/(?:application for|apply (?:for|to)) (.+?) at (.+?)(?: \||$)/i);
    const heading = words(document.querySelector("h1") ?? document.querySelector('[class*="posting" i] h2, [class*="job" i] h2'), 200);
    const spot = [...document.querySelectorAll('[data-automation-id="locations"], [itemprop="jobLocation"], [class*="job__location"], [class*="joblocation" i], [class*="job-location" i], .posting-category, [class*="location" i]')].find((n) => shown(n) && !n.querySelector(CONTROLS) && !n.matches(CONTROLS) && words(n, 120).length > 2 && words(n, 120).length < 90);
    const prettySlug = slug && !/^(jobs?|embed|apply|careers?|o|j)$/i.test(slug) ? slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "";
    const page = clean(document.body?.innerText).slice(0, 20000);
    const from = `${new URLSearchParams(location.search).get("utm_source") ?? ""} ${document.referrer && new URL(document.referrer).hostname !== host ? new URL(document.referrer).hostname : ""}`;
    const pay = ld?.baseSalary?.value;
    const company = clean(ld?.hiringOrganization?.name || fromTitle?.[2] || prettySlug || meta("og:site_name"));
    // "Acme Inc - Designer" is the page's title, "Designer" is the job's
    const untangle = (t) => clean(t).split(/\s[-–|·]\s/).filter((x, _i, all) => all.length < 2 || !company || !norm(x).startsWith(norm(company).split(" ")[0])).join(" - ");
    const text = ld?.description ? new DOMParser().parseFromString(ld.description, "text/html").body.textContent : page;
    return {
      title: clean(ld?.title || fromTitle?.[1] || (/^(apply|application|careers?|jobs?|submit)\b/i.test(heading) ? "" : heading) || untangle(meta("og:title"))).slice(0, 200),
      company: company.slice(0, 150),
      location: clean([place.addressLocality, place.addressRegion, country].filter(Boolean).join(", ") || words(spot, 120) || (ld?.jobLocationType ? "Remote" : "")).slice(0, 200),
      url: location.href.slice(0, 1900),
      description: clean(text).slice(0, 10000),
      salary_text: clean(pay ? `${ld.baseSalary.currency ?? ""} ${pay.minValue ?? pay.value ?? ""}${pay.maxValue ? ` - ${pay.maxValue}` : ""}` : page.match(/(?:₦|\$|€|£|NGN)\s?\d[\d,.]*\s?[kKmM]?(?:\s?(?:-|–|to)\s?(?:₦|\$|€|£|NGN)?\s?\d[\d,.]*\s?[kKmM]?)?/)?.[0]).slice(0, 150),
      source: SOURCES.find(([re]) => re.test(from.toLowerCase()))?.[1] ?? "",
      posted: ld?.datePosted ?? "",
    };
  }

  /* -------------------------------------------------------------- requests */

  const api = {
    /** New, still-empty controls since the last call. */
    async collect() {
      return guarded(async () => {
        const headings = every("h1, h2, h3, h4, legend, [role=heading]");
        const fields = [];
        for (const f of scan()) {
          const section = sectionOf(f.el, headings.filter((x) => x.getRootNode() === f.el.getRootNode()));
          const h = { ...f, section: section === f.label ? "" : section };
          h.signature = signature(h);
          const old = known.get(f.el);
          if (old !== undefined && settled.has(h.signature)) continue;
          if (answered(h)) continue;
          if (settled.has(h.signature) && handles.filter((x) => x.signature === h.signature).length > 1) continue; // re-rendered twice: leave it be
          settled.add(h.signature);
          const ref = handles.push(h) - 1;
          known.set(f.el, ref);
          if (h.kind === "combo" && fields.length < 120) await readCombo(h).catch(() => (h.options = null));
          const { el } = h;
          const numeric = /numeric|decimal/.test(el.inputMode ?? "") && !/phone|mobile|zip|post|code|year|date/i.test(h.label);
          fields.push({
            ref,
            name: (el.name || "").slice(0, 200),
            id: (el.id || "").slice(0, 200),
            label: h.label,
            autocomplete: (el.getAttribute("autocomplete") || "").slice(0, 80),
            placeholder: (el.getAttribute("placeholder") || "").slice(0, 200),
            type: { "widget-radio": "radio", "widget-check": "checkbox", combo: "combobox", rich: "textarea" }[h.kind] ?? (h.kind === "text" ? (el.localName === "textarea" ? "textarea" : numeric ? "number" : ["email", "tel", "url", "number", "date", "month"].includes(el.type) ? el.type : "text") : h.kind),
            section: h.section,
            options: h.options?.length ? h.options.slice(0, 6000).map((o) => o.slice(0, 390)) : undefined,
            required: isRequired(el, h.label) || (h.group ?? []).some((g) => g.required),
            maxlength: el.maxLength > 0 ? el.maxLength : undefined,
            accept: h.kind === "file" ? (el.accept || "").slice(0, 200) : undefined,
          });
        }
        return { fields, job: job(), top: window === window.top };
      });
    },

    async apply({ items }) {
      const at = [window.scrollX, window.scrollY];
      const results = await guarded(async () => {
        const out = [];
        for (const item of items) {
          const h = handles[item.ref];
          let ok = false;
          if (h && (item.force || !answered(live(h)))) {
            try {
              ok = await put(live(h), item);
            } catch {
              ok = false;
            }
            if (ok) h.mine = true;
            mark(h, ok ? (item.review ? "review" : "ok") : "ask");
          }
          out.push({ ref: item.ref, ok, value: h ? valueOf(h) : "" });
        }
        return out;
      });
      document.activeElement?.blur?.();
      window.scrollTo(...at);
      return { results };
    },

    /** What the form says right now, edits made by hand included. */
    read: ({ refs }) => ({ values: refs.map((ref) => ({ ref, value: handles[ref] ? valueOf(live(handles[ref])) : "" })) }),

    focus({ ref }) {
      const h = handles[ref];
      const t = h && target(live(h));
      if (!t) return {};
      t.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      t.animate?.([{ boxShadow: "0 0 0 6px rgba(234,88,12,.35)" }, { boxShadow: "0 0 0 0 rgba(234,88,12,0)" }], { duration: 900 });
      return {};
    },

    mark({ refs, tone }) {
      for (const ref of refs) if (handles[ref]) mark(handles[ref], tone);
      return {};
    },

    /** Required and still empty after everything ran. */
    audit() {
      return { missing: scan().filter((f) => isRequired(f.el, f.label ?? "") && !answered(f)).map((f) => ({ ref: known.get(f.el), label: f.label })) };
    },

    /** Page details for "Save this job". */
    page() {
      const j = job();
      return { url: location.href, title: document.title, company_guess: j.company, text_excerpt: clean(document.body?.innerText).slice(0, 6000), salary_text: j.salary_text, posted_text: j.posted, form_fields: scan().slice(0, 40).map((f) => ({ name: f.el.name || "", label: f.label, type: f.kind })) };
    },
  };

  window.__jams = api;
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !msg?.type?.startsWith("page:")) return;
    const fn = api[msg.type.slice(5)];
    if (!fn) return;
    Promise.resolve()
      .then(() => fn(msg))
      .then(respond, (e) => respond({ error: String(e?.message ?? e) }));
    return true;
  });
})();
