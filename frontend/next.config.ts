import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The first UI's URLs, kept working.
  async redirects() {
    return [
      { source: "/create", destination: "/new", permanent: true },
      { source: "/projects", destination: "/videos", permanent: true },
      { source: "/projects/:id", destination: "/videos/:id", permanent: true },
    ];
  },
  cacheComponents: true,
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
