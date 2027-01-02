import { defineConfig } from "@playwright/test";

const outputDir = process.env.WALKTHROUGH_OUTPUT_DIR ?? "walkthrough-output";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: `${outputDir}/test-results`,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.WALKTHROUGH_BASE_URL ?? "http://localhost:8787",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
