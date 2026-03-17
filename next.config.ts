import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Exclude exceljs from server-side bundles — it's only used client-side.
  // This prevents webpack from trying to bundle archiver/normalize-path on the server.
  serverExternalPackages: ["exceljs"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.nexar.com",
      },
    ],
  },
  webpack(config, { isServer }) {
    if (!isServer) {
      // Force client bundle to use the browser build (respects exceljs's browser field).
      config.resolve.alias = {
        ...config.resolve.alias,
        "exceljs": path.resolve("node_modules/exceljs/dist/exceljs.min.js"),
      };
    }
    return config;
  },
};

export default nextConfig;
