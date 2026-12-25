import { defineConfig } from "@playwright/test";

const external = process.env.BASE_URL;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 4,
  timeout: 20_000,
  use: {
    baseURL: external ?? "http://localhost:5199",
    // Uses the installed Google Chrome, so no browser download is needed.
    channel: "chrome",
    viewport: { width: 1100, height: 800 },
  },
  webServer: external
    ? undefined
    : {
        command: "npx vite --mode ssr --port 5199 --strictPort",
        url: "http://localhost:5199",
        reuseExistingServer: true,
      },
});
