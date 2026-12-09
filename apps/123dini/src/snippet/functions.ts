// The function table: every function a snippet can call, as plain entries. The
// core ships constructors and casts, `set`, `len` and `printf`
// (functions-core.ts); the library is added entry by entry, a file per family
// (functions-library.ts says how), and user
// functions are overloads of the same shape (with `user`), kept in the checker's
// scopes and merged with these by name (check-function.ts).
import { typeName, type Type } from "./types.js";

/**
 * One signature of a function. `emit` turns the JS of the arguments (already
 * converted to `params`) into the JS of the call; it may use the runtime helpers
 * as `h.name(…)` and the run context as `ctx`.
 */
/**
 * What makes an overload a user function: its JS name and, once its body is
 * checked, which parameters it writes. `defining` while its own body is checked
 * (a call to it then is recursion).
 */
export type UserFunction = {
  readonly name: string;
  readonly jsName: string;
  written: boolean[];
  defining: boolean;
};

export type Overload = {
  readonly params: readonly Type[];
  /** Set for user functions and methods; the checker calls them with by-reference arguments. */
  readonly user?: UserFunction;
  /**
   * Library functions that change arguments (`push(a, 1)`): true for each such
   * parameter. Its argument must be a place of exactly that type; `emit` gets it
   * as a JS variable it may change in place (an array, a dict) or assign
   * (`(${args[0]} = …)`), and the caller stores the variable back to the place
   * after the call (ADR 0005, "By-reference parameters of library functions").
   */
  readonly refs?: readonly boolean[];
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
  const params = overload.params.map((t, i) => (overload.refs?.[i] === true ? `${typeName(t)} &` : typeName(t)));
  if (overload.variadic === true) params.push("...");
  return `${typeName(overload.returns)} ${name}(${params.join(", ")})`;
}
