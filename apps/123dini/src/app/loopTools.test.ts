import { blocksOf, validate } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { nodeTypes, operationOf } from "../adapter/index.js";
import { EMPTY_COOK_CACHE, cook } from "../cook/index.js";
import { LOOP_TOOLS } from "./loopTools.js";

describe("loop tools", () => {
  it("are whole blocks lovely-nodes accepts: a begin wired to the end, an unwired metadata beside", () => {
    for (const tool of LOOP_TOOLS) {
      const { graph } = tool.fragment;
      expect(validate(graph, nodeTypes), tool.label).toEqual([]);
      expect(blocksOf(graph, "/", nodeTypes)).toEqual([{ end: "/foreach_end1", begin: "/foreach_begin1", metas: ["/foreach_count1"], body: [] }]);
    }
  });

  it("cook with an empty body: the For Loop with Feedback passes its input through", () => {
    const tool = LOOP_TOOLS.find((candidate) => candidate.name === "forloopfeedback");
    if (tool === undefined) throw new Error("no tool");
    const result = cook(tool.fragment.graph, "/foreach_end1", EMPTY_COOK_CACHE, operationOf);
    expect(result.problems).toEqual([]);
    expect(result.geometry?.points.count).toBe(0);
  });
});
