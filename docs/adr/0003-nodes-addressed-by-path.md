# 0003: Nodes addressed by path; UI data outside core

## Context
Most graph libraries give nodes opaque ids so renames never touch references. Houdini addresses nodes by path (`/video/rotate1`), and the saved JSON is a contract that agents and other programs read and write directly. Editors also need per-node cosmetics (position, color, shape).

## Decision
- A node is identified by its path; there are no hidden ids. Core keeps a flat table keyed by path.
- Renaming re-keys the node and all its descendants and rewrites wires that refer to them, inside one command. A taken name gets a numeric suffix instead of being rejected.
- Ports are referred to by index, as in Houdini.
- Cosmetic data lives outside core, owned by the editor, which follows rename and delete events.

## Consequences
- The JSON reads the way a person or agent addresses nodes; no id-to-name lookup.
- Rename is an O(descendants) operation and every consumer holding a path must follow `rename` events.
- Commands, events and undo entries refer to paths valid at the time they were made; inverses must account for renames.
- A graph saved by core has no layout, and core's undo does not cover node moves; the editor must solve both.
