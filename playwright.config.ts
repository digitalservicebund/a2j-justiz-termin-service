import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { defineConfig, devices } from "@playwright/test";

import { requireEnv } from "./app/lib/infra/env.ts";
import { BASE_PATH } from "./app/lib/web/base-path.ts";

// e2e/run.sh points E2E_ENV_FILE at a copy with shifted ports when it runs in a worktree slot.
const environmentFile = process.env.E2E_ENV_FILE ?? new URL("./.env.e2e", import.meta.url);
const environment = parseEnv(readFileSync(environmentFile, "utf8"));
Object.assign(process.env, environment);
const baseURL = requireEnv("BASE_URL");

function findLocalChrome(): string | undefined {
  const knownPaths = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ];
  const knownPath = knownPaths.find((path) => existsSync(path));
  if (knownPath) return knownPath;

  for (const command of ["google-chrome", "google-chrome-stable"]) {
    const result = spawnSync("which", [command], { encoding: "utf8" });
    if (result.status === 0 && result.stdout.trim()) return result.stdout.trim();
  }
  return undefined;
}

const chromePath = findLocalChrome();

// The other browsers run every weekday morning (.github/workflows/e2e-browsers.yml), not on every
// change. Each workflow job selects one of them with --project. WebKit stands in for Safari, and
// the phones are emulated: viewport, touch and user agent, not the real mobile browsers.
const otherBrowsers = process.env.E2E_ALL_BROWSERS
  ? [
      { name: "firefox", use: devices["Desktop Firefox"] },
      { name: "webkit", use: devices["Desktop Safari"] },
      { name: "edge", use: { ...devices["Desktop Edge"], channel: "msedge" } },
      { name: "iphone", use: devices["iPhone 17"] },
      { name: "pixel", use: devices["Pixel 9"] },
    ]
  : [];

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? "75%" : "50%",
  timeout: 30_000,
  // On CI the github reporter turns each failure into an annotation on the pull request.
  reporter: [
    ["list"],
    ["html", { open: "never" }],
    ...(process.env.CI ? [["github"] as const] : []),
  ],
  use: {
    baseURL,
    // The app has to work without JavaScript, so every spec runs with it switched off.
    javaScriptEnabled: false,
    trace: "retain-on-failure",
    // A screenshot of every failed attempt, retries included, and a video of every retry, to see
    // what a flaky test did. Only retries are recorded, so a run without retries pays nothing.
    screenshot: "only-on-failure",
    video: "on-all-retries",
    // As Traefik sets it. The fixtures give every test an address of its own (e2e/fixtures.ts). No
    // Origin here: pages send the one of their browser; the request fixture sets it for the API.
    extraHTTPHeaders: { "X-Forwarded-For": "198.18.0.1" },
  },
  projects: [
    {
      name: chromePath ? "chrome" : "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(chromePath ? { channel: "chrome", launchOptions: { executablePath: chromePath } } : {}),
      },
    },
    ...otherBrowsers,
  ],
  webServer: {
    command: "node server.js",
    url: `${baseURL}${BASE_PATH}/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
});
