// The typed program: what the checker produces and the generator consumes. Plain
// data; every expression carries its `valueType`, every implicit conversion is an
// explicit `convert` node, every name is resolved (locals to JS names, bindings to
// indexes into the binding list). The generator makes no typing decisions.
import type { BinaryOperator } from "./ast.js";
import type { Overload } from "./functions.js";
import type { SourceRange } from "./problems.js";
import type { Type } from "./types.js";

/** Read-only values of the element and the run: `@ptnum`, `@numpt`, `@Time`, … */
export type BuiltinName =
  | "ptnum"
  | "primnum"
  | "vtxnum"
  | "elemnum"
  | "numpt"
  | "numprim"
  | "numvtx"
  | "numelem"
  | "Time"
  | "Frame"
  | "TimeInc";

/** What a binding reads and writes: an attribute, a group's membership, or an attribute of another input. */
export type BindingKind = "attribute" | "group" | "input";

/** A constant value: a declared attribute default, as columns store it. */
export type ConstantValue = number | string | readonly number[];

/** A thing the snippet binds with `@name`. */
export type BindingInfo = {
  /** As written after `@`: `P`, `group_top`, `opinput1_P`. */
  readonly name: string;
  readonly kind: BindingKind;
  /** The attribute or group it names: `P`, `top`. */
  readonly attribute: string;
  /** The input it reads: N for `@opinputN_`, else 0. */
  readonly input: number;
  readonly valueType: Type;
  /** Read somewhere (compound assignments and component writes read too). */
  readonly read: boolean;
  readonly written: boolean;
  /** The default of an attribute declaration (`float @mass = 1;`), or null. */
  readonly declared: ConstantValue | null;
  /** The first use, for problems found at run time. */
  readonly range: SourceRange;
};

/** A parm the snippet reads with `ch()` and its family; its value is fixed for a run. */
export type ParmUse = { readonly name: string; readonly valueType: Type; readonly range: SourceRange };

type Typed = { readonly valueType: Type };

export type TNumber = Typed & { readonly type: "number"; readonly value: number };
export type TString = Typed & { readonly type: "string"; readonly value: string };
/** A vector or matrix from float components (brace lists). */
export type TConstruct = Typed & { readonly type: "construct"; readonly elements: readonly TExpr[] };
/** The zero value of `valueType` (uninitialized declarations). */
export type TDefault = Typed & { readonly type: "default" };
export type TLocal = Typed & { readonly type: "local"; readonly name: string };
export type TBinding = Typed & { readonly type: "binding"; readonly index: number };
export type TBuiltin = Typed & { readonly type: "builtin"; readonly name: BuiltinName };
/** The value of parm `index` of the program's parm list (`ch("name")`). */
export type TParm = Typed & { readonly type: "parm"; readonly index: number };
/** `operand` converted from its own type to `valueType`. */
export type TConvert = Typed & { readonly type: "convert"; readonly operand: TExpr };
export type TUnary = Typed & { readonly type: "unary"; readonly operator: "-" | "!" | "~"; readonly operand: TExpr };
/** Operands already converted to what the operator takes (see check-operator.ts). */
export type TBinary = Typed & {
  readonly type: "binary";
  readonly operator: BinaryOperator;
  readonly left: TExpr;
  readonly right: TExpr;
};
export type TLogical = Typed & {
  readonly type: "logical";
  readonly operator: "&&" | "||";
  readonly left: TExpr;
  readonly right: TExpr;
};
export type TConditional = Typed & {
  readonly type: "conditional";
  readonly test: TExpr;
  readonly consequent: TExpr;
  readonly alternate: TExpr;
};
export type TCall = Typed & { readonly type: "call"; readonly overload: Overload; readonly args: readonly TExpr[] };
/** An index clamped to `0 .. size-1` at run time. */
export type TClamp = Typed & { readonly type: "clamp"; readonly operand: TExpr; readonly size: number };
/**
 * `width` floats of a vector or matrix starting at flat `offset`: a component
 * (`v.y`, `v[i]`, `m.xy`; width 1, a float) or a matrix row (`m[i]`; width n, a vector).
 */
export type TComponent = Typed & {
  readonly type: "component";
  readonly object: TExpr;
  readonly offset: TExpr;
  readonly width: number;
};
/** A multi-component swizzle read: `v.zyx`, `v.xy`. */
export type TSwizzle = Typed & { readonly type: "swizzle"; readonly object: TExpr; readonly components: readonly number[] };
/**
 * An assignment, simple or compound, and `++`/`--`. `value` is in the target's type
 * and may contain `current` nodes: the target's value before the write.
 * `result` says what the expression gives: the new value or (postfix) the old one.
 */
export type TAssign = Typed & {
  readonly type: "assign";
  readonly target: TLValue;
  readonly value: TExpr;
  readonly result: "new" | "old";
};
export type TCurrent = Typed & { readonly type: "current" };
/** Stands for an expression with a reported problem; never reaches the generator. */
export type TError = Typed & { readonly type: "error" };

export type TExpr =
  | TNumber
  | TString
  | TConstruct
  | TDefault
  | TLocal
  | TBinding
  | TBuiltin
  | TParm
  | TConvert
  | TUnary
  | TBinary
  | TLogical
  | TConditional
  | TCall
  | TClamp
  | TComponent
  | TSwizzle
  | TAssign
  | TCurrent
  | TError;

/** The variable an lvalue writes: a local or a bound attribute. */
export type TRoot =
  | { readonly type: "local"; readonly name: string; readonly valueType: Type }
  | { readonly type: "binding"; readonly index: number; readonly valueType: Type };

/** A writable place: the whole root, or `width` floats of it at flat `offset`. */
export type TLValue = {
  readonly root: TRoot;
  readonly part: { readonly offset: TExpr; readonly width: number } | null;
  readonly valueType: Type;
};

export type TDeclarator = { readonly name: string; readonly init: TExpr };

export type TStatement =
  | { readonly type: "expression"; readonly expression: TExpr }
  | { readonly type: "declare"; readonly isConst: boolean; readonly declarators: readonly TDeclarator[] }
  | { readonly type: "block"; readonly body: readonly TStatement[] }
  | {
      readonly type: "if";
      readonly test: TExpr;
      readonly consequent: TStatement;
      readonly alternate: TStatement | null;
    }
  | {
      readonly type: "for";
      readonly init: TStatement | null;
      readonly test: TExpr | null;
      readonly update: TExpr | null;
      readonly body: TStatement;
    }
  | { readonly type: "while"; readonly test: TExpr; readonly body: TStatement }
  | { readonly type: "doWhile"; readonly body: TStatement; readonly test: TExpr }
  | { readonly type: "break" }
  | { readonly type: "continue" }
  /** `return;` in the snippet body: this element is done (its writes are kept). */
  | { readonly type: "exit" }
  | { readonly type: "empty" };

export type TypedProgram = {
  readonly body: readonly TStatement[];
  readonly bindings: readonly BindingInfo[];
  readonly parms: readonly ParmUse[];
};
