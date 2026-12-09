import { describe, expect, it } from "vitest";
import { nodeTypes, operationOf } from "../adapter/index.js";
import { cook, EMPTY_COOK_CACHE } from "../cook/index.js";
import { EXAMPLES, exampleFileName, exampleScene } from "./examples.js";
import { openScene, sceneText } from "./sceneFile.js";

describe("example scenes", () => {
  it("have unique ids and file names", () => {
    expect(new Set(EXAMPLES.map((example) => example.id)).size).toBe(EXAMPLES.length);
    expect(exampleFileName(EXAMPLES[0] ?? EXAMPLES[1]!)).toMatch(/\.123dini\.json$/);
  });

  for (const example of EXAMPLES) {
    it(`${example.title} cooks without problems to some geometry, and saves and opens again`, () => {
      const { graph, editor } = exampleScene(example, nodeTypes);
      const result = cook(graph, `/${example.display}`, EMPTY_COOK_CACHE, operationOf);
      expect(result.problems).toEqual([]);
      expect(result.geometry?.primitives.count).toBeGreaterThan(0);
      expect(Object.keys(editor.layout).sort()).toEqual(Object.keys(graph.nodes).sort());
      expect(openScene(sceneText(graph, editor), nodeTypes).ok).toBe(true);
    });
  }
});
