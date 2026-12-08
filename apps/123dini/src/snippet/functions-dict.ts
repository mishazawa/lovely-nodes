// Library entries: dicts (SideFX `vex/dicts` and each function's page).
// `removeindex` changes its dict, so takes it by reference (`Overload.refs`,
// ADR 0005); `keys` and `isvalidindex` are pure and also go into parm
// expressions. Helpers: runtime-dict.ts. See functions-library.ts for how to add
// a function.
import type { FunctionEntry } from "./functions.js";
import { DICT, INT, STRING, arrayOf } from "./types.js";

const arg = (args: readonly string[], i: number): string => args[i] ?? "undefined";

/** Dict functions that need nothing but their arguments: snippets and parm expressions. */
export function dictFunctions(): FunctionEntry[] {
  return [
    { name: "keys", overloads: [{ params: [DICT], returns: arrayOf(STRING), emit: (a) => `h.dkeys(${arg(a, 0)})` }] },
    {
      name: "isvalidindex",
      overloads: [{ params: [DICT, STRING], returns: INT, emit: (a) => `h.dvalid(${arg(a, 0)}, ${arg(a, 1)})` }],
    },
  ];
}

/** `int removeindex(dict &d, string key)`: 1 if the key was there. Snippets only. */
export function dictEditFunctions(): FunctionEntry[] {
  return [
    {
      name: "removeindex",
      overloads: [{ params: [DICT, STRING], refs: [true, false], returns: INT, emit: (a) => `h.dremove(${arg(a, 0)}, ${arg(a, 1)})` }],
    },
  ];
}
