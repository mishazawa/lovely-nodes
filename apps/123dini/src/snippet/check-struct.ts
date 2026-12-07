// Structs (SideFX `vex/lang`, "Structs"): definitions at the top level of a
// snippet, members with constant defaults (or the type's zero), methods.
// - A struct is known after its definition; the same name twice is an error.
// - Values: `name s;` and `name()` are the defaults; `name(a, b, …)` sets every
//   member in order; `name s = {a, b}` sets the first members, the rest keep
//   their defaults (`// houdini-check`). Like arrays, struct values are copied
//   when stored (check-convert.ts `owned`).
// - Members: `s.field` reads and writes; inside a method `this` is the object
//   and a bare member name means `this.name` (a local or parameter of the same
//   name hides it). `obj->method(…)` calls a method with `obj` as `this`, by
//   reference: changes the method makes to `this` reach `obj`.
// - Methods are user functions with `this` as their first parameter
//   (check-function.ts); a method can call the methods defined before it.
import type { BraceList, Call, Expression, MethodCall, StructDefinition } from "./ast.js";
import { checkBraceList } from "./check-brace.js";
import { isConstant } from "./check-constant.js";
import { convertForAssignment, owned } from "./check-convert.js";
import { checkExpression } from "./check-expression.js";
import { checkFunctionDefinition, userCall, type BodyChecker } from "./check-function.js";
import { errorExpression, reportError, SILENT_ERROR, type CheckState, type StructInfo } from "./check-state.js";
import { declaratorType } from "./check-statement.js";
import { resolveTypeSpec } from "./check-type-spec.js";
import { resolveOverload } from "./functions-resolve.js";
import { signatureText, type Overload } from "./functions.js";
import type { TExpr } from "./typed.js";
import { INT, arrayOf, isError, typeName, type StructField, type StructType, type Type } from "./types.js";

export function checkStructDefinition(state: CheckState, def: StructDefinition, checkBody: BodyChecker): void {
  if (state.scopes.length > 1 || state.functionStack.length > 0) {
    reportError(state, "structs can only be defined at the top level of a snippet", def.nameRange);
    return;
  }
  if (state.structs.has(def.name)) {
    reportError(state, `struct '${def.name}' is already defined`, def.nameRange);
    return;
  }
  const fields: StructField[] = [];
  const defaults: TExpr[] = [];
  for (const declaration of def.members) {
    const base = resolveTypeSpec(state, declaration.baseType);
    for (const declarator of declaration.declarators) {
      const t = declaratorType(state, base, declarator);
      if (fields.some((field) => field.name === declarator.name)) {
        reportError(state, `struct '${def.name}' already has a member '${declarator.name}'`, declarator.nameRange);
        continue;
      }
      if (t === undefined) continue;
      let value: TExpr = { type: "default", valueType: t };
      if (declarator.init !== null) {
        const init = convertForAssignment(state, checkExpression(state, declarator.init, t), t, declarator.init.range);
        if (!isError(init.valueType) && !isConstant(init)) {
          reportError(state, "a struct member's default must be a constant", declarator.init.range);
        } else if (!isError(init.valueType)) {
          value = init;
        }
      }
      fields.push({ name: declarator.name, valueType: t });
      defaults.push(value);
    }
  }
  const type: StructType = { type: "struct", name: def.name, fields };
  const info: StructInfo = { type, defaults, methods: new Map() };
  state.structs.set(def.name, info);
  state.structOrder.push({ valueType: type, defaults });
  // `len` of an array of this struct (the core table lists the built-in element types only).
  const scope = state.functionScopes[0] as Map<string, Overload[]>;
  const lenOverload: Overload = { params: [arrayOf(type)], returns: INT, emit: (args) => `(${args[0] ?? ""}).length` };
  scope.set("len", [...(scope.get("len") ?? []), lenOverload]);
  for (const method of def.methods) checkFunctionDefinition(state, method, checkBody, info);
}

/** `name()` (the defaults) or `name(a, b, …)` (every member, in order). */
export function checkStructConstructor(state: CheckState, info: StructInfo, e: Call): TExpr {
  const fields = structFields(info);
  if (e.args.length === 0) {
    return { type: "default", valueType: info.type };
  }
  if (e.args.length !== fields.length) {
    e.args.forEach((arg) => checkExpression(state, arg));
    const name = structName(info);
    return errorExpression(state, `${name}() takes no arguments or all ${fields.length} members in order (${fields.map((f) => f.name).join(", ")})`, e.range);
  }
  return buildFromValues(state, info, e.args, false);
}

/** `name s = {a, b}`: the first members from the list, the rest their defaults. */
export function checkStructBrace(state: CheckState, info: StructInfo, e: BraceList): TExpr {
  const fields = structFields(info);
  if (e.elements.length > fields.length) {
    return errorExpression(state, `struct '${structName(info)}' has ${fields.length} members, not ${e.elements.length}`, e.range);
  }
  return buildFromValues(state, info, e.elements, true);
}

function buildFromValues(state: CheckState, info: StructInfo, nodes: readonly Expression[], brace: boolean): TExpr {
  const fields = structFields(info);
  const values: TExpr[] = [];
  let failed = false;
  fields.forEach((field, i) => {
    const node = nodes[i];
    if (node === undefined) {
      values.push(info.defaults[i] as TExpr);
      return;
    }
    const value =
      brace && node.type === "BraceList" ? checkBraceList(state, node, field.valueType) : checkExpression(state, node, field.valueType);
    const converted = convertForAssignment(state, value, field.valueType, node.range);
    if (isError(converted.valueType)) failed = true;
    values.push(owned(converted));
  });
  return failed ? SILENT_ERROR : { type: "structBuild", fields: values, valueType: info.type };
}

function structFields(info: StructInfo): readonly StructField[] {
  return info.type.type === "struct" ? info.type.fields : [];
}

function structName(info: StructInfo): string {
  return info.type.type === "struct" ? info.type.name : "";
}

/** The struct info of a struct type. */
export function structOf(state: CheckState, t: Type): StructInfo | undefined {
  return t.type === "struct" ? state.structs.get(t.name) : undefined;
}

/** `object.name` of a struct value, or an error. */
export function checkFieldRead(state: CheckState, object: TExpr, name: string, nameRange: Expression["range"]): TExpr {
  const t = object.valueType;
  const field = t.type === "struct" ? t.fields.find((f) => f.name === name) : undefined;
  if (field === undefined) return errorExpression(state, `'${name}' is not a member of ${typeName(t)}`, nameRange);
  return { type: "field", object, field: name, valueType: field.valueType };
}

/** The member `name` of the struct of the method being checked, if any (bare member names in methods). */
export function thisMember(state: CheckState, name: string): { local: TExpr; field: StructField } | undefined {
  const context = state.functionStack[state.functionStack.length - 1];
  const self = context?.thisLocal;
  if (context === undefined || self === null || self === undefined || context.thisStruct === null) return undefined;
  const t = context.thisStruct.type;
  const field = t.type === "struct" ? t.fields.find((f) => f.name === name) : undefined;
  if (field === undefined) return undefined;
  return { local: { type: "local", name: self.jsName, valueType: self.valueType }, field };
}

/** `object->method(args)`: `object` is passed by reference as `this`. */
export function checkMethodCall(state: CheckState, e: MethodCall, expected?: Type): TExpr {
  const object = checkExpression(state, e.object);
  const args = e.args.map((arg) => checkExpression(state, arg));
  if (isError(object.valueType) || args.some((arg) => isError(arg.valueType))) return SILENT_ERROR;
  const info = structOf(state, object.valueType);
  if (info === undefined) return errorExpression(state, `'->' calls a method of a struct, not of ${typeName(object.valueType)}`, e.range);
  const overloads = info.methods.get(e.method);
  if (overloads === undefined) {
    return errorExpression(state, `struct '${structName(info)}' has no method '${e.method}'`, e.methodRange);
  }
  const argTypes = [object.valueType, ...args.map((arg) => arg.valueType)];
  const resolution = resolveOverload(overloads, argTypes, expected);
  if (resolution.type !== "found") {
    const shown = args.map((arg) => typeName(arg.valueType)).join(", ");
    const candidates = resolution.candidates.map((c) => signatureText(e.method, { ...c, params: c.params.slice(1) })).join("; ");
    const what = resolution.type === "none" ? `no version of ${e.method}() takes (${shown})` : `ambiguous call ${e.method}(${shown})`;
    return errorExpression(state, `${what}; candidates: ${candidates}`, e.range);
  }
  return userCall(state, resolution.overload, [object, ...args], [e.object, ...e.args], e.range);
}
