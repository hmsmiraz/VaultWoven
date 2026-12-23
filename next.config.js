module.exports = {
  devIndicators: false,
  ...(process.env.VW_CONTAINER === "1"
    ? {
        output: "standalone",
        async rewrites() {
          return [
            {
              source: "/local-files/:path*",
              destination: "http://api:8100/files/:path*",
            },
          ];
        },
      }
    : {}),
  outputFileTracingExcludes: {
    "/*": ["./.local/**/*"],
    "/api/relay": ["./.local/**/*"],
  },
  async headers() {
    return [
      {
        source: "/share",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
  // Only the loopback development build uses the local Telegram application.
  env:
    process.env.NODE_ENV === "development"
      ? {
          NEXT_PUBLIC_TG_ID: process.env.TELEGRAM_API_ID || "",
          NEXT_PUBLIC_TG_HASH: process.env.TELEGRAM_API_HASH || "",
        }
      : process.env.VW_CONTAINER === "1"
        ? { NEXT_PUBLIC_COMPOSE: "1" }
        : {},
  turbopack: {
    rules: {
      "**/@fuman/utils/encodings/base64.js": {
        condition: "browser",
        loaders: ["./scripts/browser-base64.cjs"],
      },
    },
  },
};
