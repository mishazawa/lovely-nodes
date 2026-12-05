import type { FlagName, Flags } from "./graph.js";

/** `flags` with one flag turned on or off; off flags are left out. Never mutates. */
export function withFlag(flags: Flags, flag: FlagName, on: boolean): Flags {
  const next = { ...flags, [flag]: true };
  if (!on) delete next[flag];
  return normalizeFlags(next);
}

/** Only the flags that are on, in a fixed key order. */
export function normalizeFlags(flags: Flags): Flags {
  const result: { display?: true; bypass?: true } = {};
  if (flags.display === true) result.display = true;
  if (flags.bypass === true) result.bypass = true;
  return result;
}
