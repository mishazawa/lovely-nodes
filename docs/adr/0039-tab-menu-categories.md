# 0039: Tab menu categories

Status: accepted 2026-12-08.

## Context
The Tab menu was one flat list ranked by the search (ADR 0017). With an empty query it listed every type by label, which is fine for twenty types and hard to browse for two hundred. Houdini's Tab menu shows submenus (Manipulate, Polygon, …) while nothing is typed, and a flat search once you type. There the submenu path belongs to the tool (an HDA's "TAB Submenu Path" in its Tools section), not to the node type, so one type can sit in several submenus through several tools. Here a node type is its own Tab entry, and `NodeTool` (ADR 0030) carries the ready-made fragments, so the path has to live where the entries are described.

## Decision
- **`category?: string` on `NodeType` (core) and on `NodeTool` (editor):** the Tab submenu path, levels split by `/`, e.g. `Video/Transform`. Spaces around a level are trimmed and empty levels dropped; levels differing only in case are one submenu. Left out, the entry sits at the menu's top level.
- **Display data only**, like `label` and `aliases`: never saved in graphs, never part of the type reference; changing it changes no file and no compile. Core only carries the field; the editor reads it (`categoryPath`, `tabMenuLevel`).
- **While nothing is typed**, each level of the menu lists its submenus first (by name, marked `▸`), then the entries filed right there, in label order. The port filter and "Show all types" apply as before, before the grouping: a submenu with nothing left under it is not shown.
- **Typing** searches every entry, flat and ranked as before, whatever its category.
- **Submenus cascade as in Houdini:** a submenu opens in a panel beside its row (on the right, or on the left where the view has no room) when the pointer rests on the row (150 ms, so a diagonal move into the open panel across other rows keeps it), on a click, or with Enter or the right arrow, which also move the keys into it; the left arrow closes the deepest panel. The panels are children of the menu, so a press inside one is a press inside the menu.
- The ffmpeg adapter files every type (`Generate`, `File`, `Video/Transform`, `Video/Time`, `Video/Composite`, `Audio`, `Utility`); the playground's For Loop tool goes under `Utility`.

## Consequences
- A host whose types have no `category` sees the menu as before.
- One type sits in one submenu; a second place for the same type would be a `NodeTool` that pastes it.
- Rewording a category changes no graph and no reference page (`nodeReferenceMarkdown` does not show it).

## Decisions taken
- With the developer: `category` on both `NodeType` and `NodeTool`, so types and tools share submenus; submenus cascade as in Houdini (not drill-down in place).
- Without asking, as details the issue left open: entries without a category sit at the top level after the submenus; levels differing only in case are one submenu; a submenu opens after a 150 ms hover rest; a panel flips left where the view has no room on the right; the port filter applies before grouping, hiding emptied submenus; the reference page does not show categories.
