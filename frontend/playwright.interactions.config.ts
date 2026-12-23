import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Components with live HTTP/media lifetimes are exercised without a backend,
// credentials, static demo build, or modifications to the demo test server.
export default defineConfig({
  testDir: "./interaction-tests",
  testMatch: /interaction\.spec\.ts/,
  workers: 1,
  timeout: 30_000,
  reporter: "line",
  outputDir: join(tmpdir(), "township-interaction-results"),
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:4188",
    contextOptions: { reducedMotion: "reduce" },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4188 --strictPort",
    url: "http://127.0.0.1:4188",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
