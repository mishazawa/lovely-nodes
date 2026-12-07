// Characters and lines of snippet text, shared by the preprocessor, the lexer
// and the compiler's position mapping.

/** Space inside a line: blank, tab, form feed, vertical tab, and a carriage return. */
export function isLineSpace(c: string): boolean {
  return c === " " || c === "\t" || c === "\f" || c === "\v" || c === "\r";
}

export function isDigit(c: string): boolean {
  return c >= "0" && c <= "9";
}

export function isHexDigit(c: string): boolean {
  return isDigit(c) || (c >= "a" && c <= "f") || (c >= "A" && c <= "F");
}

/** ASCII letters and `_`: snippet names never contain `$` or other characters. */
export function isIdentifierStart(c: string): boolean {
  return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_";
}

export function isIdentifierPart(c: string): boolean {
  return isIdentifierStart(c) || isDigit(c);
}

/** Offsets where each line starts: `\n`, `\r\n` and `\r` all end a line, as the preprocessor reads them. */
export function lineStartsOf(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i++) {
    const c = source.charAt(i);
    if (c === "\r" && source.charAt(i + 1) === "\n") continue;
    if (c === "\n" || c === "\r") starts.push(i + 1);
  }
  return starts;
}
