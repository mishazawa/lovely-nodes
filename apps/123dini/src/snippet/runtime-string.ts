// Run-time helpers for the string family (functions-string.ts, SideFX
// `vex/functions` under Strings). Lengths, indexes and offsets count UTF-8 bytes
// (ADR 0002); every result that can grow is bounded by MAX_STRING_LENGTH or
// MAX_ARRAY_LENGTH (`runLimit`). Pure: none throws on a bad value.
//
// Regular expressions are JS `RegExp`s (the ECMAScript grammar, which is also
// C++ std::regex's default), with no flags. A pattern JS cannot compile
// matches nothing: `re_match` gives 0, `re_find` "" or [], `re_replace` the input
// unchanged, `re_split` the input as one piece (ADR 0005).
import { formatPrintf } from "./format.js";
import { MAX_ARRAY_LENGTH, MAX_STRING_LENGTH, runLimit } from "./runtime-limits.js";
import { strlen } from "./runtime-scalar.js";
import { isAscii } from "./runtime-utf8.js";

const WHITESPACE = " \t\n\r\v\f";

function checkLength(length: number): void {
  if (length > MAX_STRING_LENGTH) runLimit(`a string would grow past ${MAX_STRING_LENGTH} characters`);
}

function checkCount(count: number): void {
  if (count > MAX_ARRAY_LENGTH) runLimit(`an array would grow past ${MAX_ARRAY_LENGTH} elements`);
}

/** The UTF-8 byte offset of JS index `index` of `s`. */
function byteOffset(s: string, index: number): number {
  return isAscii(s) ? index : strlen(s.slice(0, index));
}

/** The JS index of byte `byte` of `s`; a byte inside a character rounds up to the next character. */
function indexOfByte(s: string, byte: number): number {
  if (isAscii(s)) return byte;
  let bytes = 0;
  let index = 0;
  for (const ch of s) {
    if (bytes >= byte) return index;
    bytes += strlen(ch);
    index += ch.length;
  }
  return s.length;
}

/** A byte range `[start, end)` of a string of `length` bytes, Python's way: negative counts from the end, then clamped. */
function byteRange(length: number, start: number | undefined, end: number | undefined): [number, number] {
  const clamp = (i: number): number => Math.min(Math.max(i < 0 ? i + length : i, 0), length);
  return [clamp(start ?? 0), clamp(end ?? length)];
}

/** `sprintf(format, …)`: printf's formatting, as a string. */
export function sprintf(format: string, args: readonly unknown[]): string {
  const text = formatPrintf(format, args);
  checkLength(text.length);
  return text;
}

/** `concat(s1, s2, …)`. */
export function concat(parts: readonly string[]): string {
  let length = 0;
  for (const part of parts) length += part.length;
  checkLength(length);
  return parts.join("");
}

/** `join(parts, spacer)`. */
export function strjoin(parts: readonly string[], spacer: string): string {
  let length = Math.max(parts.length - 1, 0) * spacer.length;
  for (const part of parts) length += part.length;
  checkLength(length);
  return parts.join(spacer);
}

/**
 * `split(s, separators, maxsplits)`: the tokens between runs of any of the
 * characters of `separators` (whitespace if empty); empty tokens are dropped.
 * After `maxsplits` splits (negative: no limit) the rest is the last token, as
 * Python's `str.split()` does.
 */
export function strsplit(s: string, separators: string, maxsplits: number): string[] {
  const set = new Set(separators === "" ? WHITESPACE : separators);
  const chars = Array.from(s);
  const tokens: string[] = [];
  let i = 0;
  const skipSeparators = (): void => {
    while (i < chars.length && set.has(chars[i] as string)) i++;
  };
  skipSeparators();
  while (i < chars.length) {
    if (maxsplits >= 0 && tokens.length === maxsplits) {
      tokens.push(chars.slice(i).join(""));
      break;
    }
    const start = i;
    while (i < chars.length && !set.has(chars[i] as string)) i++;
    tokens.push(chars.slice(start, i).join(""));
    checkCount(tokens.length);
    skipSeparators();
  }
  return tokens;
}

/** `strip`, `lstrip`, `rstrip`: drops characters of `chars` (whitespace if empty) from the start, the end or both. */
export function strstrip(s: string, chars: string, left: boolean, right: boolean): string {
  const set = new Set(chars === "" ? WHITESPACE : chars);
  const all = Array.from(s);
  let start = 0;
  let end = all.length;
  if (left) while (start < end && set.has(all[start] as string)) start++;
  if (right) while (end > start && set.has(all[end - 1] as string)) end--;
  return start === 0 && end === all.length ? s : all.slice(start, end).join("");
}

/** `toupper`: ASCII letters only, so the byte length never changes. */
export function strupper(s: string): string {
  return s.replace(/[a-z]+/g, (run) => run.toUpperCase());
}

/** `tolower`: ASCII letters only. */
export function strlower(s: string): string {
  return s.replace(/[A-Z]+/g, (run) => run.toLowerCase());
}

export function startswith(s: string, prefix: string): number {
  return s.startsWith(prefix) ? 1 : 0;
}

export function endswith(s: string, suffix: string): number {
  return s.endsWith(suffix) ? 1 : 0;
}

/** `find(s, needle, start, end)`: the byte offset of the first `needle` lying wholly in bytes `[start, end)`, or -1. */
export function strfind(s: string, needle: string, start?: number, end?: number): number {
  const [from, to] = byteRange(strlen(s), start, end);
  const index = s.indexOf(needle, indexOfByte(s, from));
  if (index < 0) return -1;
  const byte = byteOffset(s, index);
  return byte + strlen(needle) <= to ? byte : -1;
}

/** `int[] find(s, needle, start, end)`: the byte offsets of every non-overlapping `needle` in bytes `[start, end)`; none for "". */
export function strfindall(s: string, needle: string, start?: number, end?: number): number[] {
  const found: number[] = [];
  if (needle === "") return found;
  const [from, to] = byteRange(strlen(s), start, end);
  const needleBytes = strlen(needle);
  let index = s.indexOf(needle, indexOfByte(s, from));
  while (index >= 0) {
    const byte = byteOffset(s, index);
    if (byte + needleBytes > to) break;
    found.push(byte);
    checkCount(found.length);
    index = s.indexOf(needle, index + needle.length);
  }
  return found;
}

/** `replace(s, old, new, count)`: the first `count` occurrences (negative: all); an empty `old` changes nothing. */
export function strreplace(s: string, old: string, replacement: string, count: number): string {
  if (old === "" || count === 0) return s;
  let out = "";
  let from = 0;
  let done = 0;
  let index = s.indexOf(old);
  while (index >= 0 && (count < 0 || done < count)) {
    checkLength(out.length + index - from + replacement.length);
    out += s.slice(from, index) + replacement;
    from = index + old.length;
    done++;
    index = s.indexOf(old, from);
  }
  checkLength(out.length + s.length - from);
  return out + s.slice(from);
}

/** `itoa`. */
export function itoa(n: number): string {
  return String(n | 0);
}

/**
 * `atoi(s, base)` as C's strtol: leading whitespace, a sign, then digits of
 * `base` (2 … 36); base 0 reads a `0x` prefix as 16 and a leading 0 as 8, and 16
 * accepts `0x`. Another base, or no digits, gives 0.
 */
export function atoibase(s: string, base: number): number {
  let i = 0;
  while (i < s.length && WHITESPACE.includes(s.charAt(i))) i++;
  let sign = 1;
  if (s.charAt(i) === "+" || s.charAt(i) === "-") {
    if (s.charAt(i) === "-") sign = -1;
    i++;
  }
  const hexPrefix = s.charAt(i) === "0" && (s.charAt(i + 1) === "x" || s.charAt(i + 1) === "X");
  let radix = base;
  if (base === 0) radix = hexPrefix ? 16 : s.charAt(i) === "0" ? 8 : 10;
  if (radix < 2 || radix > 36) return 0;
  if (radix === 16 && hexPrefix && digitValue(s.charAt(i + 2)) < 16) i += 2;
  let value = 0;
  for (; i < s.length; i++) {
    const digit = digitValue(s.charAt(i));
    if (digit >= radix) break;
    value = value * radix + digit;
  }
  return (sign * value) | 0;
}

/** 0 … 35 for 0-9, a-z, A-Z; 99 for anything else. */
function digitValue(c: string): number {
  const code = c.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 122) return code - 87;
  if (code >= 65 && code <= 90) return code - 55;
  return 99;
}

/** 1 if `s` is not empty and every character is an ASCII digit. */
export function isdigit(s: string): number {
  return /^[0-9]+$/.test(s) ? 1 : 0;
}

/** 1 if `s` is not empty and every character is an ASCII letter. */
export function isalpha(s: string): number {
  return /^[A-Za-z]+$/.test(s) ? 1 : 0;
}

/** `chr(code)`: the character of a Unicode code point; "" for 0, a surrogate or out of range. */
export function chr(code: number): string {
  if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "";
  return String.fromCodePoint(code);
}

/** `ord(s)`: the code point of the first character; 0 for "". */
export function ord(s: string): number {
  return s.codePointAt(0) ?? 0;
}

// Regular expressions.

const MAX_CACHED_PATTERNS = 256;
const compiled = new Map<string, RegExp | null>();

/** The pattern compiled with `flags`, or null if JS cannot compile it. Compiled once per pattern (a bounded cache). */
function regex(pattern: string, flags: string): RegExp | null {
  const key = `${flags}/${pattern}`;
  const cached = compiled.get(key);
  if (cached !== undefined) return cached;
  let result: RegExp | null;
  try {
    result = new RegExp(pattern, flags);
  } catch {
    result = null;
  }
  if (compiled.size >= MAX_CACHED_PATTERNS) compiled.clear();
  compiled.set(key, result);
  return result;
}

/** `re_match(regex, input)`: 1 if the whole input matches. */
export function rematch(pattern: string, input: string): number {
  // Checked alone first: a bad pattern may compile once wrapped (`a)|(b`).
  if (regex(pattern, "") === null) return 0;
  const whole = regex(`^(?:${pattern})$`, "");
  return whole !== null && whole.test(input) ? 1 : 0;
}

/** The first match of `pattern` in bytes `[start, end)` of `input`, or null. */
function firstMatch(pattern: string, input: string, start?: number, end?: number): RegExpExecArray | null {
  const re = regex(pattern, "");
  if (re === null) return null;
  const [from, to] = byteRange(strlen(input), start, end);
  return re.exec(input.slice(indexOfByte(input, from), indexOfByte(input, to)));
}

/** `string re_find(regex, input, start, end)`: the first matching text, or "". */
export function refind(pattern: string, input: string, start?: number, end?: number): string {
  return firstMatch(pattern, input, start, end)?.[0] ?? "";
}

/** `string[] re_find(regex, input, start, end)`: the first match and its groups (an unmatched group is ""), or none. */
export function refindgroups(pattern: string, input: string, start?: number, end?: number): string[] {
  const found = firstMatch(pattern, input, start, end);
  return found === null ? [] : Array.from(found, (group) => group ?? "");
}

/**
 * `int re_find(int &start_pos[], int &end_pos[], regex, input, start, end)`: 1
 * if there is a match, else 0. The arrays (the caller's, changed in place)
 * become the byte offsets in `input` where the match and each of its groups
 * start and end, as `refindgroups` lists them; an unmatched group is -1, -1;
 * no match leaves them empty.
 * // houdini-check: the docs say "each match"; we give the match and its groups, as the string[] form.
 */
export function refindpositions(
  starts: number[],
  ends: number[],
  pattern: string,
  input: string,
  start?: number,
  end?: number,
): number {
  starts.length = 0;
  ends.length = 0;
  const re = regex(pattern, "d");
  if (re === null) return 0;
  const [from, to] = byteRange(strlen(input), start, end);
  const text = input.slice(indexOfByte(input, from), indexOfByte(input, to));
  const found = re.exec(text);
  if (found === null || found.indices === undefined) return 0;
  for (const span of found.indices) {
    if (span === undefined) {
      starts.push(-1);
      ends.push(-1);
      continue;
    }
    starts.push(from + byteOffset(text, span[0]));
    ends.push(from + byteOffset(text, span[1]));
  }
  return 1;
}

/**
 * `re_replace(regex, input, replacement, maxreplace)`: the first `maxreplace`
 * matches (0 or negative: all) replaced. In `replacement`, `$&` or `\0` is the
 * match, `$1` or `\1` a group (one digit), `$$` a dollar, `\\` a backslash.
 */
export function rereplace(pattern: string, input: string, replacement: string, maxreplace: number): string {
  const re = regex(pattern, "g");
  if (re === null) return input;
  let out = "";
  let from = 0;
  let done = 0;
  for (const found of input.matchAll(re)) {
    if (maxreplace > 0 && done >= maxreplace) break;
    const expanded = expandReplacement(replacement, found);
    checkLength(out.length + found.index - from + expanded.length);
    out += input.slice(from, found.index) + expanded;
    from = found.index + found[0].length;
    done++;
  }
  checkLength(out.length + input.length - from);
  return out + input.slice(from);
}

/** `replacement` with its group references filled in from `groups` (0: the whole match). */
function expandReplacement(replacement: string, groups: ArrayLike<string | undefined>): string {
  let out = "";
  for (let i = 0; i < replacement.length; i++) {
    const c = replacement.charAt(i);
    const next = replacement.charAt(i + 1);
    if ((c === "$" || c === "\\") && next >= "0" && next <= "9") {
      out += groups[Number(next)] ?? "";
      i++;
    } else if (c === "$" && next === "&") {
      out += groups[0] ?? "";
      i++;
    } else if ((c === "$" && next === "$") || (c === "\\" && next === "\\")) {
      out += c;
      i++;
    } else {
      out += c;
    }
  }
  return out;
}

/**
 * `re_split(regex, input, maxsplits)`: the pieces between matches, empty pieces
 * kept; after `maxsplits` splits (0 or negative: no limit) the rest is the last
 * piece. Groups are not added to the result; an empty match does not split.
 */
export function resplit(pattern: string, input: string, maxsplits: number): string[] {
  const re = regex(pattern, "g");
  if (re === null) return [input];
  const pieces: string[] = [];
  let from = 0;
  for (const found of input.matchAll(re)) {
    if (maxsplits > 0 && pieces.length === maxsplits) break;
    if (found[0] === "") continue;
    pieces.push(input.slice(from, found.index));
    checkCount(pieces.length);
    from = found.index + found[0].length;
  }
  pieces.push(input.slice(from));
  return pieces;
}
