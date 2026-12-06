/**
 * Evaluates the subset of ffmpeg's expression language that `scale` and `crop` sizes
 * usually use: numbers, variables, `+ - * /`, unary signs and parentheses. Anything else
 * (functions, `^`, unit suffixes, unknown variables, a non-finite result) gives
 * undefined: the value is unknown, never a guess.
 */
export function evaluateExpression(text: string, variables: Readonly<Record<string, number>>): number | undefined {
  const tokens: readonly string[] = tokenize(text) ?? [];
  if (tokens.length === 0) return undefined;
  let position = 0;

  const peek = (): string | undefined => tokens[position];

  function parseSum(): number | undefined {
    let value = parseProduct();
    while (value !== undefined && (peek() === "+" || peek() === "-")) {
      const operator = tokens[position++];
      const right = parseProduct();
      if (right === undefined) return undefined;
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }

  function parseProduct(): number | undefined {
    let value = parseUnary();
    while (value !== undefined && (peek() === "*" || peek() === "/")) {
      const operator = tokens[position++];
      const right = parseUnary();
      if (right === undefined) return undefined;
      value = operator === "*" ? value * right : value / right;
    }
    return value;
  }

  function parseUnary(): number | undefined {
    const token = peek();
    if (token === "-" || token === "+") {
      position++;
      const operand = parseUnary();
      if (operand === undefined) return undefined;
      return token === "-" ? -operand : operand;
    }
    return parsePrimary();
  }

  function parsePrimary(): number | undefined {
    const token = tokens[position++];
    if (token === undefined) return undefined;
    if (token === "(") {
      const value = parseSum();
      if (tokens[position++] !== ")") return undefined;
      return value;
    }
    if (/^[0-9.]/.test(token)) return Number(token);
    if (/^[A-Za-z_]/.test(token) && Object.hasOwn(variables, token)) return variables[token];
    return undefined;
  }

  const value = parseSum();
  if (position !== tokens.length || value === undefined || !Number.isFinite(value)) return undefined;
  return value;
}

const NUMBER = /^(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:e[+-]?[0-9]+)?/i;
const NAME = /^[A-Za-z_][A-Za-z0-9_]*/;

/** Numbers, names and single-character operators; undefined on any other character. */
function tokenize(text: string): string[] | undefined {
  const tokens: string[] = [];
  let rest = text;
  while (rest.length > 0) {
    const first = rest[0] ?? "";
    if (first === " ") {
      rest = rest.slice(1);
      continue;
    }
    if ("+-*/()".includes(first)) {
      tokens.push(first);
      rest = rest.slice(1);
      continue;
    }
    const match = NUMBER.exec(rest) ?? NAME.exec(rest);
    if (match === null) return undefined;
    tokens.push(match[0]);
    rest = rest.slice(match[0].length);
  }
  return tokens;
}
