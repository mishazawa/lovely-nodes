# Network boxes, sticky notes, dots and the scene file

Part of the editor spec; the rules every part follows are in [ARCHITECTURE.md](../ARCHITECTURE.md), the other parts are listed there under "editor".

Settled in the map ticket "Network boxes, sticky notes and dots" (#65); ADR 0015.
- **Network box** (editor data, per network): rectangle, title, colour, collapsed flag; membership node → box, one box per node, no nesting yet. Shift+O boxes the selection. Dropping a node inside a box adds it and grows the box; dragging it out removes it; dragging the box moves its nodes. Collapsed, the box is a titled bar, its nodes hidden and their wires drawn to its edge. Deleting a box keeps its nodes.
- **Sticky note** (editor data, per network): rectangle, plain text, colour; collapses to its first line; may belong to a box, moving and hiding with it.
- **Dot**: a core node (see "Dots" in [ARCHITECTURE.md](../ARCHITECTURE.md)), drawn as a small circle without name or flags, centred where a node box would sit (its input on top, its output below; no flag hit regions); the Tab menu lists it as `dot` once `coreNodeTypes` are registered, as the playground does. Plugging a new source into a dot rewires everything after it in one transaction, because the wires really start at the dot.
- Every change to boxes and notes is one entry in the editor history, holding only the boxes, notes and memberships it touched (see [history.md](history.md)): Shift+O is `box/create`, Shift+P `note/create`, keeping an in-place edit `item/set-text`, Delete on a selected box or note `selection/delete`, and `layout/move` lets nodes join or leave boxes as a drop does. A transaction that drops memberships (deleting or reparenting a member) records the memberships it dropped, so undo puts them back for the nodes that exist again. An undo that changed boxes in another network shows its note as a toast, as for subnets.
- **Gestures**: a drag on a box's title bar or body moves the box (not a selection box); the title-bar triangle collapses, the swatch cycles the colour, the corner handle resizes. A press selects the box or note in place of nodes; Delete removes it. Shift+P puts a note at the pointer. Double-click a box title or a note to edit it in place.
- **Scene file**: `{ graph, editor }`; `graph` is format v1 JSON exactly as `saveGraph` writes it; `editor` carries its own `version`, positions, boxes, notes and per-network views:
  ```json
  { "graph": { "format": "lovely-nodes", "version": 1, "nodes": { … }, "wires": [ … ] },
    "editor": { "version": 3, "network": "/sub1",
                "views": { "/": { "x": 0, "y": 0, "scale": 1 } },
                "positions": { "/src1": { "x": 0, "y": 0 } },
                "boxes": { "/": { "boxes": { "box1": { "rect": { … }, "title": "…", "colour": "#3f6690", "collapsed": false } },
                                  "notes": { "note1": { "rect": { … }, "text": "…", "colour": "#e9d870", "collapsed": false, "box": null } },
                                  "members": { "/src1": "box1" } } } } }
  ```
  - **Pure pieces** in `editor`: `EditorData = { layout, boxes, navigation }`; `saveEditorSection(data, graph)` / `parseEditorSection(unknown) → { ok, data } | { ok: false, error }`; `saveSceneFile(graph, data)` / `loadSceneFile(unknown | text, types)`; `fitEditorData(data, graph)` drops entries for nodes and networks not in the graph and moves a missing current network up to its nearest ancestor (save and load both apply it).
  - **Editor section versions**, independent of core's format version: 1 and 2 were the playground's stored editor state (one view; then current network + per-network views), 3 adds boxes and notes. `EDITOR_SECTION_MIGRATIONS` is the hook: a chain of pure `migrateNtoN+1` functions run before reading, as core does for its format. Save always writes the latest.
  - **Load** takes a scene file (an object with `graph` and no `format` key) or a bare format v1 graph, which gets empty editor data and is auto-laid out, as is a scene without `editor`. Results: `ok`; `failed: "graph"` with core's load errors (nothing loaded); `failed: "editor"` (missing, invalid or newer `version`, or not an object) which still carries the graph and empty editor data, so the caller can open the graph laid out afresh and report the error. Inside a readable section, broken entries are dropped, never fatal: a broken position is auto-laid out, a broken view framed, a broken box or note left out, a membership or note box naming a missing box cleared.
