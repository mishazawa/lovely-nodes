// The columns a run reads and writes, from the program's bindings and the inputs.
//
// Attributes: a read looks the name up in the run class's order (run-class.ts)
// and reads the first class that has it, at the row of the element, its point or
// its primitive. A missing attribute reads its default (a declaration's value or
// the type's zero). A written attribute gets an output column on the run-over
// class: a copy of the run-over class's column if it has one, else a new column
// (when the name exists only on another class, the snippet creates a run-over
// attribute of that name; the other class's attribute is left alone, as Houdini
// does). A declared attribute missing everywhere is created on the run-over class
// filled with the declared value. Unwritten columns are never copied: the output
// shares them with the input. A found attribute of another type than the binding
// is a problem, and the run does not happen.
//
// Groups (`@group_name`): membership on the run-over class only; a missing group
// reads 0; a written group gets a copy (or a new zeroed column). Detail has no groups.
//
// Other inputs (`@opinputN_name`): input N's attribute looked up the same way, at
// the same element numbers; a row past its end, a missing input or attribute
// reads the default (with one warning per binding).
import {
  attributeSize,
  createAttribute,
  createStringInterner,
  elementCount,
  getAttribute,
  getGroup,
  type Attribute,
  type AttributeType,
  type ElementClass,
  type Geometry,
  type StringInterner,
} from "../geometry/index.js";
import { rowCode, type ProgramColumn } from "./generate.js";
import { snippetError, snippetWarning, type SnippetProblem } from "./problems.js";
import type { LookupStep, RunClass } from "./run-class.js";
import type { BindingInfo } from "./typed.js";
import { typeName, type Type } from "./types.js";

/** How to make an output column once the run is done. */
export type PendingOutput =
  | { readonly type: "attribute"; readonly name: string; readonly finish: () => Attribute }
  | { readonly type: "group"; readonly name: string; readonly finish: () => Uint8Array };

export type PreparedColumns =
  | {
      readonly type: "ok";
      readonly columns: ProgramColumn[];
      readonly outputs: PendingOutput[];
      readonly warnings: SnippetProblem[];
    }
  | { readonly type: "error"; readonly problems: SnippetProblem[] };

/** The attribute type a binding's type is stored as; undefined for types with no attribute column yet. */
export function attributeTypeOf(t: Type): AttributeType | undefined {
  switch (t.type) {
    case "int":
    case "float":
    case "vector2":
    case "vector":
    case "vector4":
    case "matrix2":
    case "matrix3":
    case "matrix":
    case "string":
      return t.type;
    default:
      return undefined;
  }
}

type Found = { readonly attribute: Attribute; readonly step: LookupStep };

/** The first attribute `name` along `lookup` in `geometry`. */
export function lookupAttribute(geometry: Geometry, lookup: readonly LookupStep[], name: string): Found | undefined {
  for (const step of lookup) {
    const attribute = getAttribute(geometry, step.elementClass, name);
    if (attribute !== undefined) return { attribute, step };
  }
  return undefined;
}

type Collect = { problems: SnippetProblem[]; warnings: SnippetProblem[]; outputs: PendingOutput[] };

export function prepareColumns(bindings: readonly BindingInfo[], inputs: readonly (Geometry | undefined)[], runClass: RunClass): PreparedColumns {
  const collect: Collect = { problems: [], warnings: [], outputs: [] };
  const columns: ProgramColumn[] = [];
  for (const binding of bindings) {
    const column = prepareColumn(binding, inputs, runClass, collect);
    if (column !== undefined) columns.push(column);
  }
  if (collect.problems.length > 0) return { type: "error", problems: collect.problems };
  return { type: "ok", columns, outputs: collect.outputs, warnings: collect.warnings };
}

function prepareColumn(
  binding: BindingInfo,
  inputs: readonly (Geometry | undefined)[],
  runClass: RunClass,
  collect: Collect,
): ProgramColumn | undefined {
  const input = inputs[0] as Geometry;
  if (binding.kind === "group") return groupColumn(binding, input, runClass.elementClass, collect);
  const type = attributeTypeOf(binding.valueType);
  if (type === undefined) {
    collect.problems.push(snippetError(`@${binding.name}: ${typeName(binding.valueType)} attributes are not supported yet`, binding.range));
    return undefined;
  }
  if (binding.kind === "input") return otherInputColumn(binding, type, inputs[binding.input], runClass, collect);

  const found = lookupAttribute(input, runClass.lookup, binding.attribute);
  if (found !== undefined && found.attribute.type !== type) {
    const message = `@${binding.name} is bound as ${type}, but the input's ${found.step.elementClass} attribute ${binding.attribute} is ${found.attribute.type}`;
    collect.problems.push(snippetError(message, binding.range));
    return undefined;
  }
  const declared = binding.declared ?? undefined;
  const runOver = runClass.elementClass;
  const ownColumn = found !== undefined && found.step.elementClass === runOver ? found.attribute : undefined;
  let write: OutputColumn | null = null;
  if (binding.written || (binding.declared !== null && found === undefined)) {
    const base = ownColumn ?? createAttribute(type, elementCount(input, runOver), declared);
    write = outputColumn(binding.attribute, base, ownColumn !== undefined);
    collect.outputs.push(write.pending);
  }
  return found === undefined
    ? { ...defaultColumn(type, declared), write: write?.write ?? null, intern: write?.intern ?? null }
    : { ...sourceColumn(found), write: write?.write ?? null, intern: write?.intern ?? null };
}

type ReadPart = Pick<ProgramColumn, "read" | "stride" | "row" | "count" | "strings">;

/** One row of the default, read by every element. */
function defaultColumn(type: AttributeType, declared?: number | string | readonly number[]): ReadPart {
  const attribute = createAttribute(type, 1, declared);
  return { ...valuesOf(attribute), stride: 0, row: 0, count: 1 };
}

function sourceColumn(found: Found): ReadPart {
  const { attribute, step } = found;
  const detail = step.row === "detail";
  return {
    ...valuesOf(attribute),
    stride: detail ? 0 : attributeSize(attribute.type),
    row: detail ? 0 : rowCode(step.row as Exclude<typeof step.row, "detail">),
    count: detail ? 1 : rowCountOf(attribute),
  };
}

function valuesOf(attribute: Attribute): Pick<ProgramColumn, "read" | "strings"> {
  return attribute.type === "string"
    ? { read: attribute.indices, strings: attribute.strings }
    : { read: attribute.values, strings: null };
}

function rowCountOf(attribute: Attribute): number {
  return attribute.type === "string" ? attribute.indices.length : attribute.values.length / attribute.size;
}

function groupColumn(binding: BindingInfo, input: Geometry, runOver: ElementClass, collect: Collect): ProgramColumn | undefined {
  if (runOver === "detail") {
    collect.problems.push(snippetError(`@${binding.name}: the detail has no groups`, binding.range));
    return undefined;
  }
  const existing = getGroup(input, runOver, binding.attribute);
  let write: Uint8Array | null = null;
  if (binding.written) {
    const membership = existing === undefined ? new Uint8Array(elementCount(input, runOver)) : existing.slice();
    write = membership;
    collect.outputs.push({ type: "group", name: binding.attribute, finish: () => membership });
  }
  const read = existing ?? new Uint8Array(1);
  return { read, stride: existing === undefined ? 0 : 1, row: 0, count: read.length, strings: null, write, intern: null };
}

/** An `@opinputN_` column: input N's values plus one default row after the last (see generate.ts). */
function otherInputColumn(
  binding: BindingInfo,
  type: AttributeType,
  geometry: Geometry | undefined,
  runClass: RunClass,
  collect: Collect,
): ProgramColumn {
  const fallback = { ...defaultColumn(type), write: null, intern: null };
  if (geometry === undefined) {
    collect.warnings.push(snippetWarning(`@${binding.name}: input ${binding.input} is not connected; reading defaults`, binding.range));
    return fallback;
  }
  const found = lookupAttribute(geometry, runClass.lookup, binding.attribute);
  if (found === undefined) {
    collect.warnings.push(snippetWarning(`@${binding.name}: input ${binding.input} has no attribute ${binding.attribute}; reading defaults`, binding.range));
    return fallback;
  }
  if (found.attribute.type !== type) {
    collect.warnings.push(
      snippetWarning(`@${binding.name} is bound as ${type}, but input ${binding.input}'s attribute ${binding.attribute} is ${found.attribute.type}; reading defaults`, binding.range),
    );
    return fallback;
  }
  const source = sourceColumn(found);
  return { ...withDefaultRow(found.attribute, source), write: null, intern: null };
}

/** `source` with the type's default appended as row `count`. */
function withDefaultRow(attribute: Attribute, source: ReadPart): ReadPart {
  if (source.stride === 0) return source;
  if (attribute.type === "string") {
    const strings = [...attribute.strings, attribute.default];
    const read = new Int32Array(attribute.indices.length + 1);
    read.set(attribute.indices);
    read[attribute.indices.length] = strings.length - 1;
    return { ...source, read, strings };
  }
  if (attribute.type === "int") {
    const read = new Int32Array(attribute.values.length + 1);
    read.set(attribute.values);
    read[attribute.values.length] = attribute.default;
    return { ...source, read };
  }
  const read = new Float32Array(attribute.values.length + attribute.size);
  read.set(attribute.values);
  read.set(attribute.default, attribute.values.length);
  return { ...source, read };
}

type OutputColumn = {
  write: Float32Array | Int32Array;
  intern: ((value: string) => number) | null;
  pending: PendingOutput;
};

/** The output column of a written attribute: `base`'s values, copied if they belong to the input. */
function outputColumn(name: string, base: Attribute, fromInput: boolean): OutputColumn {
  if (base.type === "string") {
    const indices = fromInput ? base.indices.slice() : base.indices;
    const interner: StringInterner = createStringInterner(base.strings);
    return {
      write: indices,
      intern: interner.intern,
      pending: { type: "attribute", name, finish: () => ({ ...base, indices, strings: interner.strings() }) },
    };
  }
  if (base.type === "int") {
    const values = fromInput ? base.values.slice() : base.values;
    return { write: values, intern: null, pending: { type: "attribute", name, finish: () => ({ ...base, values }) } };
  }
  const values = fromInput ? base.values.slice() : base.values;
  return { write: values, intern: null, pending: { type: "attribute", name, finish: () => ({ ...base, values }) } };
}
