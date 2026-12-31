/** Where to go after signing in. The value comes from the address bar, so only a path on this site counts. */
export function samePath(value: string | null, fallback = "/discover"): string {
  if (!value || !value.startsWith("/") || /[\\\u0000-\u001f]/.test(value)) return fallback;
  const url = new URL(value, "http://here.invalid");
  if (url.origin !== "http://here.invalid" || url.pathname.startsWith("/auth/")) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** True unless the browser says another website sent this request. */
export function fromThisSite(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const origin = headers.get("origin");
  if (!origin) return true; // not a browser, so there are no cookies to abuse
  try {
    return new URL(origin).host === (headers.get("x-forwarded-host") ?? headers.get("host"));
  } catch {
    return false;
  }
}
