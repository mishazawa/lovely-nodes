# 0029: Tuples and multiparms

Status: accepted 2026-12-08; built through [#252](https://github.com/mishazawa/lovely-nodes/issues/252).

## Context

123dini (procedural modelling on lovely-nodes) needs lists whose length the user decides: the Add node takes any number of points, each with X/Y/Z and a Use toggle; later Attribute Create, Group Combine, switch-like nodes and ramp keys. Without them a node takes a text parm (`0 0 0, 1 0 0`) or a fixed number of slots, and loses per-field sliders, labels and expressions. Houdini has multiparms (a variable number of instances of a block of parms) and parm tuples (`t` as `tx`, `ty`, `tz` in one row). `ARCHITECTURE.md` listed tuples as "later".

## Decision

Settled with the developer, one question at a time:

- **Tuples come with multiparms.** An `int` or `float` template with `size: 2 | 3 | 4` is a tuple; `defaults` gives per-component defaults, else `default` for each.
- **Stored flat**, as in Houdini: `tx`, `ty`, `tz`, `tw`. `ParmValue`, `parm/set`, the JSON format, expressions and `(ch path)` references stay as they are; the template only groups the components into one panel row.
- **A multiparm** `{ name, label?, type: "multi", default?, parms, help? }`. Its count is an int parm stored under `name`; each child's name holds one `#`, replaced by the instance number from 1 (Houdini's default), in the label too; instances are stored flat (`points: 2, usept1: true, pt1x: 0, …`). The host reads the count and the numbered parms; what they mean is the adapter's.
- **Commands: the count plus two.** `parm/set` on the count adds instances with defaults at the end or drops the last ones (its inverse restores their values). `multiparm/insert` and `multiparm/remove` `{ path, parm, index }` insert or remove one instance and renumber the later ones. The panel's +, − and Clear set the count; each instance head inserts before it or removes it. Each is one history entry.
- **References follow renumbering**, as references follow a rename (ADR 0023): every `(ch …)` whose target is a renumbered instance parm is rewritten (only the parm name at the end of the path). A reference to a removed instance is renumbered to instance 0, which never exists, so `validate` reports it broken instead of it silently reading the instance that took its number. Dropping instances by lowering the count rewrites nothing: those references dangle.
- **Inverses are plain `parm/set`s**: the old count, every parm of the old instances back to its value, every other rewritten parm back to its old text. Undo never renumbers, so a text comes back byte for byte (as ADR 0023's inverses).
- **No nesting** for now: a block holds value parms, tuples and buttons. A nested multiparm can be added later as a new optional field without breaking files.
- Smaller choices: the count never holds an expression (instances must be known without evaluating), so `parm/set` refuses one (`wrong-parm-kind`) and a negative count (`parm-out-of-range`); a count held otherwise (a hand-edited file) falls back to the default. New `CommandError`s `not-a-multiparm` and `instance-out-of-range`. The instance parms that move get no `parm:changed` of their own; the count's tells listeners to read them from the graph.

## Consequences

- `ParmTemplate` gains `MultiParmTemplate` and `ParmKind` gains `"multi"`; code that switches over template types handles it. `holdsValue` is false for a multiparm template.
- Every "is this parm declared" check goes through `declaredParms` / `declaredParm`: create, set, load, validate, the editor's panel, paste, press and drags.
- The format stays v1: a file of a node type without multiparms reads as before; one with them stores plain flat parms.
- The Parameter panel lays out `rows`: tuple rows, count rows and instance heads.
