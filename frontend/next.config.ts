import os from "node:os";
import path from "node:path";
import type { NextConfig } from "next";

// Windows opens the app through the WSL IP (start.sh binds 0.0.0.0). Next's dev server blocks its
// hot-reload socket for any host but localhost, and without it the page never becomes interactive.
const localIps = Object.values(os.networkInterfaces())
  .flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal)
  .map((i) => i!.address);

const nextConfig: NextConfig = {
  allowedDevOrigins: localIps,
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators: false,
  turbopack: {
    // pin the project root so a stray lockfile in a parent folder is never picked up
    root: path.resolve(process.cwd()),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
