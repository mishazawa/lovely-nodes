// Test Geometry: outputs one of the fixed small geometries the headless tests use
// (ADR 0002, "A Test Geometry node"). A permanent node, as Houdini has its test
// geometry nodes.
import { FIXTURE_NAMES, fixtureByName, type FixtureName } from "../geometry/index.js";
import { cleanResult, menuToken, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";

const SHAPE_LABELS: Readonly<Record<FixtureName, string>> = {
  quad: "Quad",
  cube: "Cube",
  line: "Line of Points",
  grid: "Grid",
};

const shapeParm: ParmDeclaration = {
  name: "shape",
  label: "Shape",
  kind: "menu",
  default: "grid",
  menu: FIXTURE_NAMES.map((token) => ({ token, label: SHAPE_LABELS[token] })),
  help: "Which geometry to output: a unit quad (4 points), a unit cube (8 points, 6 quads), a line of 5 points with no primitives, or a 3 × 3 grid of points with 4 quads.",
};

export const testGeometryDeclaration: OperationDeclaration = {
  name: "testgeometry",
  label: "Test Geometry",
  description:
    "Outputs one of a fixed set of small geometries: a quad, a cube, a line of points or a grid. The same shapes the tests use, handy for trying out other nodes.",
  aliases: ["fixture", "sample"],
  inputs: [],
  parms: [shapeParm],
};

function isFixtureName(token: string): token is FixtureName {
  return (FIXTURE_NAMES as readonly string[]).includes(token);
}

export const testGeometry: Operation = {
  declaration: testGeometryDeclaration,
  run(_inputs, parms) {
    const token = menuToken(parms, shapeParm);
    return cleanResult(fixtureByName(isFixtureName(token) ? token : "grid"));
  },
};
