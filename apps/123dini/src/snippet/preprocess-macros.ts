// Macro definitions and the macros every snippet starts with.
import { CODE, tokenizeLine, type PpToken } from "./preprocess-tokens.js";

export type Macro =
  | { type: "object"; name: string; body: readonly PpToken[] }
  | { type: "function"; name: string; params: readonly string[]; body: readonly PpToken[] }
  | { type: "line"; name: string } // __LINE__: the line of its use
  | { type: "file"; name: string }; // __FILE__

/** What `__FILE__` expands to (as a string literal). */
export const SNIPPET_FILE_NAME = "snippet";

/**
 * The version the snippet language reports itself as: Houdini 20.5. Picked, not
 * measured; `__vex_major`/`__vex_minor` only let snippets test for features.
 */
export const VEX_MAJOR = 20;
export const VEX_MINOR = 5;

/**
 * `math.h` constants, always defined as in Houdini's snippets (`#include <math.h>`
 * is accepted and does nothing). Values written with full double precision.
 */
export const MATH_MACROS: Readonly<Record<string, string>> = {
  M_PI: "3.14159265358979323846",
  M_TWO_PI: "6.28318530717958647692",
  M_PI_2: "1.57079632679489661923",
  M_PI_4: "0.78539816339744830962",
  M_1_PI: "0.31830988618379067154",
  M_2_PI: "0.63661977236758134308",
  M_E: "2.71828182845904523536",
  M_LN2: "0.69314718055994530942",
  M_LN10: "2.30258509299404568402",
  M_LOG2E: "1.44269504088896340736",
  M_LOG10E: "0.43429448190325182765",
  M_SQRT2: "1.41421356237309504880",
  M_SQRT1_2: "0.70710678118654752440",
  M_TOLERANCE: "0.0001",
  // Transform orders (maketransform, cracktransform) and rotation orders.
  XFORM_SRT: "0",
  XFORM_STR: "1",
  XFORM_RST: "2",
  XFORM_RTS: "3",
  XFORM_TSR: "4",
  XFORM_TRS: "5",
  XFORM_XYZ: "0",
  XFORM_XZY: "1",
  XFORM_YXZ: "2",
  XFORM_YZX: "3",
  XFORM_ZXY: "4",
  XFORM_ZYX: "5",
  // Axes of rotate/prerotate with an int axis.
  XAXIS: "1",
  YAXIS: "2",
  ZAXIS: "4",
};

/** An object-like macro whose body is `bodyText`. */
export function objectMacro(name: string, bodyText: string): Macro {
  return { type: "object", name, body: tokenizeLine(bodyText.trim(), 0, CODE).tokens };
}

/** The macros defined before the first line of every snippet. */
export function predefinedMacros(): Map<string, Macro> {
  const macros = new Map<string, Macro>();
  macros.set("__vex", objectMacro("__vex", "1"));
  macros.set("__vex_major", objectMacro("__vex_major", String(VEX_MAJOR)));
  macros.set("__vex_minor", objectMacro("__vex_minor", String(VEX_MINOR)));
  macros.set("__LINE__", { type: "line", name: "__LINE__" });
  macros.set("__FILE__", { type: "file", name: "__FILE__" });
  for (const [name, value] of Object.entries(MATH_MACROS)) {
    macros.set(name, objectMacro(name, value));
  }
  return macros;
}

/** Whether two definitions of a name are the same (C: redefinition allowed then). */
export function sameDefinition(a: Macro, b: Macro): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "function" && b.type === "function") {
    if (a.params.join(",") !== b.params.join(",")) return false;
  }
  const body = (macro: Macro): string =>
    macro.type === "object" || macro.type === "function"
      ? macro.body
          .map((token) => (token.type === "space" || token.type === "comment" ? " " : token.text))
          .join("")
          .replace(/ +/g, " ")
          .trim()
      : "";
  return body(a) === body(b);
}
