// Typed expressions → JS source. Every decision about types was made by the
// checker; here each node maps to a JS form: ints stay 32-bit (`| 0`,
// `Math.imul`, `h.idiv`), floats are plain JS numbers, vectors and matrices are
// arrays handled by the helpers `h.*` (runtime-helpers.ts), strings are JS strings,
// comparisons give 1 or 0. Everything is parenthesized; readability of the output
// is secondary.
import type { TAssign, TBinary, TExpr, TLValue, TRefCall, TStep, TUserCall } from "./typed.js";
import { isAggregate, isScalar, matrixSize, typeName, vectorSize, type Type } from "./types.js";

/**
 * Mutable state of one generation (the element function, or one user function):
 * the count of temporaries it declares and, in a function that writes parameters,
 * the JS statements storing them for the caller (run before every return).
 */
export type GenerateState = { temps: number; readonly outs: readonly string[] };

export function newTemp(g: GenerateState): string {
  return `t${g.temps++}`;
}

/** JS of `e`. `current` is the JS of the target's old value inside an assignment's value. */
export function generateExpression(g: GenerateState, e: TExpr, current?: string): string {
  const sub = (x: TExpr): string => generateExpression(g, x, current);
  switch (e.type) {
    case "number":
      return numberLiteral(e.value);
    case "string":
      return JSON.stringify(e.value);
    case "construct":
      return `[${e.elements.map(sub).join(", ")}]`;
    case "default":
      return zeroOf(e.valueType);
    case "local":
      return e.name;
    case "binding":
      return `b${e.index}`;
    case "builtin":
      return `e_${e.name}`;
    case "parm":
      return `p${e.index}`;
    case "convert":
      return conversion(sub(e.operand), e.operand.valueType, e.valueType);
    case "unary":
      return unary(e.operator, sub(e.operand), e.valueType);
    case "binary":
      return binary(e, sub(e.left), sub(e.right));
    case "logical":
      return `((${sub(e.left)}) ${e.operator} (${sub(e.right)}) ? 1 : 0)`;
    case "conditional":
      return `((${sub(e.test)}) ? (${sub(e.consequent)}) : (${sub(e.alternate)}))`;
    case "call":
      return e.overload.emit(e.args.map(sub));
    case "refCall":
      return callWithRefs(g, e, current);
    case "clamp":
      return `h.clampi(${sub(e.operand)}, ${e.size})`;
    case "component": {
      const object = sub(e.object);
      const offset = sub(e.offset);
      return e.width === 1 ? `(${object})[${offset}]` : `h.part(${object}, ${offset}, ${e.width})`;
    }
    case "swizzle": {
      const object = sub(e.object);
      const simple = /^[A-Za-z_$][\w$]*$/.test(object);
      const name = simple ? object : newTemp(g);
      const picked = `[${e.components.map((c) => `${name}[${c}]`).join(", ")}]`;
      return simple ? picked : `(${name} = ${object}, ${picked})`;
    }
    case "assign":
      return assignment(g, e);
    case "current":
      if (current === undefined) throw new Error("generate: 'current' outside an assignment");
      return current;
    case "arrayBuild":
      return `[${e.elements.map(sub).join(", ")}]`;
    case "element": {
      const object = sub(e.object);
      const index = sub(e.index);
      if (e.object.valueType.type === "string") return `h.sindex(${object}, ${index})`;
      return `h.aget(${object}, ${index}, ${tag(e.valueType)})`;
    }
    case "slice": {
      const part = (x: TExpr | null): string => (x === null ? "null" : sub(x));
      const helper = e.object.valueType.type === "string" ? "sslice" : "aslice";
      return `h.${helper}(${sub(e.object)}, ${part(e.start)}, ${part(e.end)}, ${part(e.step)})`;
    }
    case "dictGet":
      return `h.dget(${sub(e.object)}, ${sub(e.key)}, ${tag(e.valueType)})`;
    case "copy":
      return `h.copy(${sub(e.operand)})`;
    case "userCall":
      if (e.writeBacks.length === 0) return `${e.fn}(${e.args.map(sub).join(", ")})`;
      return callWithWriteBacks(g, e, current);
    case "out":
      return `${outName(e.fn)}[${e.index}]`;
    case "structBuild":
      return structLiteral(e.valueType, e.fields.map(sub));
    case "field":
      return `(${sub(e.object)}).${memberName(e.field)}`;
    case "error":
      throw new Error("generate: a program with errors cannot be generated");
  }
}

function numberLiteral(value: number): string {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "(-Infinity)";
  if (value < 0 || Object.is(value, -0)) return `(${Object.is(value, -0) ? "-0" : String(value)})`;
  return String(value);
}

/**
 * A type as the run-time helpers name it (runtime-arrays.ts): a JS string literal,
 * or for a struct its default factory (helpers call it to make a zero).
 */
export function tag(t: Type): string {
  return t.type === "struct" ? structFactory(t.name) : JSON.stringify(typeName(t));
}

/** The JS name of the function giving a struct's default value. */
export function structFactory(name: string): string {
  return `z_${name}`;
}

/** The JS property of a struct member (prefixed: member names never meet Object's own). */
export function memberName(field: string): string {
  return `m_${field}`;
}

/** The JS array where user function `fn` leaves its written parameters. */
export function outName(fn: string): string {
  return `o$${fn}`;
}

/** `{ m_a: …, m_b: … }` for a struct type from one JS value per member. */
export function structLiteral(t: Type, values: readonly string[]): string {
  if (t.type !== "struct") throw new Error("generate: structLiteral of a non-struct");
  return `{ ${t.fields.map((field, i) => `${memberName(field.name)}: ${values[i] ?? "undefined"}`).join(", ")} }`;
}

/** The zero value of a type: 0, "", an array of zeros, an empty array or dict. */
export function zeroOf(t: Type): string {
  if (t.type === "string") return '""';
  if (t.type === "array") return "[]";
  if (t.type === "dict") return "new Map()";
  if (t.type === "struct") return `${structFactory(t.name)}()`;
  if (isAggregate(t)) {
    const n = vectorSize(t) || matrixSize(t) * matrixSize(t);
    return `[${new Array<string>(n).fill("0").join(", ")}]`;
  }
  return "0";
}

function conversion(x: string, from: Type, to: Type): string {
  if (from.type === "int" && to.type === "float") return x;
  if (from.type === "float" && to.type === "int") return `h.ftoi(${x})`;
  if (isScalar(from) && vectorSize(to) > 0) return `h.splat(${x}, ${vectorSize(to)})`;
  if (isScalar(from) && matrixSize(to) > 0) return `h.diag(${x}, ${matrixSize(to)})`;
  if (vectorSize(from) > 0 && vectorSize(to) > 0) return `h.resize(${x}, ${vectorSize(to)})`;
  if (matrixSize(from) > 0 && matrixSize(to) > 0) return `h.mresize(${x}, ${matrixSize(from)}, ${matrixSize(to)})`;
  throw new Error(`generate: no conversion from ${from.type} to ${to.type}`);
}

function unary(operator: "-" | "!" | "~", x: string, t: Type): string {
  if (operator === "!") return `((${x}) ? 0 : 1)`;
  if (operator === "~") return `(~(${x}))`;
  if (t.type === "int") return `((-(${x})) | 0)`;
  if (isAggregate(t)) return `h.neg(${x})`;
  return `(-(${x}))`;
}

const COMPONENT_HELPERS: Readonly<Record<string, string>> = { "+": "add", "-": "sub", "*": "mul", "/": "div", "%": "mod" };

function binary(e: TBinary, a: string, b: string): string {
  const l = e.left.valueType;
  const r = e.right.valueType;
  switch (e.operator) {
    case "+":
    case "-":
    case "*":
    case "/":
    case "%":
      return arithmetic(e.operator, a, b, l, r);
    case "==":
    case "!=": {
      if (isAggregate(l)) return e.operator === "==" ? `h.eq(${a}, ${b})` : `(1 - h.eq(${a}, ${b}))`;
      const js = e.operator === "==" ? "===" : "!==";
      return `((${a}) ${js} (${b}) ? 1 : 0)`;
    }
    case "<":
    case ">":
    case "<=":
    case ">=":
      return `((${a}) ${e.operator} (${b}) ? 1 : 0)`;
    case "~=":
      return `h.match(${a}, ${b})`;
    case "&":
    case "|":
    case "^":
      return `((${a}) ${e.operator} (${b}))`;
  }
}

function arithmetic(operator: "+" | "-" | "*" | "/" | "%", a: string, b: string, l: Type, r: Type): string {
  if (l.type === "int" && r.type === "int") {
    switch (operator) {
      case "+":
      case "-":
        return `(((${a}) ${operator} (${b})) | 0)`;
      case "*":
        return `Math.imul(${a}, ${b})`;
      case "/":
        return `h.idiv(${a}, ${b})`;
      case "%":
        return `h.imod(${a}, ${b})`;
    }
  }
  if (l.type === "string") return `h.cat(${a}, ${b})`;
  if (isScalar(l) && isScalar(r)) return operator === "%" ? `h.fmod(${a}, ${b})` : `((${a}) ${operator} (${b}))`;
  const name = COMPONENT_HELPERS[operator] as string;
  if (isScalar(r)) return `h.${name}s(${a}, ${b})`;
  if (isScalar(l)) return `h.s${name}(${a}, ${b})`;
  if (operator === "*" && matrixSize(r) > 0) {
    const n = matrixSize(r);
    if (matrixSize(l) > 0) return `h.matmul(${a}, ${b}, ${n})`;
    return vectorSize(l) === n ? `h.vecmat(${a}, ${b}, ${n})` : `h.vec3mat4(${a}, ${b})`;
  }
  return `h.${name}(${a}, ${b})`;
}

/**
 * The JS of a place: how to read the whole value there and write a new one.
 * `steps` are JS lines (comma expressions) to run first: temporaries for indexes.
 */
type Place = { readonly read: string; readonly write: (value: string) => string };

/** `js` as a temporary assigned in `steps`, unless it is a plain name or number already. */
function once(g: GenerateState, steps: string[], js: string): string {
  if (/^[A-Za-z_$][\w$]*$|^\d+$/.test(js)) return js;
  const name = newTemp(g);
  steps.push(`${name} = ${js}`);
  return name;
}

/**
 * The place a target's root and steps name. A root is assigned; a container
 * (an array, a dict) is changed in place: every variable owns its containers
 * (check-convert.ts `owned`), so no one else sees the change.
 */
function placeOf(g: GenerateState, target: TLValue, steps: string[]): Place {
  const root = target.root.type === "local" ? target.root.name : `b${target.root.index}`;
  const path: readonly TStep[] = target.steps;
  if (path.length === 0) return { read: root, write: (value) => `${root} = ${value}` };
  let container = root;
  for (let i = 0; i < path.length - 1; i++) {
    const step = path[i] as TStep;
    if (step.type === "dictStep") throw new Error("generate: a dict entry is never stepped into");
    if (step.type === "memberStep") {
      container = once(g, steps, `${container}.${memberName(step.field)}`);
      continue;
    }
    const index = once(g, steps, generateExpression(g, step.index));
    container = once(g, steps, `h.aslot(${container}, ${index}, ${tag(step.elementType)})`);
  }
  const last = path[path.length - 1] as TStep;
  if (last.type === "memberStep") {
    const property = `${container}.${memberName(last.field)}`;
    return { read: property, write: (value) => `${property} = ${value}` };
  }
  if (last.type === "dictStep") {
    const key = once(g, steps, generateExpression(g, last.key));
    return {
      read: "undefined",
      write: (value) => `h.dset(${container}, ${key}, ${tag(target.valueType)}, ${value})`,
    };
  }
  const index = once(g, steps, generateExpression(g, last.index));
  const elementTag = tag(last.elementType);
  return {
    read: `h.aget(${container}, ${index}, ${elementTag})`,
    write: (value) => `h.aset(${container}, ${index}, ${value}, ${elementTag})`,
  };
}

/**
 * See TAssign. The place is read at most once; a part of it (a component, a
 * matrix row) is replaced with `h.setc`/`h.setpart`, which copy the vector or
 * matrix (those are never changed in place).
 */
export function assignment(g: GenerateState, e: TAssign): string {
  const steps: string[] = [];
  const place = placeOf(g, e.target, steps);
  const part = e.target.part;
  if (part === null) {
    if (e.result === "new" && e.target.steps.length === 0) {
      return `(${place.write(generateExpression(g, e.value, place.read))})`;
    }
    const value = newTemp(g);
    if (e.result === "new") {
      steps.push(`${value} = ${generateExpression(g, e.value, place.read)}`, place.write(value), value);
    } else {
      const old = newTemp(g);
      steps.push(`${old} = ${place.read}`, `${value} = ${generateExpression(g, e.value, old)}`, place.write(value), old);
    }
    return `(${steps.join(", ")})`;
  }
  const whole = once(g, steps, place.read);
  const offset = part.offset.type === "number" ? String(part.offset.value) : once(g, steps, generateExpression(g, part.offset));
  const read = part.width === 1 ? `${whole}[${offset}]` : `h.part(${whole}, ${offset}, ${part.width})`;
  const write = (value: string): string =>
    place.write(part.width === 1 ? `h.setc(${whole}, ${offset}, ${value})` : `h.setpart(${whole}, ${offset}, ${value})`);
  const value = newTemp(g);
  if (e.result === "new") {
    steps.push(`${value} = ${generateExpression(g, e.value, read)}`, write(value), value);
  } else {
    const old = newTemp(g);
    steps.push(`${old} = ${read}`, `${value} = ${generateExpression(g, e.value, old)}`, write(value), old);
  }
  return `(${steps.join(", ")})`;
}

/**
 * A user call whose written parameters go back to the argument places. Each
 * place's indexes are evaluated once, before the call (`f(a[i++])` steps `i`
 * once): the argument reads the place through them and the write-back after the
 * call stores through them. The whole value is read again for the store, so a
 * component write-back keeps what the call wrote to the rest of the vector.
 */
function callWithWriteBacks(g: GenerateState, e: TUserCall, current: string | undefined): string {
  const steps: string[] = [];
  const args = e.args.map((arg) => generateExpression(g, arg, current));
  const stores: string[] = [];
  for (const w of e.writeBacks) {
    if (w.value.type !== "out") throw new Error("generate: a write-back stores a parameter");
    if (w.target.steps[w.target.steps.length - 1]?.type === "dictStep") {
      stores.push(assignment(g, w)); // a dict entry has no read through the place: the argument reads it
      continue;
    }
    const place = placeOf(g, w.target, steps);
    const part = w.target.part;
    const value = generateExpression(g, w.value);
    if (part === null) {
      args[w.value.index] = place.read;
      stores.push(place.write(value));
      continue;
    }
    const offset = part.offset.type === "number" ? String(part.offset.value) : once(g, steps, generateExpression(g, part.offset));
    args[w.value.index] = part.width === 1 ? `(${place.read})[${offset}]` : `h.part(${place.read}, ${offset}, ${part.width})`;
    const setter = part.width === 1 ? "setc" : "setpart";
    stores.push(place.write(`h.${setter}(${place.read}, ${offset}, ${value})`));
  }
  const result = newTemp(g);
  return `(${[...steps, `${result} = ${e.fn}(${args.join(", ")})`, ...stores, result].join(", ")})`;
}

/**
 * A library call with by-reference arguments (`Overload.refs`). Each place's
 * indexes are evaluated once and its value read once, into a temporary, before
 * the call; `emit` gets the temporary, may change it in place or assign it, and
 * after the call the temporary is stored back to the place.
 */
function callWithRefs(g: GenerateState, e: TRefCall, current: string | undefined): string {
  const steps: string[] = [];
  const stores: string[] = [];
  const args = e.args.map((arg, i) => {
    const target = e.places[i] ?? null;
    if (target === null) return generateExpression(g, arg, current);
    const place = placeOf(g, target, steps);
    const value = newTemp(g);
    const part = target.part;
    if (part === null) {
      steps.push(`${value} = ${place.read}`);
      stores.push(place.write(value));
      return value;
    }
    const offset = part.offset.type === "number" ? String(part.offset.value) : once(g, steps, generateExpression(g, part.offset));
    steps.push(`${value} = ${part.width === 1 ? `(${place.read})[${offset}]` : `h.part(${place.read}, ${offset}, ${part.width})`}`);
    const setter = part.width === 1 ? "setc" : "setpart";
    stores.push(place.write(`h.${setter}(${place.read}, ${offset}, ${value})`));
    return value;
  });
  const result = newTemp(g);
  return `(${[...steps, `${result} = ${e.overload.emit(args)}`, ...stores, result].join(", ")})`;
}
