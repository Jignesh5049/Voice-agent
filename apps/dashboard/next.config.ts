import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    const apiUrl = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL;
    if (!apiUrl) return [];
    const baseUrl = apiUrl.replace(/\/(v1\/api|api\/v1)\/?$/, "");
    return [
      {
        source: "/v1/api/:path*",
        destination: `${baseUrl}/api/v1/:path*`,
      },
      {
        source: "/api/v1/:path*",
        destination: `${baseUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
