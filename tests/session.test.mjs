/**
 * The door between the browser and the API: who stays signed in, and what is never
 * passed on. Needs a production build first, like offline.test.mjs.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { listen, startApp } from "./app.mjs";
import { samePath } from "../src/lib/same-site.ts";

let api, elsewhere, app, base, elsewherePort;
let refresh = "works"; // works | refused | broken
let leaked = null;

before(async () => {
  elsewhere = http.createServer((req, res) => ((leaked = req.headers.authorization ?? "nothing"), res.end("elsewhere")));
  elsewherePort = await listen(elsewhere);
  api = http.createServer((req, res) => {
    const send = (status, body, headers = {}) => res.writeHead(status, { "Content-Type": "application/json", ...headers }).end(JSON.stringify(body));
    const p = req.url.replace("/api/v1", "");
    if (p === "/auth/refresh") {
      if (refresh === "broken") return send(500, {});
      return refresh === "refused" ? send(401, {}) : send(200, { data: { access_token: "fresh", refresh_token: "next" } });
    }
    if (p === "/away") return send(302, {}, { Location: `http://127.0.0.1:${elsewherePort}/` });
    if (p === "/file") return res.writeHead(200, { "Content-Type": "text/html", "Content-Security-Policy": "sandbox; default-src 'none'", "X-Content-Type-Options": "nosniff" }).end("<h1>CV</h1>");
    if (req.headers.authorization !== "Bearer fresh") return send(401, { error: { code: "TOKEN_EXPIRED" } });
    send(200, { data: { ok: true } });
  });
  app = await startApp(`http://127.0.0.1:${await listen(api)}`);
  base = `http://127.0.0.1:${app.port}`;
});
after(() => {
  app?.stop();
  api?.close();
  elsewhere?.close();
});

const get = (path, cookie = "", headers = {}) => fetch(base + path, { redirect: "manual", headers: { "x-use-auth": "true", cookie, ...headers } });

test("an expired session is renewed without the person noticing", async () => {
  refresh = "works";
  const res = await get("/api/proxy/me", "jams_access=old; jams_refresh=r");
  assert.equal(res.status, 200);
  const cookies = res.headers.getSetCookie().join("\n");
  assert.match(cookies, /jams_access=fresh;.*HttpOnly/i);
  assert.equal((await get("/tracker", "jams_refresh=r")).status, 200, "the month-long cookie alone is still a session");
  const out = await get("/tracker?status=saved");
  assert.equal(new URL(out.headers.get("location"), base).searchParams.get("redirect"), "/tracker?status=saved");
});

test("only a refusal signs somebody out, a struggling server does not", async () => {
  refresh = "broken";
  const busy = await get("/api/proxy/me", "jams_access=old; jams_refresh=r");
  assert.equal(busy.status, 502);
  assert.deepEqual(busy.headers.getSetCookie(), []);
  refresh = "refused";
  const over = await get("/api/proxy/me", "jams_access=old; jams_refresh=r");
  assert.equal(over.status, 401);
  assert.match(over.headers.getSetCookie().join("\n"), /jams_refresh=;/);
});

test("another website cannot set or clear the session", async () => {
  const body = JSON.stringify({ access_token: "theirs" });
  for (const headers of [{ "sec-fetch-site": "cross-site" }, { origin: "https://evil.example" }]) {
    assert.equal((await fetch(`${base}/api/session`, { method: "POST", body, headers })).status, 403);
    assert.equal((await fetch(`${base}/api/session`, { method: "DELETE", headers })).status, 403);
  }
  assert.equal((await fetch(`${base}/api/session`, { method: "POST", body, headers: { origin: base } })).status, 200);
});

test("the session never follows a link off the API", async () => {
  const res = await get("/api/proxy/away", "jams_access=fresh");
  assert.equal(res.status, 302);
  assert.equal(leaked, null);
});

test("pages are protected, and an uploaded file keeps its stricter policy", async () => {
  assert.match((await get("/auth/login")).headers.get("content-security-policy"), /default-src 'self'.*frame-ancestors 'self'/);
  assert.equal((await get("/api/proxy/file")).headers.get("content-security-policy"), "sandbox; default-src 'none'");
});

test("somebody who cannot sign in can ask for a new password and choose it", async () => {
  // with an old session still in the browser too: that is no reason to be sent away
  for (const cookie of ["", "jams_access=old; jams_refresh=r"])
    for (const path of ["/auth/forgot", "/auth/reset?token=abc"]) assert.equal((await get(path, cookie)).status, 200, `${path} ${cookie}`);
});

test("signing in only ever leads back to this site", () => {
  for (const bad of [null, "", "//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "/\t/evil.example", "/auth/login"]) assert.equal(samePath(bad), "/discover", String(bad));
  assert.equal(samePath("/tracker?status=saved#top"), "/tracker?status=saved#top");
});
