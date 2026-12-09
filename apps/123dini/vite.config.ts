import { defaultClientConditions, defineConfig } from "vite";

// "source" makes the lovely-nodes workspace packages resolve to their TypeScript
// sources, so the app always runs on the library as it is in this repository.
export default defineConfig({
  resolve: { conditions: ["source", ...defaultClientConditions] },
});
