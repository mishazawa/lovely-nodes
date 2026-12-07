// The columns a run reads and writes, from the program's bindings and the input
// geometry. A bound attribute that exists is read from the input; one that does
// not reads its type's default. A written attribute gets an output column: a copy
// of the input's (so elements that do not run keep their value) or a new one
// filled with the default. Unwritten attributes are never copied: the output
// shares them with the input. An input attribute whose type differs from the
// binding's is a problem, and the run does not happen.
import {
  attributeSize,
  createAttribute,
  createStringInterner,
  elementCount,
  getAttribute,
  type Attribute,
  type AttributeType,
  type ElementClass,
  type Geometry,
  type StringInterner,
} from "../geometry/index.js";
import type { ProgramColumn } from "./generate.js";
import { snippetError, type SnippetProblem } from "./problems.js";
import type { BindingInfo } from "./typed.js";
import { typeName, type Type } from "./types.js";

/** How to make the output attribute of a written binding once the run is done. */
export type PendingOutput = { readonly name: string; readonly finish: () => Attribute };

export type PreparedColumns =
  | { readonly type: "ok"; readonly columns: ProgramColumn[]; readonly outputs: PendingOutput[] }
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

export function prepareColumns(
  bindings: readonly BindingInfo[],
  input: Geometry,
  elementClass: ElementClass,
): PreparedColumns {
  const problems: SnippetProblem[] = [];
  const columns: ProgramColumn[] = [];
  const outputs: PendingOutput[] = [];
  const count = elementCount(input, elementClass);
  for (const binding of bindings) {
    const type = attributeTypeOf(binding.valueType);
    if (type === undefined) {
      problems.push(snippetError(`@${binding.name}: ${typeName(binding.valueType)} attributes are not supported yet`, binding.range));
      continue;
    }
    const existing = getAttribute(input, elementClass, binding.name);
    if (existing !== undefined && existing.type !== type) {
      const message = `@${binding.name} is bound as ${type}, but the input's ${elementClass} attribute ${binding.name} is ${existing.type}`;
      problems.push(snippetError(message, binding.range));
      continue;
    }
    const source = existing ?? createAttribute(type, 1);
    const stride = existing === undefined ? 0 : attributeSize(type);
    const output = binding.written ? outputColumn(binding.name, existing ?? createAttribute(type, count), existing !== undefined) : null;
    columns.push({
      read: source.type === "string" ? source.indices : source.values,
      stride,
      strings: source.type === "string" ? source.strings : null,
      write: output?.write ?? null,
      intern: output?.intern ?? null,
    });
    if (output !== null) outputs.push(output.pending);
  }
  return problems.length > 0 ? { type: "error", problems } : { type: "ok", columns, outputs };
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
      pending: { name, finish: () => ({ ...base, indices, strings: interner.strings() }) },
    };
  }
  if (base.type === "int") {
    const values = fromInput ? base.values.slice() : base.values;
    return { write: values, intern: null, pending: { name, finish: () => ({ ...base, values }) } };
  }
  const values = fromInput ? base.values.slice() : base.values;
  return { write: values, intern: null, pending: { name, finish: () => ({ ...base, values }) } };
}
