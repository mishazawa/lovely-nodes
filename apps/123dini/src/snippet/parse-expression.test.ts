import { describe, expect, it } from "vitest";
import { parse } from "./parse.js";
import { expr } from "./parse-test-helpers.js";

describe("parse: literals and primaries", () => {
  it("reads literals, identifiers and bindings", () => {
    expect(expr("42")).toBe("42");
    expect(expr("0x1F")).toBe("0x1F");
    expect(expr("1.5e3")).toBe("1.5e3");
    expect(expr(`"a" "b"`)).toBe(`"ab"`);
    expect(expr("foo")).toBe("foo");
    expect(expr("v@Cd")).toBe("v@Cd");
    expect(expr("i[]@pts")).toBe("i[]@pts");
  });

  it("makes true and false int literals", () => {
    const { program } = parse("x = true; y = false;");
    expect(program.body[0]).toMatchObject({
      expression: { value: { type: "IntLiteral", value: 1, text: "true" } },
    });
    expect(program.body[1]).toMatchObject({
      expression: { value: { type: "IntLiteral", value: 0, text: "false" } },
    });
  });

  it("reads nested brace lists, with a trailing comma", () => {
    // A statement starting with '{' is a block, so the lists sit on the right of '='.
    expect(expr("x = {1, 2, 3}")).toBe("(= x {1 2 3})");
    expect(expr("x = {{1,2},{3,4},}")).toBe("(= x {{1 2} {3 4}})");
    expect(expr("x = {}")).toBe("(= x {})");
  });
});

describe("parse: precedence", () => {
  it.each([
    ["a + b * c", "(+ a (* b c))"],
    ["a * b + c", "(+ (* a b) c)"],
    ["a - b - c", "(- (- a b) c)"],
    ["a / b % c", "(% (/ a b) c)"],
    ["a < b == c > d", "(== (< a b) (> c d))"],
    ["a == b ~= c", "(~= (== a b) c)"],
    ["a & b ^ c | d", "(| (^ (& a b) c) d)"],
    ["a | b && c", "(&& (| a b) c)"],
    ["a || b && c", "(|| a (&& b c))"],
    ["a && b || c && d", "(|| (&& a b) (&& c d))"],
    ["a + b < c", "(< (+ a b) c)"],
    ["-a * b", "(* (- a) b)"],
    ["!a && ~b", "(&& (! a) (~ b))"],
    ["- -a", "(- (- a))"],
    ["+a", "(+ a)"],
    ["(a + b) * c", "(* (+ a b) c)"],
    ["a ? b : c ? d : e", "(? a b (? c d e))"],
    ["a || b ? c : d", "(? (|| a b) c d)"],
    ["a = b = c", "(= a (= b c))"],
    ["a += b ? c : d", "(+= a (? b c d))"],
    ["x = a || b", "(= x (|| a b))"],
    ["a ? b = 1 : c", "(? a (= b 1) c)"],
  ])("%s", (source, tree) => {
    expect(expr(source)).toBe(tree);
  });

  it("parses every assignment operator, right-associative", () => {
    for (const op of ["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="]) {
      expect(expr(`a ${op} b ${op} c`)).toBe(`(${op} a (${op} b c))`);
    }
  });

  it("parses prefix and postfix increments", () => {
    expect(expr("++i")).toBe("(pre++ i)");
    expect(expr("i--")).toBe("(post-- i)");
    expect(expr("-i++")).toBe("(- (post++ i))");
    expect(expr("a[i]++")).toBe("(post++ (index a i))");
    expect(expr("--@P.y")).toBe("(pre-- (. @P y))");
  });
});

describe("parse: casts and calls", () => {
  it("parses C-style casts tighter than binary operators", () => {
    expect(expr("(float)a / b")).toBe("(/ (cast float a) b)");
    expect(expr("(int)-x")).toBe("(cast int (- x))");
    expect(expr("(vector)(1)")).toBe("(cast vector 1)");
    expect(expr("(int[])a")).toBe("(cast int[] a)");
    expect(expr("(float)a.x")).toBe("(cast float (. a x))");
  });

  it("keeps a parenthesized expression that is not a cast", () => {
    expect(expr("(a)")).toBe("a");
    expect(expr("(float(a))")).toBe("(call float a)");
  });

  it("parses calls, including type-named constructors", () => {
    expect(expr("f()")).toBe("(call f)");
    expect(expr("fit(x, 0, 1, a + b, 2)")).toBe("(call fit x 0 1 (+ a b) 2)");
    expect(expr("vector(x)")).toBe("(call vector x)");
    expect(expr("set(1, 2, 3)")).toBe("(call set 1 2 3)");
    expect(expr("matrix3()")).toBe("(call matrix3)");
    expect(expr("point(0, \"P\", 1)")).toBe(`(call point 0 "P" 1)`);
    expect(expr("f(g(x))[0].x")).toBe("(. (index (call f (call g x)) 0) x)");
  });
});

describe("parse: postfix", () => {
  it("parses indices, swizzles and fields", () => {
    expect(expr("a[0]")).toBe("(index a 0)");
    expect(expr("a[i][j]")).toBe("(index (index a i) j)");
    expect(expr("@P.x")).toBe("(. @P x)");
    expect(expr("v.xyz")).toBe("(. v xyz)");
    expect(expr("s.items[2].pos")).toBe("(. (index (. s items) 2) pos)");
    expect(expr("x = {1,2,3}.y")).toBe("(= x (. {1 2 3} y))");
  });

  it("parses slices with any part omitted", () => {
    expect(expr("a[0:2]")).toBe("(slice a 0 2 _)");
    expect(expr("a[-2:]")).toBe("(slice a (- 2) _ _)");
    expect(expr("a[::-1]")).toBe("(slice a _ _ (- 1))");
    expect(expr("a[1::2]")).toBe("(slice a 1 _ 2)");
    expect(expr("a[:]")).toBe("(slice a _ _ _)");
    expect(expr("a[:3]")).toBe("(slice a _ 3 _)");
    expect(expr("a[1:n-1:2]")).toBe("(slice a 1 (- n 1) 2)");
    expect(expr("a[i:]")).toBe("(slice a i _ _)");
  });

  it("parses method calls", () => {
    expect(expr("s->sample()")).toBe("(-> s sample)");
    expect(expr("s->move(1, v)")).toBe("(-> s move 1 v)");
    expect(expr("this->next().value")).toBe("(. (-> this next) value)");
    expect(expr("a->b()->c(1)")).toBe("(-> (-> a b) c 1)");
    expect(expr("a[0]->f(x).x")).toBe("(. (-> (index a 0) f x) x)");
  });
});

describe("parse: expression ranges", () => {
  it("spans operands, parentheses and calls", () => {
    const { program } = parse("x = (a + b) * f(c);");
    const statement = program.body[0];
    if (statement?.type !== "ExpressionStatement" || statement.expression.type !== "Assignment") throw new Error();
    const product = statement.expression.value;
    expect(product.range.start.offset).toBe(4);
    expect(product.range.end.offset).toBe(18);
    if (product.type !== "Binary") throw new Error();
    expect(product.left.range.start.offset).toBe(4);
    expect(product.left.range.end.offset).toBe(11);
    expect(product.right).toMatchObject({ type: "Call", calleeRange: { start: { offset: 14 }, end: { offset: 15 } } });
    expect(statement.range.end.offset).toBe(19);
  });

  it("gives member names their own range", () => {
    const { program } = parse("@P.y;");
    expect(program.body[0]).toMatchObject({
      expression: { type: "Member", name: "y", nameRange: { start: { offset: 3 }, end: { offset: 4 } } },
    });
  });
});
