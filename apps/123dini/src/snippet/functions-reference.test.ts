import { describe, expect, it } from "vitest";
import { FUNCTION_FAMILIES, SNIPPET_FUNCTIONS } from "./functions-library.js";
import { functionReferenceMarkdown } from "./functions-reference.js";
import { FLOAT, INT, VECTOR } from "./types.js";
import type { FunctionFamily } from "./functions-library.js";

const emit = (): string => "0";

describe("functionReferenceMarkdown", () => {
  it("lists a family's functions by name, every overload, and where they can be called", () => {
    const family: FunctionFamily = {
      name: "demo",
      file: "functions-demo.ts",
      pure: [
        { name: "zeta", overloads: [{ params: [FLOAT], returns: FLOAT, emit }] },
        { name: "alpha", overloads: [{ params: [INT], returns: INT, emit }, { params: [VECTOR], returns: VECTOR, emit }] },
        { name: "mixed", overloads: [{ params: [FLOAT], returns: FLOAT, emit }] },
      ],
      snippetOnly: [
        { name: "bump", overloads: [{ params: [FLOAT, FLOAT], refs: [true, false], returns: INT, emit }] },
        { name: "mixed", overloads: [{ params: [VECTOR], refs: [true], returns: INT, emit }] },
      ],
    };
    const page = functionReferenceMarkdown([family]);
    const rows = page.split("\n").filter((line) => line.startsWith("| `"));
    expect(rows).toEqual([
      "| `alpha` | `int alpha(int)`<br>`vector alpha(vector)` | yes |",
      "| `bump` | `int bump(float &, float)` | no |",
      "| `mixed` | `float mixed(float)`<br>`int mixed(vector &)` | some |",
      "| `zeta` | `float zeta(float)` | yes |",
    ]);
    expect(page).toContain("## demo");
    expect(page).toContain("`src/snippet/functions-demo.ts`");
  });

  it("covers every function of the snippet table", () => {
    const page = functionReferenceMarkdown(FUNCTION_FAMILIES);
    for (const name of SNIPPET_FUNCTIONS.keys()) expect(page).toContain(`| \`${name}\` |`);
  });

  it("keeps docs/snippet/functions.md equal to the generated reference", async () => {
    await expect(functionReferenceMarkdown(FUNCTION_FAMILIES)).toMatchFileSnapshot("../../docs/snippet/functions.md");
  });
});
