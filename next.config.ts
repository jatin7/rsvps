import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for our own server (ADR-001).
  output: "standalone",
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Tailwind CSS, through the loader the Next.js docs call for.
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
};

export default nextConfig;
