import type { FlagName, Flags } from "./graph.js";

/** Every flag, in the key order saved files and `normalizeFlags` use. */
export const FLAG_NAMES: readonly FlagName[] = ["display", "bypass", "template", "lock"];

export function isFlagName(name: string): name is FlagName {
  return (FLAG_NAMES as readonly string[]).includes(name);
}

/** `flags` with one flag turned on or off; off flags are left out. Never mutates. */
export function withFlag(flags: Flags, flag: FlagName, on: boolean): Flags {
  const next = { ...flags, [flag]: true };
  if (!on) delete next[flag];
  return normalizeFlags(next);
}

/** Only the flags that are on, in a fixed key order (`FLAG_NAMES`). */
export function normalizeFlags(flags: Flags): Flags {
  const result: { -readonly [name in FlagName]?: true } = {};
  for (const name of FLAG_NAMES) {
    if (flags[name] === true) result[name] = true;
  }
  return result;
}
