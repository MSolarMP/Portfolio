import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
// Public images are served from Supabase Storage's CDN.
const storageOrigin = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).origin : "";
const turnstile = "https://challenges.cloudflare.com";

/**
 * Content-Security-Policy. Scripts are limited to this site and Cloudflare Turnstile.
 * 'unsafe-inline' stays for scripts because Next's inline bootstrap and the Plain view
 * script would otherwise need per-request nonces, which would make every page dynamic.
 * The rest still blocks the usual tricks: framing, <base> hijacking, plugins, forms
 * posting elsewhere and images from unknown hosts.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} ${turnstile}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${storageOrigin}`.trim(),
  // Quest videos play from Storage; the admin uploads them there directly (signed URL).
  `media-src 'self' ${storageOrigin}`.trim(),
  "font-src 'self'",
  ["connect-src 'self'", storageOrigin, dev && "ws:"].filter(Boolean).join(" "),
  `frame-src ${turnstile}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Enables forbidden() / unauthorized() for role checks in the admin.
    authInterrupts: true,
    // Media uploads go through a server action. The default cap is 1 MB;
    // Vercel rejects anything over 4.5 MB regardless.
    serverActions: { bodySizeLimit: "4mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
