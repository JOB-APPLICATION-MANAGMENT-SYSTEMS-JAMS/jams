import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./src/lib/csp";

const production = process.env.NODE_ENV === "production";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: { optimizePackageImports: ["lucide-react"] },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Headers set here replace a route's own, and /api/proxy passes on stricter policies
      // for uploaded files, so it sets its own. The dev server needs eval and a websocket.
      ...(production ? [{ source: "/((?!api/proxy/).*)", headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy }] }] : []),
      // a stale worker would pin people to an old release
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};

export default nextConfig;
