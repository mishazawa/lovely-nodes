import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// "source" resolves @lovely-nodes/* to their TypeScript sources (see vite.config.ts).
export default defineConfig({
  resolve: { conditions: ["source", ...defaultServerConditions] },
  ssr: { resolve: { conditions: ["source", ...defaultServerConditions] } },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
