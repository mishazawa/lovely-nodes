// File: reads geometry from a file (#30), as Houdini's File node. A browser cannot
// read a path, so Open File… picks the file; the app parses it (`readObj`) and keeps
// the geometry in the stash under `file:<name>` (stored in IndexedDB, as File Cache's,
// ADR 0008 and 0012), and sets Geometry File to its name. The cook loads it from there.
// Scene files do not carry it: in another browser the node asks for the file again.
import { emptyGeometry } from "../geometry/index.js";
import { stringParm, type ButtonDeclaration, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";

const fileParm: ParmDeclaration = {
  name: "file",
  label: "Geometry File",
  kind: "string",
  default: "",
  help: "The name of the file read, set by Open File…. Its geometry is kept in this browser.",
};

/** The button that opens a file; the app handles it (main.ts). */
export const OPEN_FILE_BUTTON: ButtonDeclaration = {
  name: "openfile",
  label: "Open File…",
  help: "Pick a Wavefront .obj file to read. Opening a file of the same name again replaces what was read.",
};

/** The stash name the geometry of a file is kept under. */
export function fileStashName(fileName: string): string {
  return `file:${fileName}`;
}

export const fileDeclaration: OperationDeclaration = {
  name: "file",
  label: "File",
  description: "Reads geometry from a Wavefront .obj file: polygons, polylines, uv, normals, point colours, and g/o names as primitive groups.",
  aliases: ["import", "obj", "read", "load"],
  inputs: [],
  parms: [fileParm],
  buttons: [OPEN_FILE_BUTTON],
};

export const file: Operation = {
  declaration: fileDeclaration,
  run() {
    return { geometry: emptyGeometry(), problems: [{ severity: "warning", message: "No file yet: press Open File… to read an .obj" }], log: [] };
  },
  stash: {
    name: (parms) => fileStashName(stringParm(parms, fileParm.name, "")),
    loads: (parms) => stringParm(parms, fileParm.name, "") !== "",
    missing: (parms) => `'${stringParm(parms, fileParm.name, "")}' is not read in this browser: press Open File… and pick it again`,
  },
};
