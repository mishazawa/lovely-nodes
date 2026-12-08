# 0040: Parm folders: tabs, collapsible and simple

Status: accepted 2026-12-08; to be built through [#280](https://github.com/mishazawa/lovely-nodes/issues/280).

## Context

A node type's `parms` is a flat list of templates, so a node with many parms is one long column in the Parameter panel. Houdini groups parms into folders: a row of tabs (Mountain's Noise / Movement), a collapsible heading with a triangle, or a simple framed group. In Houdini a folder is an entry of the parm template tree itself, beside the parms, and folders of the tabs type that follow each other make one row of tabs. Folders store nothing: parms keep their own names, so `(ch ../mountain1/height)` does not mention a folder. ADR 0017 and `ARCHITECTURE.md` listed folders as a later optional addition to parm templates.

## Decision

Settled with the developer, one question at a time:

- **A folder is a template in `NodeType.parms`** (option A, rather than a separate `layout` list that names parms): `{ name, label, type: "folder", style: "tabs" | "collapsible" | "simple", collapsed?, parms, help? }` (`FolderParmTemplate`). `parms` holds any templates, folders too, so folders nest. Folders of style `tabs` that follow each other in one list are one row of tabs, as in Houdini; any other template between them starts a new row.
- **Folders only group.** A folder holds no value: nodes never store it, `holdsValue` is false, `parm/set` refuses its name like any undeclared parm. `declaredParms` walks folders depth first, in order, so the flat parms, their order, the JSON format, `parm/set` and `(ch path)` references are unchanged. A parm's name is unique across the whole type, whatever folder holds it.
- **A folder's `name`** is required and unique among the type's template names (stored parms included); it is how the panel remembers a folder. `createRegistry` throws on a duplicate name.
- **No folders inside a multiparm's block** for now (`BlockParmTemplate` stays value parms, tuples and buttons). Houdini allows them; they can come later as a new optional case without breaking files.
- **Open tab and collapsed state live only in the Parameter panel** (option A, rather than in the scene file): a memory in `mountParmPanel` keyed by the node type and the folder's `name` (a row of tabs by its first folder's name), so moving to another node of the same type shows the same tab. It is not part of `EditorState`, not saved, not undone, and is lost when the panel is destroyed or the page reloaded. The first tab of a row starts open; a collapsible folder starts open unless its template says `collapsed: true`. A simple folder is always open.
- **Problems are not hidden by a closed folder**: a tab or a collapsed folder that holds a parm with problems marks its header in the colour of the worst of them (the same severity as `PanelParm.severity`).

Smaller choices made while writing this ADR:
- The panel model stays pure: `parmPanelModel` takes the panel's memory as an argument and lays out `rows` with two new kinds, a `tabs` row (its folders, which one is open, each folder's rows and worst severity) and a `folder` row (style, label, open or not, its rows). Only the open tab's rows and an open folder's rows are drawn.
- The generated node reference (`nodeReferenceMarkdown`) keeps one parm table per node and shows each parm's folder path before its label (`Noise ▸ Detail ▸ Octaves`), so the table stays one table.
- A folder's `help` is its header's tooltip, as for a parm label.

## Consequences

- `ParmTemplate` gains `FolderParmTemplate` and `ParmKind` gains `"folder"`; code that switches over template types handles it. Code that walks `type.parms` directly (the node reference, the panel, `createRegistry`'s checks) walks folders too; everything that asks "which parms does the type declare" already goes through `declaredParms`.
- The format stays v1: graphs never mention folders, so adding, renaming or regrouping folders never changes a saved file.
- Disable When / Hide When on folders: [ADR 0041](0041-disable-when-hide-when.md).
