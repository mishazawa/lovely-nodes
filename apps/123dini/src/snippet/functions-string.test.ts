import { describe, expect, it } from "vitest";
import { geometryFromArrays } from "../geometry/index.js";
import { evaluateExpression } from "./expression.js";
import { compileOk, errorsOf, pointValue, printed } from "./snippet.test-helpers.js";
import { runSnippet } from "./run.js";
import { MAX_STRING_LENGTH } from "./runtime-limits.js";

/** What `printf("%s", expression)` prints, after `setup`; arrays print as `{a,b}`. */
function shown(expression: string, setup = ""): string {
  return printed(`${setup} printf("%s", ${expression});`)[0] ?? "";
}

/** What `printf("%d", expression)` prints. */
function shownInt(expression: string, setup = ""): string {
  return printed(`${setup} printf("%d", ${expression});`)[0] ?? "";
}

/** The problems of running `source` once, and whether the input came back unchanged. */
function runProblems(source: string): { messages: string[]; inputBack: boolean } {
  const input = geometryFromArrays({ points: [[0, 0, 0]] });
  const result = runSnippet(compileOk(source), { inputs: [input], runOver: "point" });
  return { messages: result.problems.map((p) => p.message), inputBack: result.geometry === input };
}

describe("sprintf", () => {
  it("formats as printf does, into a string", () => {
    expect(pointValue('s@s = sprintf("%03d|%.2f|%s|%g", 7, 1.5, "x", {1, 2, 3});', "s")).toBe("007|1.50|x|{1,2,3}");
    expect(pointValue('s@s = sprintf("plain");', "s")).toBe("plain");
  });

  it("a huge width stops the run instead of building the string", () => {
    expect(runProblems('s@s = sprintf("%999999999d", 1);').messages).toEqual([
      `a printf width would grow past ${MAX_STRING_LENGTH} characters`,
    ]);
  });

  it("a precision past 100 digits is cut to 100 instead of failing", () => {
    expect(pointValue('s@s = sprintf("%.200f", 0.5);', "s")).toBe((0.5).toFixed(100));
  });
});

describe("strlen and concat", () => {
  it("strlen counts UTF-8 bytes", () => {
    expect(shownInt('strlen("abc")')).toBe("3");
    expect(shownInt('strlen("héllo")')).toBe("6");
    expect(shownInt('strlen("")')).toBe("0");
  });

  it("concat joins one to many strings", () => {
    expect(shown('concat("a")')).toBe("a");
    expect(shown('concat("a", "b", "c")')).toBe("abc");
    expect(shown('concat("1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","16")')).toBe(
      "12345678910111213141516",
    );
  });

  it("concat takes strings only", () => {
    expect(errorsOf('s@s = concat("a", 1);')[0]).toMatch(/^no version of concat\(\) takes \(string, int\)/);
  });

  it("concat past MAX_STRING_LENGTH stops the run and gives the input back", () => {
    const { messages, inputBack } = runProblems("string s = 'x'; while (1) s = concat(s, s);");
    expect(messages).toEqual([`a string would grow past ${MAX_STRING_LENGTH} characters`]);
    expect(inputBack).toBe(true);
  });
});

describe("split and join", () => {
  it("split with no separators splits on runs of whitespace", () => {
    expect(shown('split("  a b\\t\\nc  ")')).toBe("{a,b,c}");
    expect(shownInt('len(split(""))')).toBe("0");
    expect(shownInt('len(split("   "))')).toBe("0");
  });

  it("split on any of the separator characters", () => {
    expect(shown('split("a,b;c", ",;")')).toBe("{a,b,c}");
    expect(shown('split("x/é/y", "/")')).toBe("{x,é,y}");
  });

  it("drops empty tokens between separators", () => {
    // houdini-check: assumed strtok-like, as UT_String tokenizing; Python's str.split(",") would keep "".
    expect(shown('split("a,,b,", ",")')).toBe("{a,b}");
  });

  it("maxsplits leaves the rest as the last token", () => {
    // houdini-check: negative means no limit, as Python's maxsplit.
    expect(shown('split("a b  c d", " ", 1)')).toBe("{a,b  c d}");
    expect(shown('split("a b c", " ", 0)')).toBe("{a b c}");
    expect(shown('split("a b c", " ", -1)')).toBe("{a,b,c}");
    expect(shown('split("a b c", "", 1)')).toBe("{a,b c}");
  });

  it("join puts the spacer between elements", () => {
    expect(shown('join(split("a b c"), "-")')).toBe("a-b-c");
    expect(shown('join(s, ", ")', 'string s[] = {"one"};')).toBe("one");
    expect(shown('join(s, "+")', "string s[];")).toBe("");
  });

  it("leave their inputs unchanged", () => {
    expect(shown('join(a, ",") + "|" + join(split(t), ",") + "|" + t', 'string a[] = {"x", "y"}; string t = "p q"; string j = join(a, "-");')).toBe(
      "x,y|p,q|p q",
    );
  });
});

describe("strip, lstrip, rstrip", () => {
  it.each([
    ['strip("  a b \\t\\n")', "[a b]"],
    ['lstrip("  a b  ")', "[a b  ]"],
    ['rstrip("  a b  ")', "[  a b]"],
    ['strip("xxaxbxx", "x")', "[axb]"],
    ['strip("-=a=-", "=-")', "[a]"],
    ['lstrip("éé!é", "é")', "[!é]"],
    ['strip("")', "[]"],
    ['strip("   ")', "[]"],
  ])("%s", (expression, expected) => {
    expect(printed(`printf("[%s]", ${expression});`)[0]).toBe(expected);
  });
});

describe("toupper, tolower", () => {
  it("change ASCII letters", () => {
    expect(shown('toupper("abc Xyz 1")')).toBe("ABC XYZ 1");
    expect(shown('tolower("ABC xYz 1")')).toBe("abc xyz 1");
  });

  it("leave other letters as they are, so byte lengths never change", () => {
    // houdini-check: assumed C toupper/tolower (ASCII); JS would turn "ß" into "SS".
    expect(shown('toupper("éß")')).toBe("éß");
    expect(shown('tolower("É")')).toBe("É");
  });
});

describe("startswith, endswith", () => {
  it.each([
    ['startswith("hello", "he")', "1"],
    ['startswith("hello", "lo")', "0"],
    ['startswith("hello", "")', "1"],
    ['endswith("hello", "lo")', "1"],
    ['endswith("hello", "he")', "0"],
    ['endswith("lo", "hello")', "0"],
  ])("%s", (expression, expected) => {
    expect(shownInt(expression)).toBe(expected);
  });
});

describe("find (string form)", () => {
  it("gives the byte offset of the first match, or -1", () => {
    expect(pointValue('i@i = find("abcabc", "c");', "i")).toBe(2);
    expect(pointValue('i@i = find("abc", "z");', "i")).toBe(-1);
    expect(pointValue('i@i = find("héllo", "l");', "i")).toBe(3);
    expect(pointValue('i@i = find("abc", "");', "i")).toBe(0);
  });

  it("searches from start, and only matches lying wholly before end", () => {
    expect(pointValue('i@i = find("abcabc", "c", 3);', "i")).toBe(5);
    expect(pointValue('i@i = find("abcabc", "bc", 0, 2);', "i")).toBe(-1);
    expect(pointValue('i@i = find("abcabc", "bc", 0, 3);', "i")).toBe(1);
    expect(pointValue('i@i = find("héllo", "l", 4);', "i")).toBe(4);
    // houdini-check: a negative start or end counts from the end, as Python's str.find.
    expect(pointValue('i@i = find("abcabc", "a", -3);', "i")).toBe(3);
  });

  it("as an int[], gives every non-overlapping match", () => {
    expect(shown("a", 'int a[] = find("abcabc", "bc");')).toBe("{1,4}");
    expect(shown("a", 'int a[] = find("aaaa", "aa");')).toBe("{0,2}");
    expect(shown("a", 'int a[] = find("héé", "é");')).toBe("{1,3}");
    expect(shown("a", 'int a[] = find("abcabc", "c", 3);')).toBe("{5}");
    expect(shown("a", 'int a[] = find("abcabc", "c", 0, 4);')).toBe("{2}");
    expect(shown("a", 'int a[] = find("abc", "");')).toBe("{}");
  });

  it("with no context to choose int or int[], is ambiguous until cast", () => {
    expect(errorsOf('if (find("abc", "b") >= 0) i@x = 1;')[0]).toMatch(/^ambiguous call find\(string, string\)/);
    expect(pointValue('if (int(find("abc", "b")) >= 0) i@x = 1;', "x")).toBe(1);
  });
});

describe("replace", () => {
  it.each([
    ['replace("a-b-c", "-", "+")', "a+b+c"],
    ['replace("a-b-c", "-", "")', "abc"],
    ['replace("aaa", "a", "aa")', "aaaaaa"],
    ['replace("a-b-c", "-", "+", 1)', "a+b-c"],
    ['replace("a-b-c", "-", "+", 0)', "a-b-c"],
    ['replace("a-b-c", "-", "+", -1)', "a+b+c"],
    ['replace("héllo", "é", "e")', "hello"],
  ])("%s", (expression, expected) => {
    expect(shown(expression)).toBe(expected);
  });

  it("an empty old string changes nothing", () => {
    // houdini-check: Python would insert the new string between every character.
    expect(shown('replace("abc", "", "-")')).toBe("abc");
  });

  it("past MAX_STRING_LENGTH stops the run", () => {
    // 2^20 x's, each replaced by 100: 100M characters.
    const source = "string s = 'x'; while (len(s) < 1048576) s += s; string r = s[0:100]; s = replace(s, 'x', r);";
    const { messages } = runProblems(source);
    expect(messages).toEqual([`a string would grow past ${MAX_STRING_LENGTH} characters`]);
  });
});

describe("match (glob)", () => {
  it("matches the whole subject against a glob pattern", () => {
    expect(shownInt('match("ab*", "abc")')).toBe("1");
    expect(shownInt('match("a?c", "abc")')).toBe("1");
    expect(shownInt('match("[a-b]*", "cab")')).toBe("0");
    expect(shownInt('match("ab", "abc")')).toBe("0");
  });
});

describe("regular expressions", () => {
  it("re_match is 1 when the whole input matches", () => {
    // houdini-check: the whole input, as std::regex_match.
    expect(shownInt('re_match("a.c", "abc")')).toBe("1");
    expect(shownInt('re_match("b", "abc")')).toBe("0");
    expect(shownInt('re_match("a|abc", "abc")')).toBe("1");
    expect(shownInt('re_match("\\\\d+", "123")')).toBe("1");
  });

  it("re_find gives the first matching text, or the match and its groups", () => {
    expect(pointValue('s@s = re_find("\\\\d+", "ab12cd345");', "s")).toBe("12");
    expect(pointValue('s@s = re_find("z", "abc");', "s")).toBe("");
    expect(pointValue('s@s = re_find("\\\\d+", "ab12cd345", 4);', "s")).toBe("345");
    expect(pointValue('s@s = re_find("\\\\d+", "ab12cd345", 0, 3);', "s")).toBe("1");
    expect(shown("g", 'string g[] = re_find("(\\\\w)(\\\\d)(x)?", "--a1--");')).toBe("{a1,a,1,}");
    expect(shownInt("len(g)", 'string g[] = re_find("z", "abc");')).toBe("0");
  });

  it("re_find fills start_pos and end_pos with the byte offsets of the match and its groups", () => {
    // houdini-check: the docs say "each match"; these are the match and its groups, as the string[] form.
    const positions = (call: string): string => shown('sprintf("%d %d %d", ok, s, e)', `int s[] = {7}; int e[]; int ok = ${call};`);
    expect(positions('re_find(s, e, "(\\\\w)(\\\\d)(x)?", "--a1--")')).toBe("1 {2,2,3,-1} {4,3,4,-1}");
    expect(positions('re_find(s, e, "\\\\d+", "ab12cd345", 4)')).toBe("1 {6} {9}");
    expect(positions('re_find(s, e, "\\\\d+", "ab12cd345", 0, 3)')).toBe("1 {2} {3}");
    expect(positions('re_find(s, e, "z", "abc")')).toBe("0 {} {}");
    expect(positions("re_find(s, e, '(', 'a')")).toBe("0 {} {}");
  });

  it("re_find positions count UTF-8 bytes", () => {
    expect(shown('sprintf("%d %d", s, e)', 'int s[]; int e[]; re_find(s, e, "b+", "äbb");')).toBe("{2} {4}");
    expect(shown('sprintf("%d", s)', 'int s[]; int e[]; re_find(s, e, "b", "äbab", 3);')).toBe("{4}");
  });

  it("re_find refuses position arrays that are not writable int arrays", () => {
    expect(errorsOf('int e[]; int ok = re_find(array(1), e, "a", "a");')[0]).toBe(
      "re_find() changes its argument 1: it must be a variable, attribute, element or member of type int[]",
    );
    expect(errorsOf('float s[]; int e[]; int ok = re_find(s, e, "a", "a");')[0]).toMatch(/^no version of re_find\(\)/);
  });

  it("re_replace replaces every match, or the first maxreplace", () => {
    expect(shown('re_replace("\\\\d", "a1b22", "#")')).toBe("a#b##");
    expect(shown('re_replace("\\\\d", "a1b22", "#", 2)')).toBe("a#b#2");
    // houdini-check: 0 replaces all, as Python's re.sub count.
    expect(shown('re_replace("\\\\d", "a1b22", "#", 0)')).toBe("a#b##");
  });

  it("re_replace fills in groups as $1 or \\1, the match as $& or \\0", () => {
    expect(shown('re_replace("(\\\\w)(\\\\d)", "a1 b2", "$2$1")')).toBe("1a 2b");
    expect(shown('re_replace("(\\\\w)(\\\\d)", "a1 b2", "\\\\2\\\\1")')).toBe("1a 2b");
    expect(shown('re_replace("\\\\d", "a1", "<$&|\\\\0>$$")')).toBe("a<1|1>$");
  });

  it("re_split splits on matches, keeping empty pieces", () => {
    // houdini-check: groups are not part of the result; empty pieces are kept, as Python's re.split.
    expect(shown('re_split(",\\\\s*", "a, b,c")')).toBe("{a,b,c}");
    expect(shown("join(re_split(',', 'a,,b'), '|')")).toBe("a||b");
    expect(shown('re_split("(,)", "a,b")')).toBe("{a,b}");
    expect(shown("join(re_split(',', 'a,b,c', 1), '|')")).toBe("a|b,c");
    expect(shown('re_split("x*", "abc")')).toBe("{abc}");
  });

  it("a bad pattern matches nothing and never stops the run", () => {
    expect(shownInt('re_match("(", "(")')).toBe("0");
    expect(shownInt('re_match("a)|(b", "a)|(b")')).toBe("0");
    expect(pointValue("s@s = re_find('[', 'a[b');", "s")).toBe("");
    expect(shownInt("len(g)", "string g[] = re_find('(', 'a');")).toBe("0");
    expect(shown("re_replace('(', 'a(b', 'x')")).toBe("a(b");
    expect(shown("join(re_split('(', 'a(b'), '|')")).toBe("a(b");
  });
});

describe("conversions", () => {
  it("itoa", () => {
    expect(shown("itoa(-42)")).toBe("-42");
    expect(shown("itoa(0)")).toBe("0");
  });

  it("atoi reads the leading integer; atoi with a base reads as strtol", () => {
    expect(shownInt('atoi("  -12abc")')).toBe("-12");
    expect(shownInt('atoi("abc")')).toBe("0");
    expect(shownInt('atoi("ff", 16)')).toBe("255");
    expect(shownInt('atoi("0x1A", 16)')).toBe("26");
    expect(shownInt('atoi("0x1A", 0)')).toBe("26");
    expect(shownInt('atoi("017", 0)')).toBe("15");
    expect(shownInt('atoi("101", 2)')).toBe("5");
    expect(shownInt('atoi("z", 36)')).toBe("35");
    expect(shownInt('atoi("12", 1)')).toBe("0");
  });

  it("atof reads the leading float", () => {
    expect(pointValue('f@f = atof(" 2.5e1x");', "f")).toEqual([25]);
    expect(pointValue('f@f = atof("x");', "f")).toEqual([0]);
  });

  it("isdigit, isalpha: every character, and not empty", () => {
    // houdini-check: ASCII classes, and an empty string gives 0.
    expect(shownInt('isdigit("0123")')).toBe("1");
    expect(shownInt('isdigit("12a")')).toBe("0");
    expect(shownInt('isdigit("")')).toBe("0");
    expect(shownInt('isalpha("aBc")')).toBe("1");
    expect(shownInt('isalpha("ab1")')).toBe("0");
    expect(shownInt('isalpha("é")')).toBe("0");
  });

  it("chr and ord convert between characters and code points", () => {
    expect(shown("chr(65) + chr(233) + chr(128512)")).toBe("Aé😀");
    expect(shownInt("strlen(chr(128512))")).toBe("4");
    // houdini-check: 0, a surrogate or a value past U+10FFFF gives "".
    expect(shown("'[' + chr(0) + chr(55296) + chr(1114112) + chr(-1) + ']'")).toBe("[]");
    expect(shownInt('ord("A")')).toBe("65");
    expect(shownInt('ord("😀x")')).toBe("128512");
    expect(shownInt('ord("")')).toBe("0");
  });
});

describe("in parm expressions", () => {
  it("the string family works without geometry", () => {
    expect(evaluateExpression('toupper(sprintf("box%d", 3))')).toEqual({ ok: true, value: { type: "string", value: "BOX3" }, problems: [] });
    expect(evaluateExpression('int(find("a/b/c", "/"))')).toEqual({ ok: true, value: { type: "int", value: 1 }, problems: [] });
    expect(evaluateExpression('join(re_split("_", "a_b"), "-")')).toEqual({ ok: true, value: { type: "string", value: "a-b" }, problems: [] });
  });
});
