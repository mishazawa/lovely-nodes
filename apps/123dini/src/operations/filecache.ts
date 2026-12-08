// File Cache: passes its input through, or, with Load from Cache on, outputs the
// geometry stored under its Cache Name without cooking anything above it (ADR 0008).
// Save to Cache stores the geometry arriving at its input. The operation only says
// how it uses the stash; the cook loads from it and the app saves into it. For now
// the stash lives in memory; files come later (issue #21).
import { emptyGeometry } from "../geometry/index.js";
import {
  cleanResult,
  stringParm,
  type ButtonDeclaration,
  type Operation,
  type OperationDeclaration,
  type ParmDeclaration,
} from "./declaration.js";

const loadParm: ParmDeclaration = {
  name: "loadfromcache",
  label: "Load from Cache",
  kind: "toggle",
  default: false,
  help: "On: output the geometry stored under Cache Name, and do not cook the nodes above this one. Off: pass the input through unchanged.",
};

const cacheNameParm: ParmDeclaration = {
  name: "cachename",
  label: "Cache Name",
  kind: "string",
  default: "",
  help: "The name the geometry is stored under. File Cache nodes with the same name share it. The cache is kept in memory and is lost when the page reloads.",
};

const saveButton: ButtonDeclaration = {
  name: "savetocache",
  label: "Save to Cache",
  help: "Cooks the input and stores its geometry under Cache Name, replacing what was stored there.",
};

export const fileCacheDeclaration: OperationDeclaration = {
  name: "filecache",
  label: "File Cache",
  description:
    "Freezes the geometry coming into it. Save to Cache stores the input; with Load from Cache on, the node outputs the stored geometry and nothing above it is cooked, so a change upstream does not reach the nodes below. Off, it passes its input through.",
  aliases: ["cache", "stash", "freeze"],
  inputs: [{ label: "Geometry to cache", required: false, help: "The geometry Save to Cache stores, and that passes through while Load from Cache is off." }],
  parms: [loadParm, cacheNameParm],
  buttons: [saveButton],
};

export const fileCache: Operation = {
  declaration: fileCacheDeclaration,
  run(inputs) {
    return cleanResult(inputs[0] ?? emptyGeometry());
  },
  stash: {
    name: (parms) => stringParm(parms, cacheNameParm.name, ""),
    loads: (parms) => parms[loadParm.name] === true,
    saveButton: saveButton.name,
  },
};
