// The type checker's entry point: a parsed program → a typed program, its
// attribute bindings and problems. Pure: a new state per call, nothing kept.
// The parts: check-statement.ts, check-expression.ts (with check-operator.ts,
// check-convert.ts, check-call.ts, check-member.ts, check-lvalue.ts,
// check-brace.ts, check-array.ts, check-container.ts), check-foreach.ts,
// check-binding.ts.
import type { Program } from "./ast.js";
import { createCheckState } from "./check-state.js";
import { checkStatements } from "./check-statement.js";
import { SNIPPET_FUNCTIONS } from "./functions-library.js";
import type { FunctionTable } from "./functions.js";
import type { SnippetProblem } from "./problems.js";
import type { BindingInfo, TypedProgram } from "./typed.js";

export type CheckResult = { program: TypedProgram; problems: SnippetProblem[] };

export function check(program: Program, functions: FunctionTable = SNIPPET_FUNCTIONS): CheckResult {
  const state = createCheckState(functions);
  const body = checkStatements(state, program.body);
  const bindings: BindingInfo[] = state.bindings.map((slot) => ({
    name: slot.name,
    kind: slot.kind,
    attribute: slot.attribute,
    input: slot.input,
    declared: slot.declared,
    valueType: slot.valueType,
    read: slot.read,
    written: slot.written,
    range: slot.range,
  }));
  const typed: TypedProgram = { body, functions: [...state.definitions], structs: [...state.structOrder], bindings, parms: [...state.parms] };
  return { program: typed, problems: state.problems };
}
