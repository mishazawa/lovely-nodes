import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// "source" makes workspace packages resolve to their TypeScript sources.
export default defineConfig({
  resolve: { conditions: ["source", ...defaultServerConditions] },
  ssr: { resolve: { conditions: ["source", ...defaultServerConditions] } },
  test: {
    include: ["packages/*/src/**/*.test.ts", "playground/src/**/*.test.ts"],
    environment: "node",
  },
});
