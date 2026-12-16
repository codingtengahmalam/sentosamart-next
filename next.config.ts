import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  // Loaded from node_modules at runtime rather than bundled (streaming exports).
  serverExternalPackages: ["exceljs", "pg-cursor"],
  // The PDF Report's fonts, read from disk by lib/reports/pdf.tsx.
  outputFileTracingIncludes: {
    "/api/laporan": ["./lib/reports/fonts/*.ttf"],
    "/laporan/**": ["./lib/reports/fonts/*.ttf"],
    "/kontrol": ["./lib/reports/fonts/*.ttf"],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
