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

## Addendum: scalar and vector math (issues #5, #6)

- **Vector overloads run the scalar function per component** through `h.each1/each2/each3` (`h.each1(v, Math.floor)`), so a scalar function and its vector overloads share one implementation. Signatures beyond SideFX's uniform ones: `clamp(vector, float, float)`, `lerp(vector, vector, float)`, `pow(vector, float)`; `atan(y, x)` is `atan2`.
- **`min` and `max` take 2 to 8 arguments as fixed overloads**, not a variadic one: a variadic overload would skip the int → float conversion of its extra arguments. With one vector argument they give the smallest or largest component (as `avg` and `sum`). Int overloads keep int results where Houdini's do (`abs`, `sign`, `min`, `max`, `clamp`, `select`).
- **Bad input follows IEEE floats**: `sqrt(-1)` is NaN and `log(0)` is -Inf, tested with `isnan`/`isfinite`. This is an exception to "helpers clamp or give a zero": these are plain `Math` calls, and Houdini gives the same values.
- **Open behaviour, chosen and marked `// houdini-check`**: `round` takes halves away from zero, `rint` to the even one; `frac(x)` is `x - floor(x)` (so 0.75 for -0.25); `smooth` raises the Hermite curve to `rolloff`, and a zero-width range is a step; `efit` of a zero-width old range gives the middle of the new one, as `fit`; `clamp` with lo > hi gives lo; `getcomp` clamps an index out of range as `v[i]` does; `refract` takes its inputs as given and gives the zero vector on total internal reflection; `normalize` of a zero vector is zero.
- **`setcomp` waits** for by-reference arguments of library functions (it changes its first argument in place, as Houdini's does).
