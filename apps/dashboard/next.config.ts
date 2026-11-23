import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    const apiUrl = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL;
    if (!apiUrl) return [];
    return [
      {
        source: "/v1/api/:path*",
        destination: `${apiUrl.replace(/\/(v1\/api|api\/v1)\/?$/, "")}/v1/api/:path*`,
      },
      {
        source: "/api/v1/:path*",
        destination: `${apiUrl.replace(/\/(v1\/api|api\/v1)\/?$/, "")}/v1/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
