// Attribute bindings `@name` (SideFX `vex/snippets`): the type of each, the
// read-only element values, groups, other inputs, attribute declarations, and the
// binding list the runtime works from.
//
// Kinds of name:
// - `@group_name`: membership of the current element in group `name`, an int
//   (0/1); written non-zero means member. Prefix `i` or none.
// - `@opinputN_name` (N = 0…3): attribute `name` of input N at the current
//   element's index, read-only; the prefix is required.
// - anything else: an attribute. The read-only element values (@ptnum, @numpt,
//   @Time, …) are ints and floats the runtime supplies; writing them is an error.
//
// Type: the prefix wins (`f u v p i 2 3 4 s d`); without one, the type of an
// attribute declaration (`vector @up = …;`) if one came first; then the table of
// known names; otherwise float. The same name bound with two types is an error.
import type { Binding } from "./ast.js";
import { errorExpression, reportError, SILENT_ERROR, type BindingSlot, type CheckState } from "./check-state.js";
import type { SourceRange } from "./problems.js";
import type { BindingPrefix } from "./tokens.js";
import type { BindingKind, BuiltinName, ConstantValue, TExpr, TRoot } from "./typed.js";
import { FLOAT, INT, MATRIX, MATRIX2, MATRIX3, STRING, VECTOR, VECTOR2, VECTOR4, typeEquals, typeName, type Type } from "./types.js";

const PREFIX_TYPES: Readonly<Record<Exclude<BindingPrefix, "d">, Type>> = {
  f: FLOAT,
  u: VECTOR2,
  v: VECTOR,
  p: VECTOR4,
  i: INT,
  "2": MATRIX2,
  "3": MATRIX3,
  "4": MATRIX,
  s: STRING,
};

const KNOWN_VECTOR = [
  "P", "Cd", "N", "v", "up", "uv", "accel", "force", "rest", "scale", "torque", "vel", "w", "center",
  "uv1", "uv2", "uv3", "uv4", "uv5", "uv6", "uv7", "uv8", "uv9",
];
const KNOWN_TYPES: ReadonlyMap<string, Type> = new Map<string, Type>([
  ...KNOWN_VECTOR.map((name): [string, Type] => [name, VECTOR]),
  ["orient", VECTOR4],
  ["rot", VECTOR4],
  ["backtrack", VECTOR4],
  ["id", INT],
  ["nextid", INT],
  ["pstate", INT],
  ["name", STRING],
  ["instance", STRING],
]);

const BUILTIN_TYPES: ReadonlyMap<BuiltinName, Type> = new Map<BuiltinName, Type>([
  ["ptnum", INT],
  ["primnum", INT],
  ["vtxnum", INT],
  ["elemnum", INT],
  ["numpt", INT],
  ["numprim", INT],
  ["numvtx", INT],
  ["numelem", INT],
  ["Time", FLOAT],
  ["Frame", FLOAT],
  ["TimeInc", FLOAT],
]);

/** The highest input `@opinputN_` may read. */
const MAX_INPUT = 3;

function isBuiltin(name: string): name is BuiltinName {
  return BUILTIN_TYPES.has(name as BuiltinName);
}

/** What a binding name refers to. */
export type BindingTarget = { readonly kind: BindingKind; readonly attribute: string; readonly input: number };

export function bindingTarget(name: string): BindingTarget {
  const input = /^opinput(\d+)_(.+)$/.exec(name);
  if (input !== null) return { kind: "input", attribute: input[2] as string, input: Number(input[1]) };
  if (name.startsWith("group_") && name.length > "group_".length) {
    return { kind: "group", attribute: name.slice("group_".length), input: 0 };
  }
  return { kind: "attribute", attribute: name, input: 0 };
}

/**
 * The type `@name` binds with the given prefix, or a message saying why it cannot
 * be bound. `declared` is the type of an earlier attribute declaration of the name.
 */
export function bindingType(prefix: BindingPrefix | null, isArray: boolean, name: string, declared?: Type): Type | string {
  if (isArray) return "array attributes are not supported yet";
  if (prefix === "d") return "dict attributes are not supported yet";
  const target = bindingTarget(name);
  if (target.kind === "group") {
    if (prefix !== null && prefix !== "i") return `@${name} is a group membership, an int: write i@${name} or @${name}`;
    return INT;
  }
  if (target.kind === "input") {
    if (target.input > MAX_INPUT) return `@${name}: inputs are numbered 0 to ${MAX_INPUT}`;
    if (prefix === null) return `@${name} needs a type prefix, e.g. f@${name} or v@${name}`;
  }
  if (prefix !== null) return PREFIX_TYPES[prefix];
  return declared ?? BUILTIN_TYPES.get(name as BuiltinName) ?? KNOWN_TYPES.get(name) ?? FLOAT;
}

export type BindingUse = { read: boolean; write: boolean };

/** `@name` as an expression (read) or the root of an lvalue (write; component writes also read). */
/** Functions are compiled outside the snippet's element loop: they cannot bind attributes (`// houdini-check`). */
export const BINDING_IN_FUNCTION = "attributes (@name) cannot be used inside functions; pass them as arguments";

/** A parm expression has no geometry to read: it runs once, not per element. */
export const BINDING_IN_EXPRESSION = "attributes (@name) cannot be used in a parm expression";

export function useBinding(state: CheckState, node: Binding, use: BindingUse): TExpr {
  if (state.context === "expression") return errorExpression(state, BINDING_IN_EXPRESSION, node.range);
  if (state.functionStack.length > 0) return errorExpression(state, BINDING_IN_FUNCTION, node.range);
  const slot = slotOf(state, node.name);
  const declared = slot !== undefined && slot.declared !== null ? slot.valueType : undefined;
  const resolved = bindingType(node.prefix, node.isArray, node.name, declared);
  if (typeof resolved === "string") return errorExpression(state, resolved, node.range);
  const target = bindingTarget(node.name);
  if (target.kind === "attribute" && isBuiltin(node.name)) {
    const builtinType = BUILTIN_TYPES.get(node.name) as Type;
    if (!typeEquals(resolved, builtinType)) {
      return errorExpression(state, `@${node.name} is ${typeName(builtinType)}, not ${typeName(resolved)}`, node.range);
    }
    if (use.write) return errorExpression(state, `@${node.name} is read-only`, node.range);
    return { type: "builtin", name: node.name, valueType: builtinType };
  }
  if (target.kind === "input" && use.write) return errorExpression(state, `@${node.name} reads another input and is read-only`, node.range);
  const index = slotFor(state, node.name, resolved, node.range);
  if (index === undefined) return SILENT_ERROR;
  const used = state.bindings[index];
  if (used !== undefined) {
    if (use.read) used.read = true;
    if (use.write) used.written = true;
  }
  return { type: "binding", index, valueType: resolved };
}

/**
 * `type @name = value;`: binds `@name` with `type` and records `value` as the
 * default of the attribute if the run has to create it.
 */
export function declareBinding(state: CheckState, node: Binding, declaredType: Type, value: ConstantValue): void {
  const target = bindingTarget(node.name);
  if (target.kind !== "attribute" || isBuiltin(node.name)) {
    reportError(state, `@${node.name} cannot be declared`, node.range);
    return;
  }
  const resolved = bindingType(node.prefix, node.isArray, node.name, declaredType);
  if (typeof resolved === "string") {
    reportError(state, resolved, node.range);
    return;
  }
  if (!typeEquals(resolved, declaredType)) {
    reportError(state, `@${node.name} is declared ${typeName(declaredType)} but its prefix says ${typeName(resolved)}`, node.range);
    return;
  }
  const existing = slotOf(state, node.name);
  if (existing !== undefined && existing.declared !== null) {
    reportError(state, `@${node.name} is already declared`, node.range);
    return;
  }
  const index = slotFor(state, node.name, declaredType, node.range);
  const slot = index === undefined ? undefined : state.bindings[index];
  if (slot !== undefined) slot.declared = value;
}

/** The lvalue root of a binding expression from `useBinding`, or undefined for errors and read-only values. */
export function bindingRoot(expression: TExpr): TRoot | undefined {
  return expression.type === "binding" ? { type: "binding", index: expression.index, valueType: expression.valueType } : undefined;
}

function slotOf(state: CheckState, name: string): BindingSlot | undefined {
  const index = state.bindingIndex.get(name);
  return index === undefined ? undefined : state.bindings[index];
}

function slotFor(state: CheckState, name: string, valueType: Type, range: SourceRange): number | undefined {
  const existing = state.bindingIndex.get(name);
  if (existing !== undefined) {
    const slot = state.bindings[existing];
    if (slot !== undefined && !typeEquals(slot.valueType, valueType)) {
      reportError(state, `@${name} is bound as ${typeName(valueType)} here but as ${typeName(slot.valueType)} before`, range);
      return undefined;
    }
    return existing;
  }
  const index = state.bindings.length;
  const target = bindingTarget(name);
  state.bindings.push({ name, ...target, valueType, read: false, written: false, declared: null, range });
  state.bindingIndex.set(name, index);
  return index;
}
