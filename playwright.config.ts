import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:5198",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.CI ? "chrome" : undefined } }],
  webServer: {
    command: "npm exec vite -- --host 127.0.0.1 --port 5198 --strictPort",
    url: "http://127.0.0.1:5198",
    env: {
      VITE_SUPABASE_URL: "https://fixture.supabase.co",
      VITE_SUPABASE_ANON_KEY: "synthetic-publishable-key",
    },
    reuseExistingServer: false,
  },
});
