import { defineConfig } from "@playwright/test";

const API = "http://localhost:5100";
const WEB = "http://localhost:4173";

export default defineConfig({
  testDir: "./e2e",
  // One worker: the flows share seeded users, and a fresh database per run
  // means a cart left by one test cannot leak into the next.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  globalTeardown: "./e2e/global-teardown.js",
  use: {
    baseURL: WEB,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      name: "api",
      // --env-file beats backend/.env (dotenv does not override), so the run
      // can never point at the real Atlas database.
      command:
        "node --env-file=tests/e2e.env src/utils/seedE2E.js && node --env-file=tests/e2e.env src/server.js",
      cwd: "./backend",
      url: `${API}/health`,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      name: "web",
      command:
        "npm run build -- --mode e2e && npm run preview -- --mode e2e --port 4173 --strictPort",
      cwd: "./frontend",
      url: WEB,
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
