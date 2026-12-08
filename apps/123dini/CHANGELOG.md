# Changelog

What changes for someone who uses 123dini, newest first. Add a line under Unreleased in the change that makes it: what they can do now, or what works differently.

## Unreleased

- Snippets and parm expressions have the everyday scalar math: `fit01`, `fit10`, `fit11`, `efit`, `clamp`, `min`/`max` (2 to 8 arguments), `abs`, `sign`, `lerp`, `smooth`, `select`, `floor`, `ceil`, `round`, `rint`, `trunc`, `frac`, `pow`, `sqrt`, `cbrt`, `exp`, `log`, `log10`, `sin` … `tanh`, `atan2`, `radians`, `degrees`, `isnan`, `isfinite`. Most also take vectors, component by component (`floor(@P)`); `abs`, `sign`, `min`, `max` and `clamp` of ints stay ints.
- Snippets and parm expressions have vector math: `length`, `length2`, `distance`, `distance2`, `normalize` (a zero vector stays zero), `dot`, `cross`, `getcomp` (vectors and matrices), `min`/`max`/`avg`/`sum` of a vector's components, `reflect` and `refract`.
- A node whose cook has a problem is marked in the network view, red for an error and yellow for a warning; a snippet problem also marks the wrangle's Snippet parm. The problems panel still lists them with the `printf` output.
- The wrangle's Snippet is a multi-line field: Enter starts a new line, Tab indents, and the edit is committed on leaving the field or with Ctrl/Cmd+Enter.
- Snippets read any element of any input: `prim()`, `vertex()` (by vertex number or by primitive and corner), `detail()`, `attrib()` (class by name, groups as `"pointgroup"`, …), `npoints()`, `nprimitives()`, `nvertices()`, and whether an attribute exists, its type and its size (`haspointattrib()`, `hasattrib()`, `pointattribtype()`, `attribtype()`, `pointattribsize()`, `attribsize()` and the prim, vertex and detail forms).
- Every function that reads geometry takes the input as a string too, as in Houdini: `point("opinput:1", "P", 0)`. `"op:/path"` stops the snippet with a problem: wire that node into an input instead.
- Snippets can walk the mesh: `primpoints`, `primvertices`, `primvertexcount`, `pointprims`, `pointvertices`, `vertexpoint`, `vertexprim`, `vertexprimindex`, `vertexindex`, `primpoint`, `neighbours`, `neighbourcount` and `neighbour` (lists come back in ascending order).
- Snippets can work with half-edges: `pointhedge`, `primhedge`, `vertexhedge` and the `hedge_*` functions (`hedge_next`, `hedge_prev`, `hedge_nextequiv`, `hedge_srcpoint`, `hedge_dstpoint`, `hedge_primary`, …); a half-edge is a vertex number, as in Houdini.
- Snippets and parm expressions have string functions: `sprintf`, `strlen`, `concat`, `split`, `join`, `strip`/`lstrip`/`rstrip`, `toupper`/`tolower`, `startswith`/`endswith`, `find`, `replace`, `match` (glob), `re_match`, `re_find`, `re_replace`, `re_split`, `itoa`, `atoi` (with a base), `atof`, `isdigit`, `isalpha`, `chr`, `ord`. Lengths and offsets count UTF-8 bytes; a bad regular expression matches nothing.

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
