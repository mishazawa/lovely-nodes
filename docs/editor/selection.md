# Selection, copy and paste

Part of the editor spec; the rules every part follows are in [ARCHITECTURE.md](../ARCHITECTURE.md), the other parts are listed there under "editor".

Settled in the map ticket "Multi-select model" (#63); Houdini is the model.
- **Shape.** A set of nodes plus one *current node* (the last clicked, always in the set), or a single wire; selecting a wire clears the nodes and vice versa. Selection is editor state, scoped to the current network: changing network clears it, except that **U** selects the subnet just left. It follows renames and deletes; undo and redo do not restore it.
- **Gestures.** Click selects one node; Shift+click adds; Cmd+click removes; click on empty space clears. Left-drag on empty space draws a box that takes every node it touches (Shift adds, Cmd removes); the box never takes wires. Cmd+A selects every node of the current network.
- **Acting on it.** Dragging any selected node moves the set (one history entry). Delete removes the set in one transaction; when the set is one unbroken chain with one wire in at the top and one consumer at the bottom, the editor reconnects that source to the consumer in the same transaction (one node in the middle of a chain is the same case). Otherwise the wires are just removed.
- **Copy and paste.** Cmd+C / Cmd+X / Cmd+V and Alt+drag (duplicate). The clipboard holds a fragment in format v1 JSON with paths relative to the network, plus positions, on the system clipboard: selected nodes with parms and flags, subnets with their contents, and only the wires between selected nodes. Paste goes into the current network under the cursor as one transaction of ordinary commands (names suffixed when taken) and selects what it pasted.
  - **Fragment** (clipboard text): a format v1 document whose root `/` stands for the network copied from, plus one extra key `positions` (any format v1 loader reads it as a graph and ignores that key). Positions of the top-level nodes are shifted so their bounding box starts at 0,0; positions inside copied subnets are kept as they were. `positions` may be missing or partial (a fragment written by an agent); nodes without one are auto-laid out.
    ```json
    { "format": "lovely-nodes", "version": 1,
      "nodes": { "/a": { "type": "test::source::v1", "parms": {} },
                 "/sub1": { "type": "core::subnet::v1", "parms": { "inputs": 4, "outputs": 1 } },
                 "/sub1/f": { "type": "test::filter::v1", "parms": {}, "flags": { "display": true } } },
      "wires": [ { "from": { "node": "/a", "output": 0 }, "to": { "node": "/sub1", "input": 0 } } ],
      "positions": { "/a": { "x": 0, "y": 0 }, "/sub1": { "x": 0, "y": 80 }, "/sub1/f": { "x": 20, "y": 30 } } }
    ```
  - **Pure pieces** in `editor`: `copyFragment(graph, layout, network, paths)`, `fragmentText`, `parseFragment(text, types)` (null for anything `loadGraph` rejects or a document without nodes: the paste does nothing), `pasteFragment({ graph, types, fragment, network, layout, corner })` → `{ transaction, paths, layout, selection }` or null when core would refuse it. The transaction is every `node/create` (parents before children) then every `wire/connect` (by input, so multi-inputs keep their order). Top-level names are suffixed up front as core would (`blur1` taken → `blur2`) and wires use the new names; names inside a pasted subnet are kept. The pasted top-level nodes are selected, the last one current.
  - **Display**: pasted top-level nodes lose their display flag unless the target network is empty, so a paste never takes display from the nodes already there; inside pasted subnets it is kept.
  - **Tolerance**: nodes of a type the registry lacks are left out with their subtree and wires; parms the type does not declare (or of the wrong kind) and wires to ports a node lacks are dropped.
  - **Keys and clipboard**: Cmd+C copies the selected nodes; Cmd+X copies them and deletes them as Delete does (one entry); Cmd+V pastes, centred on the cursor, as one entry. The text goes through `navigator.clipboard`, falling back to an in-memory buffer when it is missing or refuses (`createClipboardIO`).
  - **Alt+drag** on a node duplicates the selection (or only that node when it is not selected) onto the originals and drags the copy (`duplicateDrag`); the create and the move are one history entry.
- **Current node.** The Parameter panel shows the current node only, with a note "N more selected"; the Tab menu wires to it. Collapse into a subnet and a network box around the selection take the whole set (their own map tickets).
