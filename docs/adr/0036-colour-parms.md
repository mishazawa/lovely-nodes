# 0036: Colour parms

Status: accepted 2026-12-08.

## Context

A colour was three float parms or a string, and the Parameter panel had no swatch and no picker ([issue #283](https://github.com/mishazawa/lovely-nodes/issues/283)). Houdini has a Color parm type: an RGB or RGBA float tuple whose components are named with `r`, `g`, `b`, `a` (`Cd` → `cdr`, `cdg`, `cdb`), drawn with a swatch that opens a colour chooser.

## Decision

- **A new value kind, `color`,** in `ValueParmKind`. A `color` template is always a tuple ([ADR 0029](0029-tuples-and-multiparms.md)): 3 components (RGB) without `size`, 4 (RGBA) with `size: 4`; `createRegistry` throws on `size: 2`. `default` and `defaults` work as for any tuple.
- **Its components are `float` parms named `name` plus `r`, `g`, `b`, `a`,** as in Houdini (agreed with the developer), stored flat beside the other parms. `declaredParms` expands it like any tuple, the component templates of kind `float`, and marks each component's `tuple` with `color: true`. `tupleSuffixes(template)` gives the suffixes of any tuple (`x y z w` cut to its size, `r g b (a)` for a colour); multiparm numbering reads them too (`c#` → `c2r`). So the JSON format, `ParmValue`, commands, `validate` and `(ch ../color1/cdr)` references are unchanged, a component takes an expression as any tuple does, and `lockMin` / `lockMax` ([ADR 0035](0035-locked-parm-range.md)) apply per component.
- **The Parameter panel** draws the components side by side as for a tuple, then a swatch: the browser's `<input type="color">` (`data-field="swatch-<name>"`), showing red, green and blue clamped to 0–1 (an expression counts as 0). A pick is committed when the picker closes (`change`): `colourPickCommands` sets each of red, green and blue that changes (an expression is replaced) with values `k / 255` rounded to 4 places, in one `graph/edit`, so one undo entry. Alpha is edited in its field only.

## Consequences

- Code that switches over `ParmKind` or `ValueParmKind` exhaustively adds `color`. `DeclaredParm.tuple` gains `color`; the panel model's tuple row gains `color`.
- The browser's picker is 8 bits per channel and has no alpha; a value above 1 (HDR) shows as 1 on the swatch and is overwritten by a pick.
- Not done: HSV editing, colour spaces, a picker of our own.
