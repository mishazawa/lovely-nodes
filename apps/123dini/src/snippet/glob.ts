// Glob matching for the `~=` operator (VEX `match()` patterns): `*` matches any
// run of characters, `?` one character, `[abc]` / `[a-z]` / `[!abc]` one of a set;
// everything else matches itself. Case-sensitive, whole string.

export function globMatch(pattern: string, text: string): boolean {
  return matchFrom(pattern, 0, text, 0);
}

function matchFrom(pattern: string, p: number, text: string, t: number): boolean {
  while (p < pattern.length) {
    const c = pattern.charAt(p);
    if (c === "*") {
      while (pattern.charAt(p) === "*") p++;
      if (p === pattern.length) return true;
      for (let start = t; start <= text.length; start++) {
        if (matchFrom(pattern, p, text, start)) return true;
      }
      return false;
    }
    if (t >= text.length) return false;
    if (c === "?") {
      p++;
      t++;
      continue;
    }
    if (c === "[") {
      const set = readSet(pattern, p);
      if (set !== undefined) {
        if (!set.matches(text.charAt(t))) return false;
        p = set.end;
        t++;
        continue;
      }
    }
    if (c !== text.charAt(t)) return false;
    p++;
    t++;
  }
  return t === text.length;
}

/** The set starting at `[` at `start`, or undefined if it is not closed (then `[` is literal). */
function readSet(pattern: string, start: number): { matches: (c: string) => boolean; end: number } | undefined {
  let i = start + 1;
  const negate = pattern.charAt(i) === "!" || pattern.charAt(i) === "^";
  if (negate) i++;
  const ranges: [string, string][] = [];
  let first = true;
  while (i < pattern.length && (first || pattern.charAt(i) !== "]")) {
    first = false;
    const low = pattern.charAt(i);
    if (pattern.charAt(i + 1) === "-" && i + 2 < pattern.length && pattern.charAt(i + 2) !== "]") {
      ranges.push([low, pattern.charAt(i + 2)]);
      i += 3;
    } else {
      ranges.push([low, low]);
      i++;
    }
  }
  if (i >= pattern.length) return undefined;
  const inSet = (c: string): boolean => ranges.some(([low, high]) => c >= low && c <= high);
  return { matches: (c) => inSet(c) !== negate, end: i + 1 };
}
