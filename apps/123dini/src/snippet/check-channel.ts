// `ch("name")` and its typed family read the node's own parms (ADR 0002): ch and
// chf a float, chi an int, chv a vector, chu a vector2, chp a vector4, chs a
// string. The name must be a constant string; each parm becomes an entry of the
// program's parm list, read once per run (run-parms.ts). Not in a parm
// expression: there a parm is read with lovely-nodes' `(ch path)`, substituted by the cook.
import type { Call } from "./ast.js";
import { checkExpression } from "./check-expression.js";
import { errorExpression, type CheckState } from "./check-state.js";
import type { TExpr } from "./typed.js";
import { FLOAT, INT, STRING, VECTOR, VECTOR2, VECTOR4, typeEquals, type Type } from "./types.js";

const CHANNEL_TYPES: ReadonlyMap<string, Type> = new Map<string, Type>([
  ["ch", FLOAT],
  ["chf", FLOAT],
  ["chi", INT],
  ["chv", VECTOR],
  ["chu", VECTOR2],
  ["chp", VECTOR4],
  ["chs", STRING],
]);

export function isChannelFunction(name: string): boolean {
  return CHANNEL_TYPES.has(name);
}

export function checkChannel(state: CheckState, e: Call): TExpr {
  if (state.context === "expression") {
    for (const a of e.args) checkExpression(state, a);
    return errorExpression(state, `${e.callee}() cannot be used in a parm expression; write (ch name) to read a parm`, e.range);
  }
  const valueType = CHANNEL_TYPES.get(e.callee) ?? FLOAT;
  const arg = e.args[0];
  if (e.args.length !== 1 || arg === undefined || arg.type !== "StringLiteral") {
    for (const a of e.args) checkExpression(state, a);
    return errorExpression(state, `${e.callee}() takes one parm name as a constant string, e.g. ${e.callee}("scale")`, e.range);
  }
  const name = arg.value;
  let index = state.parms.findIndex((p) => p.name === name && typeEquals(p.valueType, valueType));
  if (index < 0) {
    index = state.parms.length;
    state.parms.push({ name, valueType, range: e.range });
  }
  return { type: "parm", index, valueType };
}
