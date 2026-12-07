// Typed expressions → JS source. Every decision about types was made by the
// checker; here each node maps to a JS form: ints stay 32-bit (`| 0`,
// `Math.imul`, `h.idiv`), floats are plain JS numbers, vectors and matrices are
// arrays handled by the helpers `h.*` (runtime-helpers.ts), strings are JS strings,
// comparisons give 1 or 0. Everything is parenthesized; readability of the output
// is secondary.
import type { TAssign, TBinary, TExpr } from "./typed.js";
import { isAggregate, isScalar, matrixSize, vectorSize, type Type } from "./types.js";

/** Mutable state of one generation: the count of temporaries the element function declares. */
export type GenerateState = { temps: number };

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

/** The zero value of a type: 0, "", or an array of zeros. */
export function zeroOf(t: Type): string {
  if (t.type === "string") return '""';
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
  if (l.type === "string") return `((${a}) + (${b}))`;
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

/** See TAssign: a whole root is assigned directly; a part goes through `h.setc`/`h.setpart` (arrays are never changed in place). */
function assignment(g: GenerateState, e: TAssign): string {
  const root = e.target.root.type === "local" ? e.target.root.name : `b${e.target.root.index}`;
  const part = e.target.part;
  if (part === null) {
    if (e.result === "new") return `(${root} = ${generateExpression(g, e.value, root)})`;
    const old = newTemp(g);
    return `(${old} = ${root}, ${root} = ${generateExpression(g, e.value, old)}, ${old})`;
  }
  const steps: string[] = [];
  let offset: string;
  if (part.offset.type === "number") {
    offset = String(part.offset.value);
  } else {
    offset = newTemp(g);
    steps.push(`${offset} = ${generateExpression(g, part.offset)}`);
  }
  const read = part.width === 1 ? `${root}[${offset}]` : `h.part(${root}, ${offset}, ${part.width})`;
  const write = (value: string): string =>
    part.width === 1 ? `h.setc(${root}, ${offset}, ${value})` : `h.setpart(${root}, ${offset}, ${value})`;
  const value = newTemp(g);
  if (e.result === "new") {
    steps.push(`${value} = ${generateExpression(g, e.value, read)}`, `${root} = ${write(value)}`, value);
  } else {
    const old = newTemp(g);
    steps.push(`${old} = ${read}`, `${value} = ${generateExpression(g, e.value, old)}`, `${root} = ${write(value)}`, old);
  }
  return `(${steps.join(", ")})`;
}
