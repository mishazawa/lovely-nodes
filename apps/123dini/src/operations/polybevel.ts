// PolyBevel: bevels the edges of an edge pattern (ADR 0015) into strips of Divisions
// quads with a round or flat profile (geometry layer's polyBevel).
import { edgeAngles, edgePatternMask, emptyGeometry, polyBevel } from "../geometry/index.js";
import { menuToken, numberParm, stringParm, toggleParm, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";
import { countParm } from "./shapes.js";

const profileParm: ParmDeclaration = {
  name: "profileshape",
  label: "Profile Shape",
  kind: "menu",
  default: "round",
  menu: [
    { token: "round", label: "Round" },
    { token: "flat", label: "Flat" },
  ],
  help: "With more than one division: a round fillet between the faces, or a flat chamfer.",
};

export const polyBevelDeclaration: OperationDeclaration = {
  name: "polybevel",
  selector: { parm: "group", classes: ["edge"] },
  label: "PolyBevel",
  description: "Bevels edges: the faces move back from each edge and a strip of quads, round or flat, takes its place.",
  aliases: ["bevel", "chamfer", "fillet"],
  inputs: [{ label: "Geometry", required: true, help: "The polygons whose edges are beveled." }],
  parms: [
    {
      name: "group",
      label: "Group",
      kind: "string",
      default: "",
      help: "Edges to bevel: an edge pattern (`p3-7`, paths `p0-1-2`, edge group names, `^`), empty for every edge. Only edges between two faces are beveled.",
      groupMenu: true,
    },
    { name: "ignoreflat", label: "Ignore Flat Edges", kind: "toggle", default: true, help: "Leave edges whose two faces meet at less than the Flat Angle." },
    { name: "flatangle", label: "Flat Angle", kind: "float", default: 2, range: [0, 90], help: "Degrees between the faces' normals below which an edge counts as flat." },
    { name: "offset", label: "Distance", kind: "float", default: 0.1, range: [0, 1], help: "How far the faces move back from each beveled edge; at most half of an edge they slide along." },
    { name: "divisions", label: "Divisions", kind: "int", default: 1, range: [1, 16], help: "Quads across each bevel, at least 1." },
    profileParm,
  ],
};

export const polyBevelOperation: Operation = {
  declaration: polyBevelDeclaration,
  run(inputs, parms) {
    const input = inputs[0];
    if (input === undefined) return { geometry: emptyGeometry(), problems: [{ severity: "error", message: "the input is not connected" }], log: [] };
    const edges = Uint8Array.from(edgePatternMask(input, stringParm(parms, "group", "")));
    if (toggleParm(parms, "ignoreflat", true)) {
      const angles = edgeAngles(input);
      const flat = numberParm(parms, "flatangle", 2);
      for (let e = 0; e < edges.length; e++) if ((angles[e] as number) < flat) edges[e] = 0;
    }
    const geometry = polyBevel(input, {
      edges,
      distance: numberParm(parms, "offset", 0.1),
      divisions: countParm(numberParm(parms, "divisions", 1), 1, 64),
      profile: menuToken(parms, profileParm) === "flat" ? "flat" : "round",
    });
    return { geometry, problems: [], log: [] };
  },
};
