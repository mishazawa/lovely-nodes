# 0041: Disable When and Hide When

Status: accepted 2026-12-08; to be built through [#281](https://github.com/mishazawa/lovely-nodes/issues/281).

## Context

Many parms matter only for some settings of another parm: a `seed` only when a menu `mode` is `noise`, a point's position only while its Use toggle is on. Today every parm is always shown and always editable. Houdini gives each parm template two conditions, Disable When and Hide When, written `{ mode != noise } { type == 0 }`: the braces are alternatives (or), the terms inside one are joined by and. A node type here must stay plain data (JSON an agent or another program can write), so a condition cannot be a function.

## Decision

Settled with the developer, one question at a time:

- **Houdini's syntax, the smallest part of it** (rather than a structure of objects): optional `disableWhen?: string` and `hideWhen?: string` on every template, folders ([ADR 0040](0040-parm-folders.md)), buttons, multiparms and the templates of a multiparm's block included.
  - Grammar: a condition is zero or more groups `{ … }` (or); a group is zero or more terms (and); a term is `name op value`. `name` is a stored parm name (`[A-Za-z_][A-Za-z0-9_#]*`); `op` is `==`, `!=`, `<`, `<=`, `>`, `>=`; `value` is a number (`-1.5`, `2e3`), a quoted string (`"a b"` or `'a b'`, `\` escaping the next character) or a bare word (any run of characters but whitespace, braces and quotes). Whitespace is free. No other operators (`=~`), no parentheses, no expressions.
  - An empty or missing condition never holds; an empty group `{ }` always holds.
- **Parsed by core** (`parm-condition.ts`): a small hand-written lexer, `parseParmCondition(text) → { ok: true, groups } | { ok: false, at, message }`, `groups` a `ConditionTerm[][]` of `{ parm, op, value }` where `value` keeps the literal's text and whether it was quoted. `createRegistry` throws on a condition that does not parse, and on a `#` in a name outside a multiparm's block, so an adapter's author finds out when the types are registered.
- **Evaluated by a pure function**, `conditionHolds(groups, read)`, `read(parm) → ParmValue | undefined`: true when some group has every term true. A term is false when its parm is unknown, holds an expression the host did not evaluate, or the comparison does not fit:
  - a number (int, float, a tuple component) is compared with a literal that reads as a number, all six operators; a toggle reads as `1` or `0`;
  - a string (string, menu token, `node` path) is compared with the literal's text by `==` and `!=` only.
- **A parm holding an expression** is compared through the host's `evaluateParm(path, parm)` (the option of `mountParmPanel` and `mountEditor` from ADR 0028) when it is given and returns a value of the parm's kind; otherwise the term is false. False is the safe answer: the parm stays shown and editable.
- **`#` in a multiparm's block means the same instance**, as in Houdini: `{ usept# == 0 }` on `pt#` reads `usept2` for instance 2. A name without `#` reads a parm of the node outside the block.
- **Only the Parameter panel reacts.** Values are kept; commands, intents, `validate`, compile and the JSON format ignore conditions. A hidden parm is not drawn (a hidden tab leaves its row; when it was the open one, the first shown tab opens). A disabled parm is drawn greyed: its field and slider take no input, no ladder opens, and its context menu offers only Copy Parameter. A folder's condition applies to everything inside it. When both hold, hidden wins.

Smaller choices made while writing this ADR:
- The panel model evaluates the conditions (`PanelParm.disabled`, rows left out when hidden) on every redraw, so a change of the parm a condition reads shows at once. A host value that changes with no graph change shows at the next redraw.
- The node reference lists a parm's conditions in its row as written.

## Consequences

- A new core module and two exports (`parseParmCondition`, `conditionHolds`); `createRegistry` gains two checks that throw.
- The format stays v1: conditions live in node types, never in graphs.
- Conditions that read other nodes (`(ch ../other/x)` in a condition) stay out; they would need the expression evaluator the library does not have.
