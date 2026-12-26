import { defineConfig, devices } from "@playwright/test"
export default defineConfig({
  testDir: "./e2e",
  outputDir: "./artifacts/results",
  workers: 1,
  timeout: 45_000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    // La CSP solo permite wss: y el broker de QA es ws:.
    bypassCSP: true,
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
    channel: "chromium-headless-shell",
  },
})
