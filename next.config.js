module.exports = {
  devIndicators: false,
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
      : {},
  turbopack: {
    rules: {
      "**/@fuman/utils/encodings/base64.js": {
        condition: "browser",
        loaders: ["./browser-base64.cjs"],
      },
    },
  },
};
