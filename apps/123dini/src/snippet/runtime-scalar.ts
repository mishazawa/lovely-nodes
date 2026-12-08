// Run-time helpers for scalars and strings: integer arithmetic with VEX's rules,
// conversions between numbers and strings, string concatenation, `~=` and
// `printf`. Pure functions except `printf`, which appends to the run's log;
// strings and the log are bounded (runtime-limits.ts).
import { globMatch } from "../geometry/index.js";
import { formatG, formatPrintf } from "./format.js";
import { MAX_LOG_LINES, MAX_STRING_LENGTH, LOG_TRUNCATED, runLimit } from "./runtime-limits.js";
import { isAscii } from "./runtime-utf8.js";

/** int division: truncates toward zero; division by zero gives 0. */
export function idiv(a: number, b: number): number {
  return b === 0 ? 0 : (a / b) | 0;
}

/** int remainder: sign of the right operand, as `vex/lang` documents for `%`; by zero gives 0. */
export function imod(a: number, b: number): number {
  if (b === 0) return 0;
  const r = (a % b) | 0;
  return r !== 0 && r < 0 !== b < 0 ? (r + b) | 0 : r;
}

/** float remainder: sign of the right operand (`a - b * floor(a / b)`); by zero gives 0. */
export function fmod(a: number, b: number): number {
  return b === 0 ? 0 : a - b * Math.floor(a / b);
}

/** float → int: truncates toward zero; NaN and infinities give 0. */
export function ftoi(x: number): number {
  return Math.trunc(x) | 0;
}

/** The leading integer of a string, as C's atoi; 0 if none. */
export function atoi(s: string): number {
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? 0 : n | 0;
}

/** The leading float of a string, as C's atof; 0 if none. */
export function atof(s: string): number {
  const n = parseFloat(s);
  return Number.isNaN(n) ? 0 : n;
}

/** A float as text, as `%g` prints it. */
export function ftoa(x: number): string {
  return formatG(x);
}

/** Bytes of a string in UTF-8. */
export function strlen(s: string): number {
  let bytes = 0;
  if (isAscii(s)) return s.length;
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** `text ~= pattern`. */
export function match(text: string, pattern: string): number {
  return globMatch(pattern, text) ? 1 : 0;
}

/** Appends one printf's text to `log`; past MAX_LOG_LINES calls the log ends with LOG_TRUNCATED and grows no more. */
export function printf(log: string[], format: string, args: readonly unknown[]): void {
  if (log.length > MAX_LOG_LINES) return;
  log.push(log.length === MAX_LOG_LINES ? LOG_TRUNCATED : formatPrintf(format, args));
}

/** `a + b` of strings, refused past MAX_STRING_LENGTH. */
export function cat(a: string, b: string): string {
  if (a.length + b.length > MAX_STRING_LENGTH) runLimit(`a string would grow past ${MAX_STRING_LENGTH} characters`);
  return a + b;
}
