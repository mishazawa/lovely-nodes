import { describe, expect, it } from "vitest";
import type { SnippetProblem } from "./problems.js";
import { errorsOf, pointValue, printed, problemsOf, typeOfLast } from "./snippet-test-helpers.js";

function shown(source: string): string {
  return printed(source).join("|");
}

function onlyError(source: string): { message: string; text: string } {
  const errors = problemsOf(source).filter((p) => p.severity === "error");
  expect(errors.map((e) => e.message)).toHaveLength(1);
  const error = errors[0] as SnippetProblem;
  return { message: error.message, text: source.slice(error.range.start.offset, error.range.end.offset) };
}

const PT = "struct pt { vector p = {1, 2, 3}; float w; int ids[] = {7}; string name = 'a'; }";

describe("struct values", () => {
  it("a declaration without a value has the defaults (or zeros)", () => {
    expect(shown(`${PT} pt s; printf('%g %g %d %s', s.p, s.w, s.ids, s.name);`)).toBe("{1,2,3} 0 {7} a");
  });

  it("constructors: no arguments for the defaults, every member in order", () => {
    expect(shown(`${PT} pt s = pt(); printf('%g', s.w);`)).toBe("0");
    expect(shown(`${PT} pt s = pt(0, 5, array(1, 2), 'b'); printf('%g %g %d %s', s.p, s.w, s.ids, s.name);`)).toBe("{0,0,0} 5 {1,2} b");
    expect(onlyError(`${PT} pt(1, 2);`).message).toBe("pt() takes no arguments or all 4 members in order (p, w, ids, name)");
  });

  // houdini-check: a brace list sets the first members; the rest keep their defaults.
  it("brace initialization", () => {
    expect(shown(`${PT} pt s = {{0, 1, 0}, 2}; printf('%g %g %d', s.p, s.w, s.ids);`)).toBe("{0,1,0} 2 {7}");
    expect(onlyError(`${PT} pt s = {1, 2, 3, 4, 5};`).message).toBe("struct 'pt' has 4 members, not 5");
  });

  it("member reads and writes, through vectors and arrays", () => {
    const source = `${PT} pt s; s.w = 2; s.p.y = 9; s.ids[2] = 4; s.ids[0] += 1; printf('%g %g %d %g', s.w, s.p, s.ids, s.p.y);`;
    expect(shown(source)).toBe("2 {1,9,3} {8,0,4} 9");
    expect(typeOfLast(`${PT} pt s; s.ids;`)).toBe("int[]");
  });

  it("nested structs and arrays of structs", () => {
    const source = [
      "struct inner { float v = 1; }",
      "struct outer { inner a; inner list[]; }",
      "outer o; o.a.v = 5; o.list[1].v = 3; outer arr[]; arr[2].a.v = 4;",
      "printf('%g %d %g %g %d %g', o.a.v, len(o.list), o.list[0].v, o.list[1].v, len(arr), arr[2].a.v);",
    ].join("\n");
    expect(shown(source)).toBe("5 2 1 3 3 4");
  });

  it("out-of-range reads of a struct array give the defaults", () => {
    expect(shown(`${PT} pt arr[]; printf('%g', arr[3].p);`)).toBe("{1,2,3}");
  });

  it("value semantics: copies on assignment, into arrays, out of arrays", () => {
    expect(shown(`${PT} pt a; pt b = a; b.w = 1; b.ids[0] = 0; printf('%g %d', a.w, a.ids);`)).toBe("0 {7}");
    expect(shown(`${PT} pt a; pt list[] = array(a); list[0].w = 3; printf('%g', a.w);`)).toBe("0");
    expect(shown(`${PT} pt list[]; list[0].w = 3; pt c = list[0]; c.w = 4; printf('%g', list[0].w);`)).toBe("3");
    expect(shown(`${PT} pt list[]; list[0].w = 3; pt copy[] = list; copy[0].w = 5; printf('%g', list[0].w);`)).toBe("3");
  });

  it("struct parameters and returns", () => {
    const source = `${PT} pt moved(pt s; float d) { s.p.x += d; return s; } void bump(pt s) { s.w += 1; }`
      + " pt a; pt b = moved(a, 10); bump(a); bump(a); printf('%g %g %g', a.p.x, b.p.x, a.w);";
    expect(shown(source)).toBe("11 11 2");
  });

  it("an attribute from a member", () => {
    expect(pointValue(`${PT} pt s; s.p.z = 0; @P = s.p;`, "P")).toEqual([1, 2, 0]);
  });

  it("printf shows a struct's members", () => {
    expect(shown("struct two { int a = 1; vector b; } two t; printf('%g', t);")).toBe("{1,{0,0,0}}");
  });
});

describe("methods", () => {
  const COUNTER = [
    "struct counter {",
    "  int n;",
    "  void add(int k) { n += k; }",
    "  void twice() { this->add(n); }",
    "  int get() { return this.n; }",
    "  int peek(int n) { return n; }",
    "}",
  ].join("\n");

  it("change this; the change reaches the object", () => {
    expect(shown(`${COUNTER} counter c; c->add(2); c->add(3); printf('%d %d', c.n, c->get());`)).toBe("5 5");
  });

  it("call each other through this", () => {
    expect(shown(`${COUNTER} counter c; c->add(3); c->twice(); printf('%d', c.n);`)).toBe("6");
  });

  it("on array elements and members", () => {
    expect(shown(`${COUNTER} counter list[]; list[1]->add(4); printf('%d %d', len(list), list[1].n);`)).toBe("2 4");
    expect(shown(`${COUNTER} struct holder { counter c; } holder h; h.c->add(7); printf('%d', h.c.n);`)).toBe("7");
  });

  it("a parameter or local hides a member of the same name", () => {
    expect(shown(`${COUNTER} counter c; c->add(1); printf('%d', c->peek(9));`)).toBe("9");
  });

  it("on a temporary: the result is used, nothing is written back", () => {
    expect(shown(`${COUNTER} printf('%d', counter(4)->get());`)).toBe("4");
  });

  it("unknown methods and wrong objects", () => {
    expect(onlyError(`${COUNTER} counter c; c->nope();`)).toEqual({ message: "struct 'counter' has no method 'nope'", text: "nope" });
    expect(onlyError("int x; x->f();").message).toBe("'->' calls a method of a struct, not of int");
    expect(onlyError(`${COUNTER} counter c; c->add('a');`).message).toBe(
      "no version of add() takes (string); candidates: void add(int)",
    );
  });

  it("recursion through a method is an error", () => {
    expect(onlyError("struct r { int n; int down() { return this->down(); } }").message).toBe(
      "recursion is not supported ('down' calls itself)",
    );
  });
});

describe("struct definition errors", () => {
  it("used before its definition", () => {
    expect(onlyError("pt s; struct pt { float a; }")).toEqual({ message: "unknown type 'pt'", text: "pt" });
  });

  it("defined twice", () => {
    expect(onlyError("struct pt { float a; } struct pt { int b; }")).toEqual({ message: "struct 'pt' is already defined", text: "pt" });
  });

  it("only at the top level", () => {
    expect(onlyError("{ struct pt { float a; } }").message).toBe("structs can only be defined at the top level of a snippet");
  });

  it("member defaults are constants", () => {
    expect(onlyError("float x = 1; struct pt { float a = x; }")).toEqual({
      message: "a struct member's default must be a constant",
      text: "x",
    });
    expect(onlyError("struct pt { float a = 1 + 2; }").message).toBe("a struct member's default must be a constant");
  });

  it("duplicate members and unknown members", () => {
    expect(onlyError("struct pt { float a; int a; }").message).toBe("struct 'pt' already has a member 'a'");
    expect(onlyError("struct pt { float a; } pt s; s.b;")).toEqual({ message: "'b' is not a member of struct pt", text: "b" });
    expect(onlyError("struct pt { float a; } pt s; s.b = 1;").message).toBe("'b' is not a member of struct pt");
  });

  it("structs are not compared and do not go into dicts", () => {
    expect(onlyError("struct pt { float a; } pt s, t; s == t;").message).toBe("cannot apply '==' to struct pt and struct pt");
    expect(onlyError("struct pt { float a; } pt s; dict d; d['k'] = s;").message).toBe("a dict cannot hold struct pt");
  });

  it("no errors for a well-formed struct", () => {
    expect(errorsOf(`${PT} pt s;`)).toEqual([]);
  });
});
