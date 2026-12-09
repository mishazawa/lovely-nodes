// Strings by UTF-8 byte (SideFX `vex/strings`, ADR 0002). Snippet strings are JS
// strings, but their length, indexes and slices count bytes of UTF-8, as in VEX:
// - `s[i]` at the first byte of a character gives the whole character; inside a
//   character, or out of range, "". Negative counts from the end.
// - `s[a:b:step]` takes raw bytes; bytes that do not form a whole character (a
//   slice through the middle of one) become U+FFFD each, since a JS string cannot
//   hold invalid UTF-8 (VEX keeps the raw bytes: `// houdini-check`).
// ASCII strings (every byte a character) take a fast path with no encoding.
import { sliceIndexes } from "./runtime-arrays.js";

const REPLACEMENT = "�";

/** Every UTF-16 unit below 0x80: bytes and characters coincide. */
export function isAscii(s: string): boolean {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) >= 0x80) return false;
  return true;
}

/** The UTF-8 bytes of `s`; a lone surrogate encodes as U+FFFD. */
export function utf8(s: string): number[] {
  const bytes: number[] = [];
  for (const ch of s) {
    let code = ch.codePointAt(0) ?? 0;
    if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

/** Bytes a character starting with `lead` takes, or 0 if `lead` cannot start one. */
function sequenceLength(lead: number): number {
  if (lead < 0x80) return 1;
  if (lead >= 0xc2 && lead <= 0xdf) return 2;
  if (lead >= 0xe0 && lead <= 0xef) return 3;
  if (lead >= 0xf0 && lead <= 0xf4) return 4;
  return 0;
}

/** The code point of the valid character at `bytes[k]`, or -1. */
function codePointAt(bytes: readonly number[], k: number): number {
  const lead = bytes[k];
  if (lead === undefined) return -1;
  const n = sequenceLength(lead);
  if (n === 0 || k + n > bytes.length) return -1;
  if (n === 1) return lead;
  let code = lead & (0xff >> (n + 1));
  for (let j = 1; j < n; j++) {
    const b = bytes[k + j] as number;
    if ((b & 0xc0) !== 0x80) return -1;
    code = (code << 6) | (b & 0x3f);
  }
  const minimum = n === 2 ? 0x80 : n === 3 ? 0x800 : 0x10000;
  if (code < minimum || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return -1;
  return code;
}

/** The character starting at byte `k` of `bytes`, or "" if none starts there. */
export function charAtByte(bytes: readonly number[], k: number): string {
  const code = codePointAt(bytes, k);
  return code < 0 ? "" : String.fromCodePoint(code);
}

/** `bytes` as a string; each byte not part of a valid character becomes U+FFFD. */
export function decodeUtf8(bytes: readonly number[]): string {
  let out = "";
  let k = 0;
  while (k < bytes.length) {
    const code = codePointAt(bytes, k);
    if (code < 0) {
      out += REPLACEMENT;
      k++;
    } else {
      out += String.fromCodePoint(code);
      k += sequenceLength(bytes[k] as number);
    }
  }
  return out;
}

/** `s[i]`: the character at byte offset i (negative from the end), or "". */
export function sindex(s: string, i: number): string {
  if (isAscii(s)) {
    const k = i < 0 ? i + s.length : i;
    return k >= 0 && k < s.length ? s.charAt(k) : "";
  }
  const bytes = utf8(s);
  const k = i < 0 ? i + bytes.length : i;
  return k >= 0 && k < bytes.length ? charAtByte(bytes, k) : "";
}

/** `s[start:end:step]` over bytes. */
export function sslice(s: string, start: number | null, end: number | null, step: number | null): string {
  if (isAscii(s)) {
    if (step === null || step === 1) return s.slice(start ?? 0, end ?? s.length);
    let out = "";
    for (const k of sliceIndexes(s.length, start, end, step)) out += s.charAt(k);
    return out;
  }
  const bytes = utf8(s);
  return decodeUtf8(sliceIndexes(bytes.length, start, end, step).map((k) => bytes[k] as number));
}
