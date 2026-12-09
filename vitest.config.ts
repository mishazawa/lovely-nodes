import { existsSync } from "node:fs";
import { playwright } from "@vitest/browser-playwright";
import { chromium } from "playwright";
import { defaultServerConditions } from "vite";
import { defineConfig, type TestProjectConfiguration } from "vitest/config";

/** Tests that need a real browser: `*.dom.test.ts` (ADR 0025). Everything else runs headless in Node. */
const DOM_TESTS = ["packages/*/src/**/*.dom.test.ts", "apps/*/src/**/*.dom.test.ts"];

// The DOM tests run in Playwright's Chromium, installed once per machine with
// `npx playwright install chromium`. Where it is absent (CI), they are left out, as the
// ffmpeg integration tests are without ffmpeg: say so, so a skip is never silent.
const chromiumInstalled = existsSync(chromium.executablePath());
if (!chromiumInstalled) {
  console.warn("DOM tests (*.dom.test.ts) are skipped: Playwright's Chromium is not installed. Run `npx playwright install chromium`.");
}

const nodeTests: TestProjectConfiguration = {
  extends: true,
  test: {
    name: "node",
    include: ["packages/*/src/**/*.test.ts", "playground/src/**/*.test.ts", "apps/*/src/**/*.test.ts"],
    exclude: [...DOM_TESTS, "**/node_modules/**"],
    environment: "node",
  },
};

const domTests: TestProjectConfiguration = {
  extends: true,
  test: {
    name: "dom",
    include: DOM_TESTS,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
      screenshotFailures: false,
    },
  },
};

// "source" makes workspace packages resolve to their TypeScript sources.
export default defineConfig({
  resolve: { conditions: ["source", ...defaultServerConditions] },
  ssr: { resolve: { conditions: ["source", ...defaultServerConditions] } },
  test: {
    projects: chromiumInstalled ? [nodeTests, domTests] : [nodeTests],
    // `npm run bench`: timings on large graphs, kept out of `npm test`. Sources run
    // through Vite's module runner, whose export getters add a constant factor to every
    // timing; compare sizes and operations, not absolute numbers with other tools.
    benchmark: { include: ["packages/*/src/**/*.bench.ts"], suppressExportGetterWarnings: true },
  },
});
