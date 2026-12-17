import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: "https://taskora-api-dxws.onrender.com/api/:path*" }];
  },
};

export default nextConfig;
