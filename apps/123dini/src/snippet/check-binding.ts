// Attribute bindings `@name` (SideFX `vex/snippets`): the type of each, the
// read-only element values, and the binding list the runtime works from.
//
// Type: the prefix wins (`f u v p i 2 3 4 s d`); without one, the table of known
// names; otherwise float. The same name bound with two types is an error. The
// read-only values (@ptnum, @numpt, @Time, …) are ints and floats the runtime
// supplies; writing them is an error.
import type { Binding } from "./ast.js";
import { errorExpression, reportError, SILENT_ERROR, type CheckState } from "./check-state.js";
import type { BindingPrefix } from "./tokens.js";
import type { BuiltinName, TExpr, TRoot } from "./typed.js";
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

function isBuiltin(name: string): name is BuiltinName {
  return BUILTIN_TYPES.has(name as BuiltinName);
}

/** The type `@name` binds with the given prefix, or a message saying why it cannot be bound (yet). */
export function bindingType(prefix: BindingPrefix | null, isArray: boolean, name: string): Type | string {
  if (isArray) return "array attributes are not supported yet";
  if (prefix === "d") return "dict attributes are not supported yet";
  if (/^opinput\d+_/.test(name)) return "reading other inputs (@opinputN_) is not supported yet";
  if (name.startsWith("group_")) return "group bindings (@group_) are not supported yet";
  if (prefix !== null) return PREFIX_TYPES[prefix];
  return BUILTIN_TYPES.get(name as BuiltinName) ?? KNOWN_TYPES.get(name) ?? FLOAT;
}

export type BindingUse = { read: boolean; write: boolean };

/** `@name` as an expression (read) or the root of an lvalue (write; component writes also read). */
export function useBinding(state: CheckState, node: Binding, use: BindingUse): TExpr {
  const resolved = bindingType(node.prefix, node.isArray, node.name);
  if (typeof resolved === "string") return errorExpression(state, resolved, node.range);
  if (isBuiltin(node.name)) {
    const builtinType = BUILTIN_TYPES.get(node.name) as Type;
    if (!typeEquals(resolved, builtinType)) {
      return errorExpression(state, `@${node.name} is ${typeName(builtinType)}, not ${typeName(resolved)}`, node.range);
    }
    if (use.write) return errorExpression(state, `@${node.name} is read-only`, node.range);
    return { type: "builtin", name: node.name, valueType: builtinType };
  }
  const index = slotFor(state, node, resolved);
  if (index === undefined) return SILENT_ERROR;
  const slot = state.bindings[index];
  if (slot !== undefined) {
    if (use.read) slot.read = true;
    if (use.write) slot.written = true;
  }
  return { type: "binding", index, valueType: resolved };
}

/** The lvalue root of a binding expression from `useBinding`, or undefined for errors and read-only values. */
export function bindingRoot(expression: TExpr): TRoot | undefined {
  return expression.type === "binding" ? { type: "binding", index: expression.index, valueType: expression.valueType } : undefined;
}

function slotFor(state: CheckState, node: Binding, valueType: Type): number | undefined {
  const existing = state.bindingIndex.get(node.name);
  if (existing !== undefined) {
    const slot = state.bindings[existing];
    if (slot !== undefined && !typeEquals(slot.valueType, valueType)) {
      reportError(
        state,
        `@${node.name} is bound as ${typeName(valueType)} here but as ${typeName(slot.valueType)} before`,
        node.range,
      );
      return undefined;
    }
    return existing;
  }
  const index = state.bindings.length;
  state.bindings.push({ name: node.name, valueType, read: false, written: false, range: node.range });
  state.bindingIndex.set(node.name, index);
  return index;
}
