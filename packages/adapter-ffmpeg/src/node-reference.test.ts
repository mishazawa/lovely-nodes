import { labelInitials } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { ffmpegNodeReference } from "./node-reference.js";
import { ffmpegNodeTypes } from "./node-types.js";

describe("ffmpeg node documentation", () => {
  it("gives every node type a label, a description and a Tab submenu, and every parm help", () => {
    for (const nodeType of ffmpegNodeTypes) {
      expect(nodeType.label, nodeType.type).toBeTruthy();
      expect(nodeType.category, nodeType.type).toBeTruthy();
      expect(nodeType.description, nodeType.type).toBeTruthy();
      for (const parm of nodeType.parms) expect(parm.help, `${nodeType.type} ${parm.name}`).toBeTruthy();
    }
  });

  it("uses each label and each set of initials once, so Tab finds every node apart", () => {
    const labels = ffmpegNodeTypes.map((nodeType) => nodeType.label ?? "");
    expect(new Set(labels).size).toBe(labels.length);
    const initials = labels.map(labelInitials);
    expect(new Set(initials).size).toBe(initials.length);
  });

  it("keeps docs/nodes/ffmpeg.md equal to the generated reference", async () => {
    await expect(ffmpegNodeReference()).toMatchFileSnapshot("../../../docs/nodes/ffmpeg.md");
  });
});
