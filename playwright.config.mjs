import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.RECLUB_TEST_PORT || 4173);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const CHANNEL = process.env.PW_CHANNEL || "msedge";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 10000 },
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    headless: true,
    channel: CHANNEL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure"
  },
  webServer: {
    command: "node tests/support/static-server.mjs",
    url: BASE_URL + "/index.html",
    // Always use the local demo-config server. Never reuse an unrelated server
    // that might be configured against a hosted Supabase project.
    reuseExistingServer: false,
    timeout: 30000,
    env: {
      RECLUB_TEST_PORT: String(PORT),
      RECLUB_TEST_DEMO: "1"
    }
  },
  projects: [
    {
      name: "e2e",
      testIgnore: /responsive\.spec\.mjs/
    },
    {
      name: "responsive",
      testMatch: /responsive\.spec\.mjs/
    }
  ]
});
