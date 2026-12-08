import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  compress: true,
  /** 仅带内容指纹的公开静态资源长缓存；HTML重新校验，业务和会话不缓存。 */
  async headers() {
    return [
      {
        source: "/desktop-sync",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Content-Security-Policy", value: "frame-ancestors http://127.0.0.1:8809 http://localhost:8809" },
          { key: "X-Gbos-Desktop-Sync", value: "1" },
        ],
      },
      {
        source: "/portal/assets/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/brand/media/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/globe/cache/:path*",
        headers: [
          // 仅公开大屏静态文件允许无凭据跨源读取，供 opaque-origin 沙箱上传 WebGL 纹理。
          { key: "Access-Control-Allow-Origin", value: "*" },
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      ...["/", "/login", "/portal/wisdom.html", "/globe/globe.html"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      })),
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/portal/wisdom.html" },
        { source: "/login", destination: "/portal/wisdom.html" },
        { source: "/vehicles/:id", destination: "/portal/wisdom.html" },
      ],
    };
  },
  async redirects() {
    return [
      { source: "/workspace/:path*", destination: "/index", permanent: false },
    ];
  },
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  turbopack: {},
  webpack(config) {
    config.watchOptions = {
      ...config.watchOptions,
      ignored:
        /(^|[\\/])(node_modules|\.git|\.next|\.tmp[^\\/]*|\.prof[^\\/]*|\.p2-[^\\/]*|\.pm-[^\\/]*|\.shots)([\\/]|$)/,
    };
    return config;
  },
};

export default nextConfig;
