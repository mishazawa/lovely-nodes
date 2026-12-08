# Plan: the snippet language core (VEX-compatible) and a Wrangle node

Status: decisions settled in [ADR 0002](../adr/0002-snippet-language.md) and [ADR 0003](../adr/0003-attribute-types.md); building. This file tracks the build; the ADRs and `docs/ARCHITECTURE.md` are the source of truth for the design.

## Goal

One node, **Attribute Wrangle**, that runs a snippet in our VEX-compatible language over the elements of its input geometry, end to end: snippet text in a parm → compile → run over points, vertices, primitives or detail → new geometry → visible in the app's spreadsheet.

**Core, not library.** The language itself (preprocessing, lexing, parsing, types, operators, statements, user functions, structs, arrays, strings, dicts, attribute bindings) and the function table through which the library is added. Of the library only what the language needs: constructors and casts (`int()`, `float()`, `vector2()`, `vector()`, `vector4()`, `matrix2()`, `matrix3()`, `matrix()`, `string()`, `set()`, `array()`), `len`, `printf`, and `ch`/`chf`/`chi`/`chv`/`chu`/`chp`/`chs` (the node's own parms). Everything else (`point()`, `setpointattrib()`, `addpoint()`, `fit()`, `noise()`, `nearpoint()`, `hedge_*`, …) is later and only adds entries to the table.

Not in scope: shading contexts, shader calls, `illuminance`, `gather`, `forpoints`, volumes, VOPs, user `#include` files, multithreading.

Sources: SideFX docs `vex/lang`, `statement`, `arrays`, `dicts`, `strings`, `snippets`, `pragmas`, `vcc`, `halfedges`.

## Where the code goes

| Layer | Holds |
|---|---|
| `geometry` | the four tables, attribute columns of every ADR 0003 type, groups; `geometryFromArrays` and readers; fixtures (quad, cube, line of points, grid) shared by tests and the Test Geometry node |
| `snippet` | `preprocess`, `lex`, `parse`, `check`, `generate`, the runtime, the function table; public: `compileSnippet(source, options) → { ok: true, program, problems } \| { ok: false, problems }`, `runSnippet(program, { inputs, runOver, parms }) → { geometry, problems, log }`, `evaluateExpression(text) → { ok: true, value } \| { ok: false, problems }` |
| `operations` | `attribwrangle` (inputs: up to 4, first required; parms: `snippet` string, `class` menu points/vertices/primitives/detail) and `testgeometry` (parm `shape` menu) |
| `adapter` | node types for these, the registry |
| `cook` | the minimal cook of `ARCHITECTURE.md`, with parm expressions (`(ch path)` substitution, `src/cook/parmValues.ts`) |
| `app` | the editor and a plain spreadsheet of the display node's geometry |

## Pipeline (in `snippet`)

1. **Preprocessor** (`preprocess.ts`): `#define` object and function-like, `#undef`, `#ifdef`/`#ifndef`/`#if`/`#else`/`#endif` with integer expressions with C precedence (vcc docs say left to right; a `houdini-check` test marks the difference), `defined()`, built-in `math.h` macros (`M_PI`, `M_TWO_PI`, `M_PI_2`, `M_E`, `M_SQRT2`, …) always available as in snippets, `__vex` and version macros, `__LINE__`; `#include` of anything but `math.h` is a problem; `#pragma` kept for the lexer only for `c++rawstring(s)`, ignored otherwise. Output: text plus a line map back to the source.
2. **Lexer** (`lex.ts`): comments; ints (decimal, `0x`, `0b`, leading-zero octal, `_` separators); floats with exponents; strings `'…'` `"…"` with C escapes, `r"…"`, `R"delim(…)delim"`; identifiers, keywords; attribute tokens `[prefix][[]]@name` with prefixes `f u v p i 2 3 4 s d`. Tokens carry ranges.
3. **Parser** (`parse.ts`, AST types in `ast.ts`): recursive descent over the precedence table of `vex/lang`; all statements of `vex/statement`; declarations with mixed lists (`vector v, a[] = {…}`); user functions with `;`-separated parameter groups, `const`/`export`, optional `function`; structs with defaults and methods (`->` calls, `this`); attribute declarations `float @mass = 1;`; array literals `{…}`, indexing, slices `a[s:e:step]`, swizzles. Errors are data; the parser recovers at `;` and `}` to report several.
4. **Checker** (`check.ts`): static types, implicit casts, operator typing table, overloads (by arguments, then by expected return type; ambiguity reported with candidates), lvalues (swizzles, `const`, read-only bindings), no recursion, attribute binding resolution, literal arrays constant-only. Output: typed AST.
5. **Generator** (`generate.ts`): typed AST → JS source of a function over one element plus setup; `new Function` once; cache by source + binding signature.
6. **Runtime** (`run.ts`): the loop over the run-over class, input reads, output columns (allocated only for written attributes, others shared), new attributes created on the run-over class, `@group_` writes, `printf` log.

## Rules fixed by ADR 0002

Types in JS: `int` 32-bit; `float` float64 in flight, float32 in columns; vectors/matrices small arrays; arrays value semantics; dicts `Map`s of tagged values; structs plain objects; by-reference parameters; no recursion. Ambiguities: mixed int/float → float; scalar ⊕ vector → vector; vectors of different sizes → larger, padded `{0,0,0,1}`; `do` requires `while`; `continue` in `for` runs the step; `foreach` value is a copy; string `len` and indices in UTF-8 bytes. Each ambiguity is a test tagged `// houdini-check`.

Bindings (from `vex/snippets`): prefix wins; known types `P Cd N v up uv accel force rest scale torque vel w center uv1…uv9` → vector, `orient rot backtrack` → vector4, `id nextid pstate` → int, `name instance` → string; otherwise float. Read-only ints `@ptnum @primnum @vtxnum @numpt @numprim @numvtx @elemnum @numelem` with per-class meaning as in the snippets page; `@Time @Frame @TimeInc` read-only floats (0 for now). `@opinputN_name` needs a prefix and reads the same index of input N. `@group_name` is an int read/write of membership. `float @mass = 1;` creates with a default only if missing; initializer constant. Reads see the input (or this element's earlier write), never other elements' writes.

## Phases and who builds them

Each step is test-first and ends with `npm test` and `npm run typecheck` green and a local commit on this branch.

| Wave | Step | Files | Done |
|---|---|---|---|
| 0 | Decisions, ADRs, `ARCHITECTURE.md`, `CONTEXT.md`, empty `snippet` layer | docs, `src/layers.test.ts`, `tsconfig.headless.json` | done |
| 1 (parallel) | **Geometry minimum**: types, columns of all ADR 0003 types, groups, builders, readers, fixtures | `src/geometry/**` | done |
| 1 (parallel) | **Lexer + parser + AST** for the whole core grammar | `src/snippet/{lex,parse,ast,tokens,problems}*` | done |
| 1 (parallel) | **Preprocessor** | `src/snippet/preprocess*` | done |
| 2 | **Checker + generator + runtime, thin slice**: int/float/vector/string, operators, swizzles, casts, control flow, locals, bindings, run over points; `compileSnippet`/`runSnippet` | `src/snippet/**` | done |
| 3 | **Bindings in full**: run over vertices/primitives/detail, `@opinputN_`, `@group_`, attribute declarations, `ch*` | `src/snippet/**` | done |
| 4 | **Rest of the core** (4a: arrays, slices, `foreach`, strings by byte, dicts; 4b: user functions, structs): vector2/4, matrices, arrays (+ `i[]@`-style array attributes deferred, see ADR 0003), slices, `foreach`, ternary, compound assignment, `++/--`, user functions by reference, overloading, structs with methods, strings, dicts, `printf`, `len` | `src/snippet/**` | done (4a, 4b) |
| 5 | **Wrangle in the app**: `attribwrangle`, `testgeometry`, adapter, minimal cook, spreadsheet, compile problems on the node | `operations`, `adapter`, `cook`, `app` | done |
| 6 | Review against this plan and the ADRs, fixes | all | done |
| 7 | **Parm expressions**: `evaluateExpression`, `(ch path)` substitution and coercion in the cook, values in the cook cache | `snippet`, `cook` | done |

## Verification

- Unit tests at every stage; the snippet tests (`src/snippet/*.test.ts`) are the corpus of snippets with expected outputs on fixtures. A separate corpus folder is not planned.
- `// houdini-check` tests list the rules to confirm in real Houdini.
- A 1M-point run of `@P.y += 1;`: measured at about 30 ms; the test (`src/snippet/run.test.ts`) asserts under 2 s so a slow machine does not fail it.

## Known limits

- Problem columns are inexact after macro expansion or a line continuation: the preprocessor maps lines back to the source, not columns.
- Two scalar arguments naming one variable do not alias: each parameter writes back on its own.
- A brace list given directly as a function argument (`f({1, 2, 3})`) gets no expected type from the parameter.

## Later

The function library in batches (started: [ADR 0005](../adr/0005-function-library.md); `fit`, `noise`, `point`, `addpoint` and `geoself` are built as the patterns for the math, noise, geometry-read and geometry-edit families); entering an expression in the Parameter panel (lovely-nodes' panel shows one but cannot make one); half-edge indexes in `geometry` (built: `src/geometry/halfEdges.ts`, with the `hedge_*` functions); array and dict attributes; per-node parms from the snippet (a request to lovely-nodes); scalarized vectors if measurements ask.

## To check in Houdini

Rules marked `// houdini-check` in the tests, plus: `-7 % 3`; `int(1e20)` wrap; `f@x == 0.1` with float32 storage; `i@a` then `@a = 2.5`; `@P` read in a primitive wrangle (points are not in the primitive lookup here); reading `@group_g` after writing 5; multi-component swizzle writes; the comma operator in `for`; octal escapes; `\xE9` as one raw byte; a dict read of a stored vector2 as `int[]`; an int parm given a float by an expression (truncated here).
