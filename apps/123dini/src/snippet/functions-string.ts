// Library entries: strings (SideFX `vex/functions`, Strings). Lengths and
// offsets count UTF-8 bytes (ADR 0002). See functions-library.ts for how to add a
// function; the helpers are in runtime-string.ts.
import type { FunctionEntry, Overload } from "./functions.js";
import { FLOAT, INT, STRING, arrayOf, type Type } from "./types.js";

const STRINGS = arrayOf(STRING);
const INTS = arrayOf(INT);

/** Most arguments `concat` takes. */
const MAX_CONCAT_ARGUMENTS = 16;

function overload(params: readonly Type[], returns: Type, emit: (args: readonly string[]) => string): Overload {
  return { params, returns, emit };
}

/** An overload calling `h.<helper>` with the arguments, then `extra` (defaults of the shorter forms). */
function helper(params: readonly Type[], returns: Type, name: string, ...extra: string[]): Overload {
  return overload(params, returns, (args) => `h.${name}(${[...args, ...extra].join(", ")})`);
}

function entry(name: string, ...overloads: Overload[]): FunctionEntry {
  return { name, overloads };
}

function sprintfEntry(): FunctionEntry {
  return entry("sprintf", {
    params: [STRING],
    variadic: true,
    returns: STRING,
    emit: (args) => `h.sprintf(${args[0] ?? '""'}, [${args.slice(1).join(", ")}])`,
  });
}

/** `concat(s1, s2, …)`: one overload per argument count, so every argument must be a string. */
function concatEntry(): FunctionEntry {
  const overloads: Overload[] = [];
  for (let count = 1; count <= MAX_CONCAT_ARGUMENTS; count++) {
    overloads.push(overload(new Array<Type>(count).fill(STRING), STRING, (args) => `h.concat([${args.join(", ")}])`));
  }
  return { name: "concat", overloads };
}

/** `strip`, `lstrip`, `rstrip`: whitespace, or the characters of a second argument. */
function stripEntry(name: string, left: boolean, right: boolean): FunctionEntry {
  const sides = `${String(left)}, ${String(right)}`;
  return entry(
    name,
    overload([STRING], STRING, (a) => `h.strstrip(${a[0] ?? '""'}, "", ${sides})`),
    overload([STRING, STRING], STRING, (a) => `h.strstrip(${a[0] ?? '""'}, ${a[1] ?? '""'}, ${sides})`),
  );
}

/** `find(str, search_str[, start[, end]])`: the first byte offset as an int, or every one as an int[]; the context chooses. */
function findEntry(): FunctionEntry {
  const forms: Type[][] = [[STRING, STRING], [STRING, STRING, INT], [STRING, STRING, INT, INT]];
  return {
    name: "find",
    overloads: forms.flatMap((params) => [helper(params, INT, "strfind"), helper(params, INTS, "strfindall")]),
  };
}

/**
 * `re_find(regex, input[, start[, end]])`: the matching text as a string, or the
 * match and its groups as a string[]. `int re_find(int &start_pos[], int &end_pos[],
 * regex, input[, start[, end]])` fills the caller's arrays with their byte offsets
 * (`Overload.refs`, ADR 0005) and gives 1 on a match; those are in
 * `stringEditFunctions`. Houdini's `int` forms without the arrays are left out: a
 * third form differing by return type alone would make more calls ambiguous.
 */
const RE_FIND_FORMS: readonly (readonly Type[])[] = [[STRING, STRING], [STRING, STRING, INT], [STRING, STRING, INT, INT]];

function reFindEntry(): FunctionEntry {
  return {
    name: "re_find",
    overloads: RE_FIND_FORMS.flatMap((params) => [helper(params, STRING, "refind"), helper(params, STRINGS, "refindgroups")]),
  };
}

function reFindPositionsEntry(): FunctionEntry {
  return {
    name: "re_find",
    overloads: RE_FIND_FORMS.map(
      (params): Overload => ({
        params: [INTS, INTS, ...params],
        refs: [true, true, ...params.map(() => false)],
        returns: INT,
        emit: (args) => `h.refindpositions(${args.join(", ")})`,
      }),
    ),
  };
}

/** The string functions that change an argument: snippets only. */
export function stringEditFunctions(): FunctionEntry[] {
  return [reFindPositionsEntry()];
}

export function stringFunctions(): FunctionEntry[] {
  return [
    sprintfEntry(),
    entry("strlen", helper([STRING], INT, "strlen")),
    concatEntry(),
    entry(
      "split",
      helper([STRING], STRINGS, "strsplit", '""', "-1"),
      helper([STRING, STRING], STRINGS, "strsplit", "-1"),
      helper([STRING, STRING, INT], STRINGS, "strsplit"),
    ),
    entry("join", helper([STRINGS, STRING], STRING, "strjoin")),
    stripEntry("strip", true, true),
    stripEntry("lstrip", true, false),
    stripEntry("rstrip", false, true),
    entry("toupper", helper([STRING], STRING, "strupper")),
    entry("tolower", helper([STRING], STRING, "strlower")),
    entry("startswith", helper([STRING, STRING], INT, "startswith")),
    entry("endswith", helper([STRING, STRING], INT, "endswith")),
    findEntry(),
    entry(
      "replace",
      helper([STRING, STRING, STRING], STRING, "strreplace", "-1"),
      helper([STRING, STRING, STRING, INT], STRING, "strreplace"),
    ),
    // `match(pattern, subject)` is `subject ~= pattern`.
    entry("match", overload([STRING, STRING], INT, (a) => `h.match(${a[1] ?? '""'}, ${a[0] ?? '""'})`)),
    entry("re_match", helper([STRING, STRING], INT, "rematch")),
    reFindEntry(),
    entry(
      "re_replace",
      helper([STRING, STRING, STRING], STRING, "rereplace", "0"),
      helper([STRING, STRING, STRING, INT], STRING, "rereplace"),
    ),
    entry(
      "re_split",
      helper([STRING, STRING], STRINGS, "resplit", "0"),
      helper([STRING, STRING, INT], STRINGS, "resplit"),
    ),
    entry("itoa", helper([INT], STRING, "itoa")),
    entry("atoi", helper([STRING], INT, "atoi"), helper([STRING, INT], INT, "atoibase")),
    entry("atof", helper([STRING], FLOAT, "atof")),
    entry("isdigit", helper([STRING], INT, "isdigit")),
    entry("isalpha", helper([STRING], INT, "isalpha")),
    entry("chr", helper([INT], STRING, "chr")),
    entry("ord", helper([STRING], INT, "ord")),
  ];
}
