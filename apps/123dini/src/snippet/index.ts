// Public API of the snippet layer: the VEX-compatible snippet language
// (preprocessor, parser, checker, code generator, runtime, function table).
// May import: geometry. Standard JS only. See docs/ARCHITECTURE.md and ADR 0002.
export { lex, type LexOptions, type LexResult } from "./lex.js";
export { parse, type ParseOptions, type ParseResult } from "./parse.js";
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
