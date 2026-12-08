// The checker's working state: problems, the scope stack (variables and user
// functions), the bindings found so far, loop depth, the functions and structs
// defined. One state per `check` call; the checker's functions mutate it
// as they walk the tree, and nothing outside `check` ever sees it.
import type { FunctionTable, Overload } from "./functions.js";
import { snippetError, snippetWarning, type SnippetProblem, type SourceRange } from "./problems.js";
import type { BindingKind, ConstantValue, ParmUse, TError, TExpr, TFunction, TStruct } from "./typed.js";
import { ERROR, type StructType, type Type } from "./types.js";

/**
 * A local variable in scope. `jsName` is unique in the program, so shadowing never
 * clashes in JS. A function parameter has `written`, set when the body writes it
 * (the caller then writes the argument back: parameters are by reference).
 */
export type LocalVariable = {
  readonly jsName: string;
  readonly valueType: Type;
  readonly isConst: boolean;
  readonly written?: { value: boolean };
};

/** The function whose body is being checked. */
export type FunctionContext = {
  readonly name: string;
  readonly returnType: Type;
  /** In a method: the struct, and `this` (its first parameter). */
  readonly thisStruct: StructInfo | null;
  /** Set once `this` is declared. */
  thisLocal: LocalVariable | null;
};

/** A struct definition: its type, the default of each member (constants), its methods so far. */
export type StructInfo = {
  readonly type: StructType;
  readonly defaults: readonly TExpr[];
  readonly methods: Map<string, Overload[]>;
};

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

/** What is being checked: a wrangle's snippet, or a parm expression (no attributes, no `ch()`). */
export type CheckContext = "snippet" | "expression";

export type CheckState = {
  readonly context: CheckContext;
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
  /** User functions by name, one map per scope (parallel to `scopes`). */
  readonly functionScopes: Map<string, Overload[]>[];
  /** Indexes into `scopes` where a function body starts: its locals cannot see past them. */
  readonly barriers: number[];
  /** Functions being checked, innermost last. */
  readonly functionStack: FunctionContext[];
  /** How many user functions of each name were defined: the suffix of the next JS name. */
  readonly functionNames: Map<string, number>;
  /** Every user function checked so far (nested ones too), in definition order. */
  readonly definitions: TFunction[];
  /** Struct definitions by name (top level only). */
  readonly structs: Map<string, StructInfo>;
  readonly structOrder: TStruct[];
};

export function createCheckState(functions: FunctionTable, context: CheckContext = "snippet"): CheckState {
  return {
    context,
    problems: [],
    functions,
    scopes: [new Map()],
    declaredNames: new Map(),
    bindings: [],
    bindingIndex: new Map(),
    parms: [],
    loopDepth: 0,
    functionScopes: [new Map()],
    barriers: [],
    functionStack: [],
    functionNames: new Map(),
    definitions: [],
    structs: new Map(),
    structOrder: [],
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
  state.functionScopes.push(new Map());
  try {
    return body();
  } finally {
    state.scopes.pop();
    state.functionScopes.pop();
  }
}

/** A local visible here: inside a function body, only the function's own (functions see no outer locals). */
export function lookupLocal(state: CheckState, name: string): LocalVariable | undefined {
  const barrier = state.barriers[state.barriers.length - 1] ?? 0;
  for (let i = state.scopes.length - 1; i >= barrier; i--) {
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
  isParameter = false,
): LocalVariable {
  const scope = state.scopes[state.scopes.length - 1] as Map<string, LocalVariable>;
  if (scope.has(name)) reportError(state, `'${name}' is already declared in this scope`, range);
  const count = state.declaredNames.get(name) ?? 0;
  state.declaredNames.set(name, count + 1);
  const jsName = count === 0 ? `v_${name}` : `v_${name}$${count}`;
  const local: LocalVariable = isParameter ? { jsName, valueType, isConst, written: { value: false } } : { jsName, valueType, isConst };
  scope.set(name, local);
  return local;
}
