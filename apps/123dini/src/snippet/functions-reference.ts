// The reference page of the function library, `docs/snippet/functions.md`,
// written from the function tables (functions-library.ts): one section per
// family, one row per function with every overload. Kept current by a
// file-snapshot test (functions-reference.test.ts), as docs/nodes/sop.md is.
import type { FunctionFamily } from "./functions-library.js";
import { functionTable, signatureText, type FunctionEntry } from "./functions.js";

const INTRO = [
  "Every function a snippet can call, by family. Generated from the function tables (`src/snippet/functions-library.ts`) by `src/snippet/functions-reference.test.ts`; do not edit by hand.",
  "",
  "*Expressions* says whether a function can also be called in a parm expression (no geometry to read or change, no argument changed in place). An argument marked `&` must be a writable place (ADR 0005). The `ch` family (`ch`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs`) is not in the tables: the checker handles it, since its argument must be a constant parm name.",
];

/** The Markdown page listing every family's functions and their overloads. */
export function functionReferenceMarkdown(families: readonly FunctionFamily[]): string {
  const lines = ["# Snippet functions", "", ...INTRO];
  for (const family of families) lines.push("", ...familySection(family));
  return `${lines.join("\n")}\n`;
}

function familySection(family: FunctionFamily): string[] {
  const pure = functionTable(family.pure);
  const snippetOnly = functionTable(family.snippetOnly);
  const names = [...new Set([...pure.keys(), ...snippetOnly.keys()])].sort();
  const lines = [`## ${family.name}`, "", `\`src/snippet/${family.file}\``, "", "| Function | Overloads | Expressions |", "| --- | --- | --- |"];
  for (const name of names) {
    lines.push(functionRow(name, pure.get(name), snippetOnly.get(name)));
  }
  return lines;
}

function functionRow(name: string, pure: FunctionEntry | undefined, snippetOnly: FunctionEntry | undefined): string {
  const overloads = [...(pure?.overloads ?? []), ...(snippetOnly?.overloads ?? [])];
  const signatures = [...new Set(overloads.map((overload) => `\`${signatureText(name, overload)}\``))];
  const expressions = snippetOnly === undefined ? "yes" : pure === undefined ? "no" : "some";
  return `| \`${name}\` | ${signatures.join("<br>")} | ${expressions} |`;
}
