import { existsSync } from "node:fs";
import { playwright } from "@vitest/browser-playwright";
import { chromium } from "playwright";
import { defaultServerConditions } from "vite";
import { defineConfig, type TestProjectConfiguration } from "vitest/config";

/** Tests that need a real browser (DOM, WebGL2): `*.dom.test.ts` (ADR 0007). Everything else runs headless in Node. */
const DOM_TESTS = "src/**/*.dom.test.ts";

// The DOM tests run in Playwright's Chromium, installed once per machine with
// `npx playwright install chromium`. Where it is absent they are left out, and we say
// so, so a skip is never silent.
const chromiumInstalled = existsSync(chromium.executablePath());
if (!chromiumInstalled) {
  console.warn("DOM tests (*.dom.test.ts) are skipped: Playwright's Chromium is not installed. Run `npx playwright install chromium`.");
}

const nodeTests: TestProjectConfiguration = {
  extends: true,
  test: {
    name: "node",
    include: ["src/**/*.test.ts"],
    exclude: [DOM_TESTS, "**/node_modules/**"],
    environment: "node",
  },
};

const domTests: TestProjectConfiguration = {
  extends: true,
  test: {
    name: "dom",
    include: [DOM_TESTS],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
      screenshotFailures: false,
    },
  },
};

// "source" resolves @lovely-nodes/* to their TypeScript sources (see vite.config.ts).
export default defineConfig({
  resolve: { conditions: ["source", ...defaultServerConditions] },
  ssr: { resolve: { conditions: ["source", ...defaultServerConditions] } },
  test: {
    projects: chromiumInstalled ? [nodeTests, domTests] : [nodeTests],
  },
});
