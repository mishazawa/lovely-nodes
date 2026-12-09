import { describe, expect, it } from "vitest";
import { errorsOf, printed } from "./snippet.test-helpers.js";

/** What `printf(conversion, <expression>)` prints after `setup`. */
function shown(setup: string, expression: string, conversion = "%g"): string {
  return printed(`${setup} printf("${conversion}", ${expression});`)[0] ?? "";
}

const SETUP = 'dict d; d["b"] = 1; d["a"] = {1, 2, 3};';

describe("keys", () => {
  // houdini-check: keys come in ascending order.
  it("gives the keys in ascending order", () => {
    expect(shown(SETUP, "keys(d)", "%s")).toBe("{a,b}");
    expect(shown("dict d;", "len(keys(d))")).toBe("0");
  });

  it("leaves the dict unchanged", () => {
    expect(shown(`${SETUP} string k[] = keys(d);`, "len(d)")).toBe("2");
  });
});

describe("isvalidindex", () => {
  it("says whether the dict has the key", () => {
    expect(shown(SETUP, 'isvalidindex(d, "a")')).toBe("1");
    expect(shown(SETUP, 'isvalidindex(d, "z")')).toBe("0");
  });
});

describe("removeindex", () => {
  it("removes the key and says whether it was there", () => {
    expect(shown(`${SETUP} int r = removeindex(d, "a");`, "keys(d)", "%s")).toBe("{b}");
    expect(shown(`${SETUP} int r = removeindex(d, "a");`, "r")).toBe("1");
    expect(shown(`${SETUP} int r = removeindex(d, "z");`, "r")).toBe("0");
  });

  it("changes a dict element of an array in place", () => {
    expect(shown(`${SETUP} dict a[] = array(d); removeindex(a[0], "b");`, "len(a[0])")).toBe("1");
    expect(shown(`${SETUP} dict a[] = array(d); removeindex(a[0], "b");`, "len(d)")).toBe("2");
  });

  it("needs a dict place", () => {
    expect(errorsOf('dict d; removeindex(1 ? d : d, "a");')[0]).toBe(
      "removeindex() changes its argument 1: it must be a variable, attribute, element or member of type dict",
    );
  });
});
