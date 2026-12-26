import { defineConfig, devices } from "@playwright/test"
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./global-setup.ts",
  outputDir: "./artifacts/results",
  workers: 1,
  timeout: 45_000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
    channel: "chromium-headless-shell",
  },
})
