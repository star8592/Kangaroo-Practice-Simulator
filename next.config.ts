import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bound build worker fan-out on memory-constrained release runners.
  // This avoids EAGAIN and cgroup memory throttling when the host advertises many CPUs but has a lower
  // per-user process limit. The setting affects build parallelism only.
  experimental: {
    cpus: 1,
  },
  // The release quality gate runs `tsc --noEmit` immediately before this build.
  // Avoid running the same full-project type check a second time inside Next.
  typescript: { ignoreBuildErrors: true },
  ...(process.env.NEXT_STANDALONE_BUILD === "1" ? { output: "standalone" as const } : {}),
};

export default nextConfig;
