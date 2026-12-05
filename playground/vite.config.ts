import { defaultClientConditions, defineConfig } from "vite";

// "source" makes workspace packages resolve to their TypeScript sources, so the
// playground needs no library build step.
export default defineConfig({
  resolve: { conditions: ["source", ...defaultClientConditions] },
});
