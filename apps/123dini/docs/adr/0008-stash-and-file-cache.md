# 0008. The stash: nodes that load instead of computing (File Cache)

Status: accepted, 2026-12-08. Issue #21. Since ADR 0012 the stash is also kept in IndexedDB, so it survives a reload.

## Context

On a big graph, every change upstream recooks everything below it. Houdini's answer is the File Cache SOP: with Load from Disk on, the node outputs stored geometry and nothing above it is cooked. Our cook pulls every input of a node before it looks at the node, so it had no way to stop there. We need somewhere to keep the geometry, and a way for a node to tell the cook it does not need its inputs.

## Decision

- **The stash.** It is geometry stored by name: `GeometryStash = ReadonlyMap<string, Geometry>`, in the cook layer. The app holds it, as it holds the cook cache, and passes it in: `cook(graph, target, cache, operationOf, stash)`. The cook only reads it. The developer decided it lives **in memory for now**, so it is lost on page reload. Browser storage (IndexedDB/OPFS, with a binary geometry format) and real files are later options, listed in issue #21.
- **`Operation.stash`** (`StashUse`). It is optional, and set only on an operation that uses the stash (File Cache). It holds `name(parms)`, the name the node stores and loads under; `loads(parms)`, whether the node outputs the stashed geometry instead of running; and `saveButton`, the button that saves. The cook evaluates a node's parms **before** its inputs. When `loads` is true, the cook outputs the stashed geometry under `name` and does not cook the inputs. So nothing above the node runs, reports problems or gets marked. Operations stay pure and never see the stash.
- An empty name, or a name with nothing stored under it, is an error on the node, and the node outputs one shared empty geometry. The stashed geometry is output as the same object on every cook, so the nodes below stay cache hits until the stash entry changes.
- **File Cache** (`sop::filecache::v1`): one optional input, the parms `loadfromcache` (toggle) and `cachename` (string), and the button `savetocache`. With the toggle off it passes its input through as the same object. With it on, it loads `cachename`. Nodes that use the same name share the geometry.
- **Saving is a Save to Cache button.** The developer chose a real button over capturing automatically, and lovely-nodes added button parms for it (its ADR 0026, mishazawa/lovely-nodes#243). An operation declares buttons in `OperationDeclaration.buttons`, apart from its parms: a button holds no value, so operations and the cook never see one, and the adapter appends them to the node type's parms as button templates. lovely-nodes tells the app of a press (`onParmPress`). The app's `pressButton` hands a save to the cook layer's `saveToStash`, which cooks what reaches input 1 with the cook cache (also while the node is loading) and returns a new stash with that geometry under the node's name. The app then cooks again. The press is not a graph change and adds no undo entry. An empty name or an unwired input is a problem shown on the node until the next edit, and the stash is left as it was.

## Consequences

- The cook's contract changes: parms are evaluated before inputs, and a node may cut the upstream walk. A cycle through a loading node is no longer reported, because the walk stops there.
- The stash is not part of the graph, so a saved graph does not carry cached geometry. Loading a graph whose File Cache is on, with an empty stash, shows the missing-name error until the cache is written again.
- Cook-cache entries of the nodes above a loading node are kept while those nodes are in the graph. Turning the toggle off reuses them when nothing changed.
