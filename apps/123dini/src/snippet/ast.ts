// The syntax tree of the snippet language: plain objects, discriminated on `type`,
// every node with its source range. Produced by `parse`, typed later by the checker.
// Names are kept as written: type aliases (point, normal, color, hpoint, integer) and
// struct names are resolved by the checker.
import type { SourceRange } from "./problems.js";
import type { BindingPrefix } from "./tokens.js";

/** A written type: a type keyword or a struct name, optionally `[]`. */
export type TypeSpec = { type: "TypeSpec"; name: string; isArray: boolean; range: SourceRange };

// ── Expressions ─────────────────────────────────────────────────────────────

/** Integer literal; `true` and `false` are int literals 1 and 0 (text keeps the word). */
export type IntLiteral = { type: "IntLiteral"; value: number; text: string; range: SourceRange };
export type FloatLiteral = { type: "FloatLiteral"; value: number; text: string; range: SourceRange };
export type StringLiteral = { type: "StringLiteral"; value: string; range: SourceRange };
export type Identifier = { type: "Identifier"; name: string; range: SourceRange };

/** An attribute binding `[prefix][[]]@name`. `@opinput1_P`, `@group_top` keep their full name. */
export type Binding = {
  type: "Binding";
  prefix: BindingPrefix | null;
  isArray: boolean;
  name: string;
  range: SourceRange;
};

export type UnaryOperator = "-" | "+" | "!" | "~";
export type Unary = { type: "Unary"; operator: UnaryOperator; operand: Expression; range: SourceRange };

/** `++x`, `--x` (prefix: true) and `x++`, `x--` (prefix: false). */
export type Update = {
  type: "Update";
  operator: "++" | "--";
  prefix: boolean;
  operand: Expression;
  range: SourceRange;
};

export type BinaryOperator =
  | "*" | "/" | "%" | "+" | "-" | "<" | ">" | "<=" | ">=" | "==" | "!=" | "~=" | "&" | "^" | "|";
export type Binary = {
  type: "Binary";
  operator: BinaryOperator;
  left: Expression;
  right: Expression;
  range: SourceRange;
};

export type Logical = {
  type: "Logical";
  operator: "&&" | "||";
  left: Expression;
  right: Expression;
  range: SourceRange;
};

export type AssignmentOperator = "=" | "+=" | "-=" | "*=" | "/=" | "%=" | "&=" | "|=" | "^=";
export type Assignment = {
  type: "Assignment";
  operator: AssignmentOperator;
  target: Expression;
  value: Expression;
  range: SourceRange;
};

export type Conditional = {
  type: "Conditional";
  test: Expression;
  consequent: Expression;
  alternate: Expression;
  range: SourceRange;
};

/** `name(args)`. Constructors and function-style casts (`vector(x)`, `int(f)`) are calls too. */
export type Call = {
  type: "Call";
  callee: string;
  calleeRange: SourceRange;
  args: Expression[];
  range: SourceRange;
};

/** C-style cast `(float)x`. */
export type Cast = { type: "Cast"; target: TypeSpec; operand: Expression; range: SourceRange };

export type Index = { type: "Index"; object: Expression; index: Expression; range: SourceRange };

/** `a[start:end:step]`, each part optional. */
export type Slice = {
  type: "Slice";
  object: Expression;
  start: Expression | null;
  end: Expression | null;
  step: Expression | null;
  range: SourceRange;
};

/** `.x`, `.xyz`, `.field`: swizzle or struct field, decided by the checker. */
export type Member = {
  type: "Member";
  object: Expression;
  name: string;
  nameRange: SourceRange;
  range: SourceRange;
};

/** `object->method(args)`. */
export type MethodCall = {
  type: "MethodCall";
  object: Expression;
  method: string;
  methodRange: SourceRange;
  args: Expression[];
  range: SourceRange;
};

/** `{a, b, …}`: vector, matrix or array literal, decided by the checker. */
export type BraceList = { type: "BraceList"; elements: Expression[]; range: SourceRange };

export type Expression =
  | IntLiteral
  | FloatLiteral
  | StringLiteral
  | Identifier
  | Binding
  | Unary
  | Update
  | Binary
  | Logical
  | Assignment
  | Conditional
  | Call
  | Cast
  | Index
  | Slice
  | Member
  | MethodCall
  | BraceList;

// ── Statements ──────────────────────────────────────────────────────────────

export type Block = { type: "Block"; body: Statement[]; range: SourceRange };
export type ExpressionStatement = { type: "ExpressionStatement"; expression: Expression; range: SourceRange };
export type EmptyStatement = { type: "EmptyStatement"; range: SourceRange };

/** One name of a declaration: `b`, `c[] = {…}`, `d[4]`. Its type is the declaration's base, array if either says `[]`. */
export type Declarator = {
  type: "Declarator";
  name: string;
  nameRange: SourceRange;
  isArray: boolean;
  /** The size written in `[size]` (the VEX compiler ignores it). */
  arraySize: Expression | null;
  init: Expression | null;
  range: SourceRange;
};

/** `[const] type a, b[] = …;` */
export type Declaration = {
  type: "Declaration";
  isConst: boolean;
  baseType: TypeSpec;
  declarators: Declarator[];
  range: SourceRange;
};

export type AttributeDeclarator = {
  type: "AttributeDeclarator";
  binding: Binding;
  init: Expression | null;
  range: SourceRange;
};

/** `float @mass = 1;`: declares an attribute's type and default. */
export type AttributeDeclaration = {
  type: "AttributeDeclaration";
  valueType: TypeSpec;
  declarators: AttributeDeclarator[];
  range: SourceRange;
};

export type If = {
  type: "If";
  test: Expression;
  consequent: Statement;
  alternate: Statement | null;
  range: SourceRange;
};

export type For = {
  type: "For";
  init: Declaration | Expression | null;
  test: Expression | null;
  update: Expression | null;
  body: Statement;
  range: SourceRange;
};

/** A `foreach` variable: pre-declared (`valueType` null) or declared in place. */
export type ForeachVariable = {
  type: "ForeachVariable";
  name: string;
  valueType: TypeSpec | null;
  range: SourceRange;
};

/** `foreach (value; array)`, `foreach (index, value; array)`, `foreach (int i; float v; array)`. */
export type Foreach = {
  type: "Foreach";
  index: ForeachVariable | null;
  value: ForeachVariable;
  iterable: Expression;
  body: Statement;
  range: SourceRange;
};

export type While = { type: "While"; test: Expression; body: Statement; range: SourceRange };
export type DoWhile = { type: "DoWhile"; body: Statement; test: Expression; range: SourceRange };
export type Break = { type: "Break"; range: SourceRange };
export type Continue = { type: "Continue"; range: SourceRange };
export type Return = { type: "Return"; value: Expression | null; range: SourceRange };

/** A function parameter; parameter groups (`int a, b; string c`) are flattened, each with its own type. */
export type Parameter = {
  type: "Parameter";
  name: string;
  nameRange: SourceRange;
  valueType: TypeSpec;
  isConst: boolean;
  isExport: boolean;
  range: SourceRange;
};

/** `[function] rettype[[]] name(params) { … }`, at top level, in a block or in a struct. */
export type FunctionDefinition = {
  type: "FunctionDefinition";
  returnType: TypeSpec;
  name: string;
  nameRange: SourceRange;
  params: Parameter[];
  body: Block;
  range: SourceRange;
};

/** `struct name { members; functions }`. Members are declarations, with defaults as initializers. */
export type StructDefinition = {
  type: "StructDefinition";
  name: string;
  nameRange: SourceRange;
  members: Declaration[];
  methods: FunctionDefinition[];
  range: SourceRange;
};

export type Statement =
  | Block
  | ExpressionStatement
  | EmptyStatement
  | Declaration
  | AttributeDeclaration
  | If
  | For
  | Foreach
  | While
  | DoWhile
  | Break
  | Continue
  | Return
  | FunctionDefinition
  | StructDefinition;

/** A whole snippet: a sequence of statements and definitions. */
export type Program = { type: "Program"; body: Statement[]; range: SourceRange };
