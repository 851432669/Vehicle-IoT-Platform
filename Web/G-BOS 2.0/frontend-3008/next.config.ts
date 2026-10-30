import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  turbopack: {},
  webpack(config) {
    config.watchOptions = {
      ...config.watchOptions,
      ignored: /(^|[\\/])(node_modules|\.git|\.next|\.tmp[^\\/]*|\.prof[^\\/]*|\.p2-[^\\/]*|\.pm-[^\\/]*|\.shots)([\\/]|$)/,
    };
    return config;
  },
};

export default nextConfig;
