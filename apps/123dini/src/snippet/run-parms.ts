// The values of the parms a snippet reads with `ch()` and its family, converted
// once per run to the type each call asks for:
// - a number gives itself (truncated for chi), a boolean 1 or 0, a string its
//   leading number (as atof);
// - a vector call takes a number[] (truncated or padded with {0,0,0,1}) or one
//   number for every component;
// - chs takes a string, or a number as `%g` prints it;
// - a missing parm reads 0, "" or zeros, with one warning per parm.
import { snippetWarning, type SnippetProblem } from "./problems.js";
import { atof, ftoa, ftoi } from "./runtime-scalar.js";
import { resize, splat, vtoa } from "./runtime-vector.js";
import type { ParmUse } from "./typed.js";
import { componentCount, isScalar, type Type } from "./types.js";

/** A parm value as the operation receives it. */
export type ParmValue = number | string | boolean | readonly number[];

export type ParmValues = { readonly values: unknown[]; readonly warnings: SnippetProblem[] };

export function parmValues(uses: readonly ParmUse[], parms: Readonly<Record<string, ParmValue>>): ParmValues {
  const warnings: SnippetProblem[] = [];
  const values = uses.map((use) => {
    const value = Object.hasOwn(parms, use.name) ? parms[use.name] : undefined;
    if (value === undefined) {
      warnings.push(snippetWarning(`there is no parm '${use.name}'; it reads as zero`, use.range));
      return convertParm(0, use.valueType);
    }
    return convertParm(value, use.valueType);
  });
  return { values, warnings };
}

export function convertParm(value: ParmValue, t: Type): number | string | number[] {
  if (t.type === "string") {
    if (typeof value === "string") return value;
    if (typeof value === "boolean") return value ? "1" : "0";
    return typeof value === "number" ? ftoa(value) : vtoa(value);
  }
  const scalar = (v: ParmValue): number => {
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string") return atof(v);
    return v[0] ?? 0;
  };
  if (isScalar(t)) return t.type === "int" ? ftoi(scalar(value)) : scalar(value);
  const size = componentCount(t);
  return Array.isArray(value) ? resize(value as readonly number[], size) : splat(scalar(value), size);
}
