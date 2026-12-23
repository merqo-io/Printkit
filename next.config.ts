import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,

  // The label rasterizer (src/lib/label-raster.ts) uses a native module,
  // which Turbopack cannot bundle, and reads its fonts from disk at run
  // time, which file tracing cannot see. Both are declared here so every
  // route that renders a label ships with them.
  serverExternalPackages: ["@napi-rs/canvas"],
  outputFileTracingIncludes: {
    "/api/**/*": ["./src/assets/fonts/**"],
    // Server actions under the dashboard render too (saving a label design).
    "/dashboard/**/*": ["./src/assets/fonts/**"],
  },
  // sharp is only next's optional peer; Vercel optimizes images itself, so keep its binary out of every function.
  outputFileTracingExcludes: {
    "*": ["node_modules/@img/**", "node_modules/sharp/**"],
  },

  images: {
    remotePatterns: [
      { protocol: "http", hostname: "127.0.0.1", port: "54321" },
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "*.googleusercontent.com" },
    ],
  },

  // The virtual printer moved under Printers. Redirects keep the query string
  // (for example ?location=) unless the destination sets its own.
  async redirects() {
    return [
      {
        source: "/dashboard/dev/virtual-printer",
        destination: "/dashboard/printers/virtual",
        permanent: true,
      },
    ];
  },

  async headers() {
    const isProd = process.env.NODE_ENV === "production";

    return [
      {
        source: "/(.*)",
        headers: [
          ...(isProd ? [{ key: "X-Frame-Options", value: "DENY" }] : []),
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          { key: "X-XSS-Protection", value: "0" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
