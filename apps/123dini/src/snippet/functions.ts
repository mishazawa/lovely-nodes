// The function table: every function a snippet can call, as plain entries. The
// core ships constructors and casts, `set`, `len` and `printf`
// (functions-core.ts); the library is added later entry by entry, and user
// functions (wave 4) become entries of the same shape in a scope of their own.
import { typeName, type Type } from "./types.js";

/**
 * One signature of a function. `emit` turns the JS of the arguments (already
 * converted to `params`) into the JS of the call; it may use the runtime helpers
 * as `h.name(…)` and the run context as `ctx`.
 */
export type Overload = {
  readonly params: readonly Type[];
  /** Extra arguments of any type after `params` (printf). */
  readonly variadic?: boolean;
  readonly returns: Type;
  readonly emit: (args: readonly string[]) => string;
};

export type FunctionEntry = { readonly name: string; readonly overloads: readonly Overload[] };

/** Functions by name. */
export type FunctionTable = ReadonlyMap<string, FunctionEntry>;

/** A table from entries; a later entry of the same name adds its overloads to the earlier one. */
export function functionTable(entries: readonly FunctionEntry[]): FunctionTable {
  const table = new Map<string, FunctionEntry>();
  for (const entry of entries) {
    const existing = table.get(entry.name);
    table.set(
      entry.name,
      existing === undefined ? entry : { name: entry.name, overloads: [...existing.overloads, ...entry.overloads] },
    );
  }
  return table;
}

/** `vector vector(float, float, float)`, for messages listing candidates. */
export function signatureText(name: string, overload: Overload): string {
  const params = overload.params.map(typeName);
  if (overload.variadic === true) params.push("...");
  return `${typeName(overload.returns)} ${name}(${params.join(", ")})`;
}
