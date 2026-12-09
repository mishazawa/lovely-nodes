import { describe, expect, it } from "vitest";
import { boxDeclaration, mergeDeclaration, OPERATIONS } from "../operations/index.js";
import { nodeHelpIndex, nodeHelpPage } from "./nodeHelp.js";

describe("nodeHelpPage", () => {
  it("gives the description, inputs and one row per parm, a vector parm as one", () => {
    const page = nodeHelpPage(boxDeclaration);
    expect(page.title).toBe("Box");
    expect(page.description).toBe(boxDeclaration.description);
    const size = page.parms.find((row) => row.name === "size");
    expect(size).toMatchObject({ label: "Size", kind: "float×3", default: "1, 1, 1" });
    expect(page.parms.some((row) => row.name === "sizex")).toBe(false);
  });

  it("lists a multi-input after the fixed inputs", () => {
    const page = nodeHelpPage(mergeDeclaration);
    expect(page.inputs.at(-1)?.label).toMatch(/any number of wires/);
  });

  it("shows menu defaults by label and toggles as on or off", () => {
    const pages = OPERATIONS.map((operation) => nodeHelpPage(operation.declaration));
    const defaults = pages.flatMap((page) => page.parms.map((row) => row.default));
    expect(defaults).toContain("on");
    expect(defaults).toContain("off");
    expect(defaults).not.toContain("true");
  });
});

describe("nodeHelpIndex", () => {
  it("lists every node type by title with its first sentence", () => {
    const index = nodeHelpIndex(OPERATIONS.map((operation) => operation.declaration));
    expect(index).toHaveLength(OPERATIONS.length);
    expect(index.map((entry) => entry.title)).toEqual([...index.map((entry) => entry.title)].sort((a, b) => a.localeCompare(b)));
    for (const entry of index) expect(entry.summary.length).toBeGreaterThan(0);
  });
});
