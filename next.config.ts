import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.nexar.com",
      },
    ],
  },
};

export default nextConfig;
