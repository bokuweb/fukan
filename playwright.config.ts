import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  use: {
    baseURL: "http://localhost:5197",
    channel: process.env.CHROME_CHANNEL,
  },
  webServer: {
    command: "npm run dev -- --port 5197 --strictPort",
    url: "http://localhost:5197",
    reuseExistingServer: true,
  },
});
