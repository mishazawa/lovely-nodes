// The checker's working state: problems, the scope stack, the bindings found so
// far, loop depth. One state per `check` call; the checker's functions mutate it
// as they walk the tree, and nothing outside `check` ever sees it.
import type { FunctionTable } from "./functions.js";
import { snippetError, snippetWarning, type SnippetProblem, type SourceRange } from "./problems.js";
import type { BindingKind, ConstantValue, ParmUse, TError } from "./typed.js";
import { ERROR, type Type } from "./types.js";

/** A local variable in scope. `jsName` is unique in the program, so shadowing never clashes in JS. */
export type LocalVariable = { readonly jsName: string; readonly valueType: Type; readonly isConst: boolean };

/** A bound attribute as collected so far (becomes a `BindingInfo`). */
export type BindingSlot = {
  readonly name: string;
  readonly kind: BindingKind;
  readonly attribute: string;
  readonly input: number;
  readonly valueType: Type;
  read: boolean;
  written: boolean;
  declared: ConstantValue | null;
  readonly range: SourceRange;
};

export type CheckState = {
  readonly problems: SnippetProblem[];
  readonly functions: FunctionTable;
  /** Innermost last. */
  readonly scopes: Map<string, LocalVariable>[];
  /** How many locals of each source name were declared: the suffix of the next JS name. */
  readonly declaredNames: Map<string, number>;
  readonly bindings: BindingSlot[];
  readonly bindingIndex: Map<string, number>;
  /** Parms read with `ch()`, in first-use order. */
  readonly parms: ParmUse[];
  loopDepth: number;
};

export function createCheckState(functions: FunctionTable): CheckState {
  return {
    problems: [],
    functions,
    scopes: [new Map()],
    declaredNames: new Map(),
    bindings: [],
    bindingIndex: new Map(),
    parms: [],
    loopDepth: 0,
  };
}

export function reportError(state: CheckState, message: string, range: SourceRange): void {
  state.problems.push(snippetError(message, range));
}

export function reportWarning(state: CheckState, message: string, range: SourceRange): void {
  state.problems.push(snippetWarning(message, range));
}

/** Reports an error and gives the expression that stands for it. */
export function errorExpression(state: CheckState, message: string, range: SourceRange): TError {
  reportError(state, message, range);
  return { type: "error", valueType: ERROR };
}

/** An error expression for a problem already reported. */
export const SILENT_ERROR: TError = { type: "error", valueType: ERROR };

/** Runs `body` in a new block scope. */
export function inScope<T>(state: CheckState, body: () => T): T {
  state.scopes.push(new Map());
  try {
    return body();
  } finally {
    state.scopes.pop();
  }
}

export function lookupLocal(state: CheckState, name: string): LocalVariable | undefined {
  for (let i = state.scopes.length - 1; i >= 0; i--) {
    const found = state.scopes[i]?.get(name);
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * Declares a local in the innermost scope. Redeclaring in the same scope is an
 * error; an inner scope may shadow an outer one, as in C.
 */
export function declareLocal(
  state: CheckState,
  name: string,
  valueType: Type,
  isConst: boolean,
  range: SourceRange,
): LocalVariable {
  const scope = state.scopes[state.scopes.length - 1] as Map<string, LocalVariable>;
  if (scope.has(name)) reportError(state, `'${name}' is already declared in this scope`, range);
  const count = state.declaredNames.get(name) ?? 0;
  state.declaredNames.set(name, count + 1);
  const local: LocalVariable = { jsName: count === 0 ? `v_${name}` : `v_${name}$${count}`, valueType, isConst };
  scope.set(name, local);
  return local;
}
