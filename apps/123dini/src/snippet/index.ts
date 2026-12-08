// Public API of the snippet layer: the VEX-compatible snippet language
// (preprocessor, parser, checker, code generator, runtime, function table).
// May import: geometry. Standard JS only. See docs/ARCHITECTURE.md and ADR 0002.
export { lex, type LexOptions, type LexResult } from "./lex.js";
export { parse, parseExpressionText, type ExpressionParseResult, type ParseOptions, type ParseResult } from "./parse.js";
export type { SnippetProblem, SourcePosition, SourceRange } from "./problems.js";
export type { BindingPrefix, Keyword, Punctuator, Token, TypeKeyword } from "./tokens.js";
export type * from "./ast.js";
export {
  preprocess,
  type PreprocessResult,
  type PreprocessOptions,
  type PreprocessProblem,
  type Pragma,
} from "./preprocess.js";
export { compileSnippet, type CompileOptions, type CompileResult, type SnippetProgram } from "./compile.js";
export { evaluateExpression, type ExpressionResult, type ExpressionValue } from "./expression.js";
export { DEFAULT_LOOP_LIMIT, runSnippet, type RunOptions, type RunResult } from "./run.js";
export type { ParmValue } from "./run-parms.js";
export { check, type CheckResult } from "./check.js";
export { generateProgram } from "./generate.js";
export type { ElementFunction, ProgramColumn, ProgramContext, ProgramFactory, RowSource } from "./generate.js";
export type { BindingInfo, BindingKind, BuiltinName, ConstantValue, ParmUse, TExpr, TLValue, TStatement, TypedProgram } from "./typed.js";
export {
  typeEquals,
  typeFromName,
  typeName,
  type ArrayType,
  type PrimitiveType,
  type PrimitiveTypeName,
  type StructType,
  type Type,
} from "./types.js";
export { functionTable, signatureText, type FunctionEntry, type FunctionTable, type Overload } from "./functions.js";
export { CORE_FUNCTIONS } from "./functions-core.js";
export { EXPRESSION_FUNCTIONS, SNIPPET_FUNCTIONS } from "./functions-library.js";
export { resolveOverload, type Resolution } from "./functions-resolve.js";
