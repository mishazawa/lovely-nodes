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
/**
 * A call of a library overload with by-reference parameters (`Overload.refs`):
 * `places[i]` is the place argument i names when parameter i is by reference
 * (its value is read from there, once, and stored back after the call), else null.
 */
export type TRefCall = Typed & {
  readonly type: "refCall";
  readonly overload: Overload;
  readonly args: readonly TExpr[];
  readonly places: readonly (TLValue | null)[];
};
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
/** A new array of `elements` (already in the element type): array literals and `array(…)`. */
export type TArrayBuild = Typed & { readonly type: "arrayBuild"; readonly elements: readonly TExpr[] };
/**
 * `object[index]` of an array (out of range gives the element type's zero) or of
 * a string (the UTF-8 character at that byte offset, or "").
 */
export type TElement = Typed & { readonly type: "element"; readonly object: TExpr; readonly index: TExpr };
/** `object[start:end:step]` of an array or a string (bytes); a missing part is null. */
export type TSlice = Typed & {
  readonly type: "slice";
  readonly object: TExpr;
  readonly start: TExpr | null;
  readonly end: TExpr | null;
  readonly step: TExpr | null;
};
/** `dict[key]` read as `valueType` (the context's type), converted at run time from what is stored. */
export type TDictGet = Typed & { readonly type: "dictGet"; readonly object: TExpr; readonly key: TExpr };
/**
 * A call of a user function (or method): `fn` is its JS name. Parameters are by
 * reference: after the call each `writeBacks` assignment stores a parameter the
 * function wrote (a `out` node) into the argument's place.
 */
export type TUserCall = Typed & {
  readonly type: "userCall";
  readonly fn: string;
  readonly args: readonly TExpr[];
  readonly writeBacks: readonly TAssign[];
};
/** The value parameter `index` of user function `fn` had when the last call returned. */
export type TOut = Typed & { readonly type: "out"; readonly fn: string; readonly index: number };
/** A new struct value from one expression per member, in order (`valueType` is the struct). */
export type TStructBuild = Typed & { readonly type: "structBuild"; readonly fields: readonly TExpr[] };
/** `object.field` of a struct. */
export type TField = Typed & { readonly type: "field"; readonly object: TExpr; readonly field: string };
/** A copy of an array, dict or struct: stored values are owned by one variable (value semantics). */
export type TCopy = Typed & { readonly type: "copy"; readonly operand: TExpr };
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
  | TRefCall
  | TClamp
  | TComponent
  | TSwizzle
  | TAssign
  | TCurrent
  | TArrayBuild
  | TElement
  | TSlice
  | TDictGet
  | TCopy
  | TUserCall
  | TOut
  | TStructBuild
  | TField
  | TError;

/** The variable an lvalue writes: a local or a bound attribute. */
export type TRoot =
  | { readonly type: "local"; readonly name: string; readonly valueType: Type }
  | { readonly type: "binding"; readonly index: number; readonly valueType: Type };

/**
 * A step into a container on the way to a place: an array element (`a[i]`) or a
 * dict entry (`d["k"]`). Every step but the last selects a container that is
 * changed in place (an array of dicts); the last one is read and written back.
 */
export type TStep =
  | { readonly type: "arrayStep"; readonly index: TExpr; readonly elementType: Type }
  | { readonly type: "dictStep"; readonly key: TExpr }
  | { readonly type: "memberStep"; readonly field: string };

/**
 * A writable place: the root, through `steps` into containers, then the whole
 * value there or `width` floats of it at flat `offset`. A place whose last step is
 * a dict entry has the type of the value written to it (`valueType` is the error
 * type until then): dict entries are untyped.
 */
export type TLValue = {
  readonly root: TRoot;
  readonly steps: readonly TStep[];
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
  | TForeach
  | { readonly type: "break" }
  | { readonly type: "continue" }
  /** `return;` in the snippet body: this element is done (its writes are kept). */
  | { readonly type: "exit" }
  /** `return [value];` in a user function. */
  | { readonly type: "return"; readonly value: TExpr | null }
  | { readonly type: "empty" };

/**
 * A `foreach` variable: the local it sets (declared in the loop body if `declare`)
 * and the value it gets, in the local's type, with `current` standing for the
 * loop's own value (the element, or the index).
 */
export type TForeachVariable = { readonly name: string; readonly declare: boolean; readonly value: TExpr };

/**
 * `foreach` over an array (its elements) or a string (every byte offset: the
 * character starting there, or "" inside a character). The iterable is evaluated
 * once, an array copied if it is a variable's: the loop runs over that value as it
 * was then, whatever the body does to the variable (`// houdini-check`).
 */
export type TForeach = {
  readonly type: "foreach";
  readonly over: "array" | "string";
  readonly iterable: TExpr;
  readonly index: TForeachVariable | null;
  readonly value: TForeachVariable;
  readonly body: TStatement;
};

/**
 * A user function or method, hoisted out of the element function. `params` are JS
 * names (a method's first is `this`); `outs` are the indexes of the parameters
 * the body writes, stored for the caller before every return.
 */
export type TFunction = {
  readonly name: string;
  readonly params: readonly string[];
  readonly outs: readonly number[];
  readonly body: readonly TStatement[];
};

/** A struct: the JS of its default value is built from `defaults`, one per member of `valueType`. */
export type TStruct = { readonly valueType: Type; readonly defaults: readonly TExpr[] };

export type TypedProgram = {
  readonly body: readonly TStatement[];
  readonly functions: readonly TFunction[];
  readonly structs: readonly TStruct[];
  readonly bindings: readonly BindingInfo[];
  readonly parms: readonly ParmUse[];
};
