# 0022. The Template and Lock flags

Status: accepted, 2026-12-08. lovely-nodes 0.5 (template and lock flags, stored, saved and undone by core; their meaning is the host's).

## Context

lovely-nodes 0.5 adds two node flags besides display and bypass: template and lock. Core stores them, saves them in scene files and undoes them, and the editor sets them (the flag buttons, the context menu, keys); what they do belongs to us. In Houdini a templated node's geometry is drawn in the viewport as a grey wire reference behind the display node, never picked; a locked node keeps the geometry it had when it was locked and stops cooking its inputs.

## Decision

- **Template.** The cook worker cooks every templated node of the current network, but the display node (it is drawn anyway), and builds one line list of all their edges (`templateLines`, `src/viewport/templateLines.ts`: each edge of each geometry once, polygons and polylines). The list goes with the cook reply, transferred, only when the templated geometries changed (or on a fresh cook); the viewport draws it grey under the display geometry, depth-tested (`Viewport.showTemplate`, `Renderer.setTemplate`). Picking reads only the display geometry, so a template is never picked. Templated nodes' problems are not shown, as in Houdini.
- **Lock.** A locked node's geometry is kept in the stash under `lock:<path>`, beside File Cache's names. The cook (`src/cook/cook.ts`) checks the flag first: a locked node with a kept geometry outputs it, the same object every cook, and its inputs are not cooked; its own parms do nothing. Before each cook the worker brings the stash in step with the flags (`freezeLocked`, `src/cook/lock.ts`): a newly locked node keeps what it cooks to now, and the entries of nodes unlocked, deleted or renamed go. The stash is stored in IndexedDB as before (ADR 0012), so a lock survives a reload.
- **Another scene drops all locked geometry.** Paths name other nodes in another scene, so each cook request carries `scene`, a count of New and Open since the page loaded (`onReplaced` of the scene menu); when it changes, the worker drops every `lock:` entry before freezing again.

## Consequences

- Scene files do not carry locked geometry, as they do not carry File Cache's (ADR 0012): opening a file freezes each locked node again from what it cooks to then, which is the locked geometry only if nothing above it changed after locking.
- Renaming a locked node freezes it again from its current cook (the entry is by path).
- A locked node inside a For-Each body is frozen as cooked outside the loop (its first iteration) and outputs that in every iteration.
- The flags' look in the network editor is lovely-nodes'.
