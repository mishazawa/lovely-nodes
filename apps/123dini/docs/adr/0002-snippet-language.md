# 0002: The snippet language and parm expressions

Status: accepted, 2026-12-07. The language, the wrangle and parm expressions are built. The build order is in [docs/plans/vex-core.md](../plans/vex-core.md).

## Context

Houdini's Attribute Wrangle runs a VEX snippet over the elements of a geometry. VEX is documented (SideFX docs `vex/lang`, `statement`, `arrays`, `dicts`, `strings`, `snippets`, `pragmas`, `vcc`), so a compatible language can be written from the documentation, in TypeScript, with no runtime dependency. It is a compiler (lexer, preprocessor, parser, type checker, code generator, runtime), much larger than any single operation, and it is wanted in two places: inside the wrangle, and as the language of parm expressions.

lovely-nodes has expressions as parm values (its ADR 0023, built on lovely-nodes' GitHub `develop`; the local `../lovely-nodes` checkout we build against is behind it, so parm expressions here wait for that checkout to be updated): `ParmValue = number | string | boolean | { expr: string }`. Core knows only the parm references `(ch path)` in the text, rewrites them on rename, reparent, copy and paste, reports broken references and cycles, and gives the adapter each reference's span and path to substitute. What an expression means is the adapter's business. lovely-nodes has no spare parms (parms on one node beyond its type's declaration).

## Decision

### A new headless layer, `snippet`

- `src/snippet/` holds the language: preprocessor, lexer, parser, checker, code generator, runtime helpers and the function table. Standard JS only, tested in Node, checked by `tsconfig.headless.json`.
- It may import `geometry` only. `operations` imports it (the wrangle); `cook` imports it (parm expressions).
- The language is **compatible with VEX syntax and semantics for SOP snippets**, with a name of our own: "the snippet language". Shading contexts, shader calls, `illuminance`, `gather`, `forpoints`, volumes are out of scope.
- **Compiled, not interpreted**: the typed AST becomes the source of one JavaScript function, built once with `new Function` and cached by source text and binding signature. Columns stay flat typed arrays; the generated loop reads and writes them directly.
- The core of the language and its **function table** are separate: a library function is an entry (`name`, overloads `{ params, returns }`, the JS it emits or the helper it calls). The core ships only constructors and casts, `len`, `printf` and the `ch` family; the rest of the library is added entry by entry.
- Compile problems are data with source ranges, never exceptions; the wrangle reports them as cook problems on its node and passes its input through unchanged.

### Values and precision

- `int` is kept 32-bit (`|0`, `Math.imul`, truncating division). `float` is computed in float64 and stored as float32 in columns: fast, and close enough for modeling. Exact 32-bit arithmetic (`Math.fround` on every operation) can be switched on in the generator later if a difference ever matters.
- Vectors and matrices are small JS arrays, a new one per operation, at first. Scalarizing them in the generator is an optimization for when a measurement asks for it.
- Arrays are JS arrays with value semantics; dicts are `Map`s of tagged values; structs are plain objects. Function parameters are by reference, as in VEX; recursion is a compile error, as in VEX.

### Where the docs are ambiguous

We pick one behaviour, write it as a test, and mark the test for checking in Houdini:
- Mixed `int`/`float` arithmetic gives `float`; scalar with vector gives the vector; vectors of different sizes give the larger, the shorter padded with `{0,0,0,1}` (as documented).
- `do` requires its `while`, as in C. `continue` in `for` runs the step, as in C.
- The `foreach` value is a copy; writing it does not change the array.
- String `len` and indices count bytes of UTF-8, as the strings page describes for indexing. A slice through a character cannot keep raw bytes in a JS string: each stray byte becomes U+FFFD.
- Arrays: each variable owns its arrays and dicts; element writes change them in place, every store into a variable, element or dict entry copies (unless the value is new). A write before the start (`a[-10] = 1` on a shorter array) is ignored; a slice step of 0 gives an empty result; arrays have no `==`. `foreach` runs over the array as it was when the loop started; an untyped `foreach` name already in scope is assigned, otherwise declared for the loop.
- Dict reads take the type from their context (an error without one); a stored value of another type converts where the casts would (number ↔ vector or matrix, sizes, int[] ↔ float[]), else gives the zero.
- User functions are hoisted out of the element function: a function body sees its parameters and its own locals, not the snippet's locals, and cannot use `@` bindings (pass them as arguments). A function is visible after its definition, in its block and the blocks inside, as a variable is. A user overload with a core function's exact signature hides it; others add to the name.
- By reference is done by write-back: a function stores the parameters it writes; the caller writes each back to its argument when the argument is a place (variable, binding, element, member, component) of exactly the parameter's type. Arrays, dicts and structs are passed as the caller's own object. A converted argument (int → float) or an expression is a temporary. The argument place's indexes are evaluated once, before the call (`f(a[i++])` steps `i` once and writes back to the element it passed); its value is read again for the write-back, and two scalar arguments naming one variable do not alias.
- A non-void function must return on every path, checked conservatively (loops other than `do` never count). Recursion is a compile error, found as a call to a function whose body is being checked.
- Structs: defined at the top level only, known after their definition. `name()` gives the defaults, `name(a, b, …)` sets every member in order, `name s = {a, b}` sets the first members and keeps the defaults for the rest. In a method a bare member name means `this.name` unless a local or parameter has that name. A method can call methods defined before it. Struct values copy like arrays; structs have no `==` and do not go into dicts.

### `ch()` and parm expressions

- **Inside a snippet, `ch("name")`, `chf`, `chi`, `chv`, `chu`, `chp`, `chs` read the wrangle's own parms**, by name. The operation receives them as plain values like any other operation; it never sees the graph. A path inside snippet text (`ch("../box1/sizey")`) is not supported: lovely-nodes could not see or rewrite it on rename.
- **References to other nodes' parms are parm expressions**: a parm of the wrangle (or of any node) holds `{ expr: "(ch ../box1/sizey) * 2" }`. lovely-nodes core keeps the path right on rename, reparent, copy and paste; our adapter supplies the meaning.
- **The cook evaluates expressions before an operation runs**: for every `{ expr }` parm value it substitutes each `(ch path)` (core's substitution helper) with the referenced parm's value, evaluated the same way, then evaluates the text as a snippet-language expression and coerces the result to the parm's kind. Operations keep receiving plain values. A broken reference or a cycle is a problem on the node (core's `validate` already reports both).
- A reference is substituted as a literal: a number as a float (Houdini's `ch()` gives a float), a toggle as 0.0 or 1.0, a string or menu token as a string literal. An expression is one expression of the language giving an int, a float or a string; `@` attributes and `ch()` are compile errors in it (there is no geometry, and `(ch name)` reads the node's own parm). The result converts to the parm's kind: an int truncates (`// houdini-check`), a toggle is on for non-zero, a string takes a number's digits, a menu takes one of its tokens or an item index.
- Parms created from the snippet (Houdini's "create spare parameters" button) need per-node parms in lovely-nodes. That is a request to lovely-nodes, raised when the wrangle is in use; until then the wrangle reads the parms its node type declares.

### A Test Geometry node

Until Box and Grid exist, and for testing afterwards, an operation `testgeometry` outputs one of a fixed set of small geometries (a quad, a cube, a line of points, a grid), the same fixtures the headless tests use. It is a permanent node, as Houdini has its test geometry nodes, not a stand-in to delete.

## Consequences

- The wrangle and parm expressions share one compiler, one set of types and one set of rules.
- The function library grows without touching the compiler.
- References between nodes live only where lovely-nodes can see them, so renames never break a wrangle.
- `new Function` needs a Content Security Policy that allows it, if the app ever sets one.
- Each ambiguity choice is a test that a run in Houdini can confirm or overturn.
- `cook` gains a dependency (`snippet`), and parm evaluation becomes part of the cook.
