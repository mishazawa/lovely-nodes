# 0005. The function library: families, geometry reads, the edit queue

## Context

[ADR 0002](0002-snippet-language.md) left the library out of the language core: a function is an entry of the function table. The library is several hundred functions, added a few at a time, often by different hands. The first four (`fit`, `noise`, `point`, `addpoint`) each stand for a family and had to settle how the rest are written: where entries and their helpers live, how a function reaches the geometry, and what a snippet that changes the geometry means when it runs once per element.

## Decision

- **One file of entries per family, helpers beside it.** `src/snippet/functions-<family>.ts` holds the `FunctionEntry`s, `runtime-<family>.ts` the helpers they call as `h.name(…)` (added to `HELPERS`). `functions-library.ts` gathers the families into `SNIPPET_FUNCTIONS` and `EXPRESSION_FUNCTIONS` and carries the recipe for adding a function. The compiler is not touched to add one.
- **Two tables.** A parm expression has no geometry, so its table holds the core and the pure families only; `point()` there is an unknown function.
- **Signatures follow the SideFX reference page**, overload by overload, limited to the types we have. An argument still converts only int → float; overloads that differ only by return type (`float noise(vector)`, `vector noise(vector)`; every `point`) are chosen by the context, as SideFX documents ("Function casting" in `vex/lang`): an assignment target or a declaration, a function-style cast, and, our reading of what Houdini accepts, through arithmetic, unary minus, `?:` and compound assignment (`@P.y += noise(@P) * 2;` calls the float `noise`, `@Cd = noise(@P) * 2;` the vector one). An int context with no int overload takes the float one. A call with no context (an argument of another call, a comparison) is an ambiguous-call error listing the candidates, as in Houdini, resolved with a cast (`float(noise(@P))`). Nothing is picked by default.
- **Helpers never throw on bad values.** They clamp or give the type's zero; only a value that would grow without bound stops the run (`runLimit`).
- **Geometry reads see the inputs as they came in.** The run's context carries its inputs; `point(geo, name, ptnum)` looks the attribute up by name at run time, one overload per value type. A missing input, attribute or element gives the zero. Between numeric types the value converts (first component for a scalar, shared components and zeros for a vector or matrix); strings and numbers do not convert. A geometry argument is an input number; Houdini's string form (`"opinput:1"`, `"op:/path"`) is not supported.
- **Geometry changes are a queue applied after the last element.** The context carries `edits`; `addpoint` appends to it and returns the number the point will have (points before the run + points queued so far). After the loop the runtime writes the output attributes, then applies the queue (`appendPoints` in the geometry layer): new points get the given `P`, the default of every other point attribute, no group. New elements are not run over. Only the run's own geometry (handle 0, `geoself()`) can change; any other handle is a no-op returning -1. A run that fails applies nothing.
- **`noise` is our own Perlin-style noise**, not Houdini's: gradient noise over 1 to 4 dimensions, in 0 … 1, 0.5 on the lattice, deterministic. Houdini's lattice and gradients are not published, so a file moved from Houdini gets noise of the same character and different numbers.

## Consequences

- A new function is an entry, perhaps a helper, tests and a changelog line; families grow independently.
- Dynamic attribute names cost a map lookup per call. A call site with a constant name can be given a column once per run later, without changing the language.
- The edit queue is the one place where further edits (removing elements, adding primitives and vertices, `setpointattrib` on new points) are defined; their order of application has to be fixed there as each arrives.
- Scenes that depend on exact noise values will not match Houdini.
- In a vector context a function with a vector overload gives a vector: `@P += @N * noise(@P);` multiplies `@N` by vector noise, component by component. For a float along the normal write `float(noise(@P))`. This is the rule to confirm in Houdini first (`// houdini-check`).

## Addendum: the edit queue in full (setattrib, add and remove, groups)

Issues #1, #4 and #13 filled the queue. The queue lives in `runtime-edits.ts` (`GeometryEdits` and the helpers that fill it), and `run-edits.ts` applies it. The entries are in `functions-edit.ts` and `functions-groups.ts`, and the group reads and patterns are in `runtime-groups.ts`. The geometry layer builds the result with `appendPoints` (now also copies points), `appendPrimitives` and `removeElements`, all on one row-gathering helper (`gatherRows.ts`).

**Order of application**, after the last element:
1. the `@` writes (attributes and `@group_`), as before;
2. adds: points (new ones and copies), then primitives, then vertices;
3. attribute sets (`set*attrib`, `setattrib`), in the order they were queued;
4. group sets (`set*group`), in the order they were queued;
5. removals, all at once, then renumbering.

**What wins.** A set wins over an `@` write of the same value. A later set wins over an earlier one; the modes `add`, `min`, `max` and `mult` build on the value before them, so `setdetailattrib(0, "n", 1, "add")` counts over elements. Sets reach elements added in the same run. A removal wins over everything: a point added, set and removed in one run is gone. Queue order is element order, then call order within an element.

**Numbers.** An added element's number counts the elements before the run plus those queued so far. Numbers a call needs at once are checked when it is queued, and a bad one gives -1 with nothing queued: a copied point, the points of `addprim`, the primitive and point of `addvertex`, and the elements of the removals. Numbers of sets are checked when the queue is applied, against the geometry after the adds; an element that does not exist then is skipped, and creates no attribute or group. Vertices stay contiguous per primitive (`primStart`), so `addvertex` gives the vertex's linear number as it will be once everything queued so far is added. A vertex later added to an earlier primitive shifts that number. Houdini numbers vertices in creation order instead (`// houdini-check`).

**Decisions** (each marked `// houdini-check` where Houdini's behaviour is not documented):
- `set*attrib` creates a missing attribute with the value's type, every other row the type's zero. Into an existing attribute of another numeric type the value converts as `point()` reads convert. A string and a number do not convert, and that set is skipped. Modes act per component (`mult` on a matrix too); strings only `set`; an unknown mode sets. All set functions return the handle, or -1 for another handle or an unknown `setattrib` class.
- `addpoint(geo, ptnum)` copies every attribute and group of the point as it is after the `@` writes.
- `addprim` supports `"poly"` (a closed polygon) with 0 to 4 points or an `int[]`. Other types, including `"polyline"` (open decision), give -1. A bad point refuses the whole primitive.
- `removepoint` (`and_prims` 1 by default) removes the point's vertices, and with `and_prims` the primitives it leaves with fewer than 3 vertices. `removeprim(…, andpoints)` removes the primitive's vertices, and with `andpoints` those of its points that no remaining vertex uses. `removevertex` leaves the primitive in place, even below 3 vertices. A removal returns the number it was given, or -1.
- `set*group` modes: `set` (member when the value is non-zero) and `toggle` (flips when the value is non-zero). A missing group is created.
- `in*group` takes a group name. `expand*group` and `n*group` take a pattern: names and globs (`glob.ts`), `*` for every element, numbers and ranges `a-b` and `a-b:step`, `^` to exclude, an empty pattern for every element, and a leading `^` that starts from every element. Vertex numbers are linear. Attribute patterns (`@Cd.x>0.5`) are not supported. Group reads see the inputs as they came in, like every read.
