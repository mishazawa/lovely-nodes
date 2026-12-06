// ffmpeg reads a filter option value through two levels of escaping (see "Notes on
// filtergraph escaping" in the ffmpeg-filters docs): the filter's `k=v:k=v` option list,
// then the filtergraph description around it. Each level treats a backslash as "take the
// next character literally" and trims unescaped whitespace at the ends of a token.

const WHITESPACE = /\s/;

/** Backslash-escapes every character in `specials`, and whitespace at either end. */
function backslashEscape(value: string, specials: string): string {
  const chars = Array.from(value);
  let first = 0;
  while (first < chars.length && WHITESPACE.test(chars[first] ?? "")) first++;
  let last = chars.length - 1;
  while (last >= first && WHITESPACE.test(chars[last] ?? "")) last--;

  let escaped = "";
  for (let index = 0; index < chars.length; index++) {
    const char = chars[index] ?? "";
    const atEnd = index < first || index > last;
    escaped += specials.includes(char) || atEnd ? `\\${char}` : char;
  }
  return escaped;
}

/** Escapes a value inside a filter's `k=v:k=v` option list. */
export function escapeOptionLevel(value: string): string {
  return backslashEscape(value, "\\':");
}

/** Escapes a filter's argument text inside a filtergraph description. */
export function escapeGraphLevel(value: string): string {
  return backslashEscape(value, "\\'[],;");
}

/** A parm value ready to stand as an option value in `-filter_complex`. */
export function escapeOptionValue(value: string): string {
  return escapeGraphLevel(escapeOptionLevel(value));
}

/**
 * Escapes drawtext's own text expansion, so `%{...}` and backslashes are drawn as
 * written. Applied before `escapeOptionValue`.
 */
export function escapeDrawtextText(text: string): string {
  let escaped = "";
  for (const char of text) escaped += char === "\\" || char === "%" ? `\\${char}` : char;
  return escaped;
}
