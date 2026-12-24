import type { CapacitorConfig } from "@capacitor/cli";
export default {
  appId: "app.vaultwoven.mobile",
  appName: "VaultWoven",
  webDir: "www",
  android: { allowMixedContent: false, loggingBehavior: "none" }
} satisfies CapacitorConfig;
