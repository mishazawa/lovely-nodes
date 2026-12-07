// Enforces the dependency rules of docs/ARCHITECTURE.md ("Layers") on import
// statements. The other half, no DOM or WebGL in the headless layers, is enforced by
// tsconfig.headless.json (`npm run typecheck`).
import { describe, expect, it } from "vitest";

const LAYERS = ["geometry", "snippet", "operations", "cook", "adapter", "viewport", "app"] as const;
type Layer = (typeof LAYERS)[number];

/** Which other layers and packages each layer may import. */
const ALLOWED: Readonly<Record<Layer, readonly string[]>> = {
  geometry: [],
  snippet: ["geometry"],
  operations: ["geometry", "snippet"],
  cook: ["geometry", "operations", "snippet", "@lovely-nodes/core"],
  adapter: ["geometry", "operations", "@lovely-nodes/core"],
  viewport: ["geometry", "twgl.js", "gl-matrix"],
  app: ["geometry", "snippet", "operations", "cook", "adapter", "viewport", "@lovely-nodes/core", "@lovely-nodes/editor"],
};

const sources = import.meta.glob<string>(["./**/*.ts", "!./layers.test.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const IMPORT = /(?:^|\n)\s*(?:import|export)\b[^'"]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']/g;

/** Every module specifier a source file imports or re-exports from. */
function importsOf(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(IMPORT)) {
    const specifier = match[1] ?? match[2];
    if (specifier !== undefined) found.push(specifier);
  }
  return found;
}

/** The layer a file under src/ belongs to, or undefined for a file at the top. */
function layerOf(file: string): Layer | undefined {
  const top = file.split("/")[1];
  return LAYERS.find((layer) => layer === top);
}

/** The layer or package an import from `file` points at; undefined inside the same layer. */
function targetOf(file: string, specifier: string): string | undefined {
  if (!specifier.startsWith(".")) {
    const parts = specifier.split("/");
    return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
  }
  const resolved = new URL(specifier, `file:///src/${file.slice(2)}`).pathname; // /src/<layer>/...
  return resolved.split("/")[2];
}

describe("layer dependency rules", () => {
  it("parses import and export forms", () => {
    const source = [
      'import { a } from "./a.js";',
      'import type { B } from "../geometry/index.js";',
      'export { c } from "@lovely-nodes/core";',
      'import "./side-effect.js";',
    ].join("\n");
    expect(importsOf(source)).toEqual(["./a.js", "../geometry/index.js", "@lovely-nodes/core", "./side-effect.js"]);
  });

  it("every source file lives in a layer", () => {
    const outside = Object.keys(sources).filter((file) => layerOf(file) === undefined);
    expect(outside).toEqual([]);
  });

  it("each layer imports only what it may", () => {
    const violations: string[] = [];
    for (const [file, source] of Object.entries(sources)) {
      const layer = layerOf(file);
      if (layer === undefined) continue;
      for (const specifier of importsOf(source)) {
        const target = targetOf(file, specifier);
        if (target === undefined || target === layer) continue;
        if (target === "vitest" && file.endsWith(".test.ts")) continue; // tests may import their runner
        if (!ALLOWED[layer].includes(target)) violations.push(`${file} imports ${specifier} (${layer} → ${target})`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("another layer is imported only through its index.ts", () => {
    const violations: string[] = [];
    for (const [file, source] of Object.entries(sources)) {
      const layer = layerOf(file);
      for (const specifier of importsOf(source)) {
        if (!specifier.startsWith(".")) continue;
        const target = targetOf(file, specifier);
        if (target === layer) continue;
        if (!specifier.endsWith(`/${target}/index.js`)) violations.push(`${file} imports ${specifier}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
