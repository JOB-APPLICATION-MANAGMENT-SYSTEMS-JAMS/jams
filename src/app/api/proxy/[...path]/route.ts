/**
 * The single door (§41.1), copy of the reference's /api/proxy/[...path] pattern:
 * strip prefix → re-root on API_BASE_URL/api/v1 → attach Bearer from cookie when the
 * client sets X-Use-Auth → stream the response back untouched (blobs, SSE, downloads).
 * Improvements over the reference: X-Request-Id injection + structured log line.
 */
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { API_BASE } from "@/lib/api/base";
import { COOKIE_NAMES } from "@/lib/cookies";
import { contentSecurityPolicy } from "@/lib/csp";
const MAX_REDIRECTS = 5;

export const runtime = "nodejs";

/** Secure is a property of the origin, not the build: see the note in /api/session. */
const isSecure = (request: NextRequest) => request.nextUrl.protocol === "https:";

/**
 * Silent refresh (§38.1): access tokens live 15 min, refresh tokens 30 days.
 * On TOKEN_EXPIRED the proxy trades the refresh cookie for a new pair, sets the
 * cookies and retries once, app JS still never touches a token.
 */
type Tokens = { access: string; refresh?: string };

/** `refused` is a verdict; `unreachable` is not, and must never sign anybody out. */
async function refreshSession(request: NextRequest): Promise<Tokens | "refused" | "unreachable"> {
  const refreshToken = request.cookies.get(COOKIE_NAMES.REFRESH_TOKEN)?.value;
  if (!refreshToken) return "refused";
  try {
    const r = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return [400, 401, 403, 422].includes(r.status) ? "refused" : "unreachable";
    const json = await r.json();
    const access = json?.data?.access_token;
    if (!access) return "unreachable";
    return { access, refresh: json?.data?.refresh_token };
  } catch {
    return "unreachable";
  }
}

const slow = (requestId: string) =>
  NextResponse.json(
    { status: "failure", status_code: 502, message: "JAMS is taking longer than usual. Try again in a moment.", error: { code: "SOURCE_DOWN", detail: null } },
    { status: 502, headers: { "X-Request-Id": requestId } }
  );

function sessionCookies(res: NextResponse, tokens: Tokens, secure: boolean) {
  res.cookies.set(COOKIE_NAMES.ACCESS_TOKEN, tokens.access, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 12 });
  if (tokens.refresh) res.cookies.set(COOKIE_NAMES.REFRESH_TOKEN, tokens.refresh, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 30 });
}

async function forward(request: NextRequest, pathParts: string[], attempt = 0, refreshed: false | Tokens = false): Promise<NextResponse> {
  const path = pathParts.map(encodeURIComponent).join("/");
  const url = new URL(`${API_BASE}/api/v1/${path}`);
  url.search = request.nextUrl.searchParams.toString();

  const requestId = request.headers.get("x-request-id") ?? randomUUID();
  const headers = new Headers();
  headers.set("Content-Type", request.headers.get("content-type") ?? "application/json");
  headers.set("X-Request-Id", requestId);
  headers.set("Accept", request.headers.get("accept") ?? "*/*");

  // auth: the client merely says "I want auth", the cookie never leaks to JS (§3.2)
  if (request.headers.get("x-use-auth") === "true") {
    const token = request.cookies.get(COOKIE_NAMES.ACCESS_TOKEN)?.value;
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  const wantsAuth = request.headers.get("x-use-auth") === "true";
  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(url, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(30_000) });
  } catch (e) {
    console.error(`[proxy] ${method} /api/v1/${path} → upstream error: ${e instanceof Error ? e.message : String(e)}`);
    return slow(requestId);
  }

  // expired access token → refresh once and retry (body is already buffered, so replay is safe)
  if (response.status === 401 && wantsAuth && !refreshed) {
    const buf = Buffer.from(await response.arrayBuffer());
    let code = "";
    try {
      code = JSON.parse(buf.toString("utf8"))?.error?.code ?? "";
    } catch {
      /* not JSON, leave code empty */
    }
    if (code === "TOKEN_EXPIRED" || code === "UNAUTHENTICATED") {
      const fresh = await refreshSession(request);
      if (fresh === "unreachable") return slow(requestId);
      if (fresh === "refused") {
        // session is truly dead, bounce the cookies so the route guard sends them to login
        const dead = new NextResponse(buf, { status: 401, headers: { "content-type": "application/json", "X-Request-Id": requestId } });
        dead.cookies.delete(COOKIE_NAMES.ACCESS_TOKEN);
        dead.cookies.delete(COOKIE_NAMES.REFRESH_TOKEN);
        return dead;
      }
      headers.set("Authorization", `Bearer ${fresh.access}`);
      try {
        response = await fetch(url, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(30_000) });
        refreshed = fresh;
      } catch {
        return slow(requestId);
      }
    }
  }

  // manual redirect following with a cap (reference behaviour, kept)
  if ([301, 302, 303, 307, 308].includes(response.status) && attempt < MAX_REDIRECTS) {
    const loc = response.headers.get("location");
    if (loc) {
      const nextUrl = new URL(loc, url);
      // following a link off the API from here would fetch whatever it points at, with the person's token
      if (nextUrl.origin !== url.origin || !nextUrl.pathname.startsWith("/api/v1/")) return NextResponse.redirect(nextUrl, 302);
      const rewritten = new NextRequest(nextUrl, { method, headers, body });
      return forward(rewritten, nextUrl.pathname.replace(/^\/api\/v1\//, "").split("/"), attempt + 1);
    }
  }

  const outHeaders = new Headers();
  const pass = ["content-type", "content-disposition", "cache-control", "content-security-policy", "x-content-type-options", "etag", "retry-after", "x-ratelimit-limit", "x-ratelimit-remaining"];
  for (const h of pass) {
    const v = response.headers.get(h);
    if (v) outHeaders.set(h, v);
  }
  if (!outHeaders.has("content-security-policy")) outHeaders.set("content-security-policy", contentSecurityPolicy);
  outHeaders.set("X-Request-Id", requestId);

  console.log(`[proxy] ${method} /api/v1/${path} → ${response.status} ${Date.now() - started}ms`);
  const res = new NextResponse(response.body, { status: response.status, headers: outHeaders });
  if (refreshed) sessionCookies(res, refreshed, isSecure(request));
  return res;
}

async function handler(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return forward(request, path);
}

export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE, handler as HEAD, handler as OPTIONS };
