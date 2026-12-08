// File Cache: passes its input through, or, with Load from Cache on, outputs the
// geometry stored under its Cache Name without cooking anything above it (ADR 0008).
// The operation only names the stored geometry; the cook looks it up in the stash
// the app holds. For now the stash lives in memory; files come later (issue #21).
import { emptyGeometry } from "../geometry/index.js";
import { cleanResult, stringParm, type Operation, type OperationDeclaration, type ParmDeclaration } from "./declaration.js";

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

export const fileCacheDeclaration: OperationDeclaration = {
  name: "filecache",
  label: "File Cache",
  description:
    "Freezes the geometry coming into it. With Load from Cache on, it outputs the stored geometry and nothing above it is cooked, so a change upstream does not reach the nodes below. Off, it passes its input through.",
  aliases: ["cache", "stash", "freeze"],
  inputs: [{ label: "Geometry to cache", required: false }],
  parms: [loadParm, cacheNameParm],
};

export const fileCache: Operation = {
  declaration: fileCacheDeclaration,
  run(inputs) {
    return cleanResult(inputs[0] ?? emptyGeometry());
  },
  stashName(parms) {
    return parms[loadParm.name] === true ? stringParm(parms, cacheNameParm.name, "") : undefined;
  },
};
