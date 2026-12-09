// Written types → types: type keywords and their aliases, struct names defined
// above (a struct is known only after its definition), `[]` for arrays.
import type { TypeSpec } from "./ast.js";
import { reportError, type CheckState } from "./check-state.js";
import { arrayOf, isArrayElementType, typeFromName, typeName, type Type } from "./types.js";

/** The type `spec` names, or undefined after a reported problem. `void` only where `allowVoid` (return types). */
export function resolveTypeSpec(state: CheckState, spec: TypeSpec, allowVoid = false): Type | undefined {
  const named: Type | undefined = typeFromName(spec.name) ?? state.structs.get(spec.name)?.type;
  if (named === undefined) {
    reportError(state, `unknown type '${spec.name}'`, spec.range);
    return undefined;
  }
  if (named.type === "void" && (!allowVoid || spec.isArray)) {
    reportError(state, "a variable cannot be void", spec.range);
    return undefined;
  }
  if (spec.isArray && !isArrayElementType(named)) {
    reportError(state, `arrays of ${typeName(named)} are not supported`, spec.range);
    return undefined;
  }
  return spec.isArray ? arrayOf(named) : named;
}
