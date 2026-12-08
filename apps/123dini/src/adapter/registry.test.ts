import { DOT_TYPE, SUBNET_TYPE, getNodeType, holdsValue, nodeReferenceMarkdown } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { DECLARATIONS, OPERATIONS, attribWrangle, fileCache, merge, testGeometry } from "../operations/index.js";
import { nodeTypeOf, nodeTypeRefOf } from "./nodeType.js";
import { declarationOf, geometryNodeTypes, nodeTypes, operationOf } from "./registry.js";

describe("node types from declarations", () => {
  it("names every type sop::<name>::v1", () => {
    expect(geometryNodeTypes.map((type) => type.type)).toEqual([
      "sop::add::v1",
      "sop::attribcreate::v1",
      "sop::attribpromote::v1",
      "sop::attribtransfer::v1",
      "sop::attribwrangle::v1",
      "sop::blast::v1",
      "sop::block_begin::v1",
      "sop::block_end::v1",
      "sop::block_meta::v1",
      "sop::bound::v1",
      "sop::box::v1",
      "sop::circle::v1",
      "sop::clip::v1",
      "sop::copytopoints::v1",
      "sop::curve::v1",
      "sop::divide::v1",
      "sop::file::v1",
      "sop::filecache::v1",
      "sop::fuse::v1",
      "sop::grid::v1",
      "sop::groupcreate::v1",
      "sop::line::v1",
      "sop::measure::v1",
      "sop::merge::v1",
      "sop::mirror::v1",
      "sop::normal::v1",
      "sop::null::v1",
      "sop::polybevel::v1",
      "sop::polyextrude::v1",
      "sop::reverse::v1",
      "sop::scatter::v1",
      "sop::sort::v1",
      "sop::sphere::v1",
      "sop::subdivide::v1",
      "sop::sweep::v1",
      "sop::switch::v1",
      "sop::testgeometry::v1",
      "sop::torus::v1",
      "sop::tube::v1",
      "sop::uvproject::v1",
      "sop::uvtransform::v1",
      "sop::xform::v1",
    ]);
  });

  it("maps Merge to a geometry multi-input with no fixed inputs", () => {
    const type = nodeTypeOf(merge.declaration);
    expect(type.inputs).toEqual([]);
    expect(type.multiInput).toEqual({ accepts: ["geometry"], label: "Geometry", min: 0 });
    expect(nodeTypeOf(attribWrangle.declaration).multiInput).toBeUndefined();
  });

  it("maps the wrangle's inputs, required count, output and parms", () => {
    const type = nodeTypeOf(attribWrangle.declaration);
    expect(type.inputs).toHaveLength(4);
    expect(type.inputs.every((input) => input.accepts.join() === "geometry")).toBe(true);
    expect(type.minInputs).toBe(1);
    expect(type.outputs).toEqual([{ type: "geometry", label: "Geometry" }]);
    const runOver = type.parms.filter(holdsValue).find((parm) => parm.name === "class");
    expect(runOver).toMatchObject({ type: "menu", default: "points" });
    expect(runOver?.menuItems).toEqual(["detail", "primitives", "points", "vertices"]);
    expect(runOver?.menuLabels).toHaveLength(4);
    expect(type.parms.find((parm) => parm.name === "snippet")).toMatchObject({ type: "string" });
  });

  it("labels the wrangle's inputs Input 1 … Input 4, with what each is for as help", () => {
    const type = nodeTypeOf(attribWrangle.declaration);
    expect(type.inputs.map((input) => input.label)).toEqual(["Input 1", "Input 2", "Input 3", "Input 4"]);
    expect(type.inputs.every((input) => (input.help ?? "").length > 0)).toBe(true);
  });

  it("adds a declaration's buttons after its parms, as button templates with no value", () => {
    const type = nodeTypeOf(fileCache.declaration);
    expect(type.parms.map((parm) => [parm.name, parm.type])).toEqual([
      ["loadfromcache", "toggle"],
      ["cachename", "string"],
      ["savetocache", "button"],
    ]);
    expect(type.parms[2]).toEqual({ name: "savetocache", label: "Save to Cache", type: "button", help: expect.any(String) });
  });

  it("marks the wrangle's snippet parm multiline and no other parm", () => {
    const type = nodeTypeOf(attribWrangle.declaration);
    expect(type.parms.filter(holdsValue).find((parm) => parm.name === "snippet")?.multiline).toBe(true);
    const others = geometryNodeTypes.flatMap((nodeType) =>
      nodeType.parms.filter(holdsValue).filter((parm) => !(nodeType.type === type.type && parm.name === "snippet")),
    );
    expect(others.length).toBeGreaterThan(0);
    for (const parm of others) expect(parm.multiline, parm.name).toBeUndefined();
  });

  it("gives a type with no inputs no required inputs", () => {
    const type = nodeTypeOf(testGeometry.declaration);
    expect(type.inputs).toEqual([]);
    expect(type.minInputs).toBe(0);
  });

  it("registers ours together with core's subnets and dots", () => {
    expect(getNodeType(nodeTypes, "sop::testgeometry::v1")).toBeDefined();
    expect(getNodeType(nodeTypes, SUBNET_TYPE)).toBeDefined();
    expect(getNodeType(nodeTypes, DOT_TYPE)).toBeDefined();
  });

  it("maps a type reference back to its operation", () => {
    for (const operation of OPERATIONS) expect(operationOf(nodeTypeRefOf(operation.declaration.name))).toBe(operation);
    expect(operationOf(SUBNET_TYPE)).toBeUndefined();
    expect(operationOf("sop::nothing::v1")).toBeUndefined();
  });

  it("lists every operation's declaration in the same order, and maps a reference to it", () => {
    expect(DECLARATIONS).toEqual(OPERATIONS.map((operation) => operation.declaration));
    for (const operation of OPERATIONS) expect(declarationOf(nodeTypeRefOf(operation.declaration.name))).toBe(operation.declaration);
    expect(declarationOf(SUBNET_TYPE)).toBeUndefined();
    expect(declarationOf("sop::nothing::v1")).toBeUndefined();
  });

  // Label initials may repeat (Box and Blast are both "b"), as in Houdini: Tab also
  // finds a type by its name and aliases.
  it("every type has a label and description, and every parm help", () => {
    for (const type of Object.values(nodeTypes)) {
      expect(type.label, type.type).toBeTruthy();
      expect(type.description, type.type).toBeTruthy();
      for (const parm of type.parms) expect(parm.help, `${type.type} ${parm.name}`).toBeTruthy();
    }
  });

  it("keeps docs/nodes/sop.md equal to the generated reference", async () => {
    const page = nodeReferenceMarkdown(geometryNodeTypes, {
      title: "Geometry nodes",
      intro: "Every node 123dini registers besides lovely-nodes' subnets and dots. Generated from the operation declarations by `src/adapter/registry.test.ts`; do not edit by hand.",
    });
    await expect(page).toMatchFileSnapshot("../../docs/nodes/sop.md");
  });
});
