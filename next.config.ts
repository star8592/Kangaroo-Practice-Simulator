import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bound static-generation worker fan-out on shared build hosts.
  // This avoids EAGAIN when the host advertises many CPUs but has a lower
  // per-user process limit. The setting affects build parallelism only.
  experimental: {
    cpus: 2,
  },
  ...(process.env.NEXT_STANDALONE_BUILD === "1" ? { output: "standalone" as const } : {}),
};

export default nextConfig;
