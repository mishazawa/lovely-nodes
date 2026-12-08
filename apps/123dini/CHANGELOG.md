# Changelog

What changes for someone who uses 123dini, newest first. Add a line under Unreleased in the change that makes it: what they can do now, or what works differently.

## Unreleased

- Snippets can set attributes of any element: `setpointattrib`, `setprimattrib`, `setvertexattrib`, `setdetailattrib` and `setattrib`, with the modes `"set"`, `"add"`, `"min"`, `"max"` and `"mult"`. A missing attribute is created, and points added in the same run can be written.
- Snippets can build and delete geometry: `addprim(0, "poly", …)`, `addvertex`, `addpoint(0, ptnum)` (a copy of a point), `removepoint`, `removeprim` and `removevertex`. Elements are renumbered after the run.
- Snippets can read and set group membership of any element: `inpointgroup`, `setpointgroup`, `expandpointgroup`, `npointsgroup` and their prim and vertex forms. Patterns such as `"left right"`, `"* ^left"` and `"0-10:2"` are supported.
- Snippets have the first library functions: `fit()` (floats and vectors), `noise()` (Perlin-style, 0 to 1, as a float or a vector; not Houdini's exact numbers), `point(input, "name", ptnum)` to read any point's attribute from any input, and `addpoint(0, pos)` to add points (with `geoself()`). `fit()` and `noise()` also work in parm expressions. A function with float and vector versions takes the one its result is used as, also through arithmetic: `@P.y += noise(@P) * 2;` is float noise, `@Cd = noise(@P);` vector noise.
- Parm values can be expressions in the snippet language (`{ "expr": "(ch ../box1/size) * 2" }` in a saved graph): `(ch path)` reads another node's parm, the expression is evaluated when the node cooks, and the node recooks when the parm it reads changes. A broken reference, a cycle or an expression that does not compile is shown as a problem on the node.
- A snippet can no longer freeze or crash the page: nesting deeper than 256 levels is a compile problem, and a run that grows an array or dict past 10 million entries or a string past 64M characters stops with a problem; `printf` output is cut after 10,000 calls or lines.
- Fixed: `f(a[i++])` with a by-reference parameter stepped `i` twice and wrote to the wrong element; a function named like another function's helper (`bump_out`) or a struct method (`S__get`) no longer breaks the snippet.
- Snippets run over points, vertices, primitives or detail (the Run Over menu); `@ptnum`, `@vtxnum`, `@primnum`, `@numpt` and friends give the current element's numbers.
- Snippets can use `#define` (with arguments too), `#ifdef`/`#if`, and math constants such as `M_PI` and `M_E` without an include.
- `ch("name")` and its typed forms (`chf`, `chi`, `chv`, `chu`, `chp`, `chs`) read the wrangle's own parms.
- `@opinput1_name` (up to `@opinput3_`) reads attribute `name` from the wrangle's other inputs, at the same element number.
- `@group_name` reads and sets whether the current element is in group `name`.
- An endless loop in a snippet stops with a problem instead of freezing the page; the wrangle's snippet parm is now labelled "Snippet".
- Snippets can define functions (overloads, by-reference parameters, nested functions) and structs (member defaults, constructors, methods with `this` and `obj->method()`).
- Snippets have arrays (`float a[] = {1, 2};`, `array(…)`, `a[i]`, `a[-1]`, slices `a[1:4:2]`, growth on write, `len`, `set()` between arrays and vectors or matrices), `foreach` over arrays and strings, byte indexing and slicing of strings (`s[0]`, `s[2:]`), and dicts (`dict d; d["k"] = 1; int i = d["k"];`).
- The app opens with a Test Geometry node wired into an Attribute Wrangle: edit the snippet (`@P.y += 0.1;`) or the Run Over menu and see the result in a spreadsheet of points, vertices, primitives or detail, with snippet errors (line:column) and `printf` output in a problems panel.
