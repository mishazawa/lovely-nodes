import { defaultClientConditions, defineConfig } from "vite";

// "source" resolves @lovely-nodes/* to their TypeScript sources, and fs.allow lets the
// dev server read them from the sibling checkout. Both go when we switch to npm
// (docs/adr/0001-foundations.md, "Depending on lovely-nodes").
export default defineConfig({
  resolve: { conditions: ["source", ...defaultClientConditions] },
  server: { fs: { allow: [".", "../lovely-nodes"] } },
});
