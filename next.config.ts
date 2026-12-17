import type { NextConfig } from "next";

const rustKeaiOrigin = (
  process.env.SOCTHINK_RUST_KEAI_INTERNAL_URL
  || process.env.SOCTHINK_RUST_CATALOG_INTERNAL_URL
  || "http://127.0.0.1:37871"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  ...(process.env.NEXT_STANDALONE_BUILD === "1" ? { output: "standalone" as const } : {}),
  async rewrites() {
    return [
      {
        source: "/api/keai/:path*",
        destination: rustKeaiOrigin + "/v1/keai/:path*",
      },
    ];
  },
};

export default nextConfig;
