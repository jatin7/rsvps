import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for our own server (ADR-001).
  output: "standalone",
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
