import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// "source" makes workspace packages resolve to their TypeScript sources.
export default defineConfig({
  resolve: { conditions: ["source", ...defaultServerConditions] },
  ssr: { resolve: { conditions: ["source", ...defaultServerConditions] } },
  test: {
    include: ["packages/*/src/**/*.test.ts", "playground/src/**/*.test.ts"],
    environment: "node",
    // `npm run bench`: timings on large graphs, kept out of `npm test`. Sources run
    // through Vite's module runner, whose export getters add a constant factor to every
    // timing; compare sizes and operations, not absolute numbers with other tools.
    benchmark: { include: ["packages/*/src/**/*.bench.ts"], suppressExportGetterWarnings: true },
  },
});
