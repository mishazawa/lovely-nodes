# 0020. The cook runs in a Web Worker

Status: accepted, 2026-12-08. Issue #29 (stage 6); carries out ADR 0011.

## Context

On a million points the cook and the viewport's draw buffers took over a second on the main thread, and the page froze for that long on every edit. ADR 0011 had already decided that cooks leave the main thread. What was open: what else the worker does, and how the main thread, which needs geometry for the spreadsheet, picking, point numbers and selectors, gets it. The options were: the worker only cooks and the geometry comes back for the main thread to build buffers (simple, but buffers alone froze the page for a third of a second); the worker also builds the draw buffers and transfers them, the geometry coming back by copy for everything else; or geometry never leaves the worker and the spreadsheet, picking and numbers ask it (the least on the main thread, a large rework of the viewport and the spreadsheet).

## Decision

- **The worker cooks and builds the draw buffers** (`meshBuffers`), and transfers them without copying. The geometry of the display node and of the spreadsheet's node is sent back by structured clone for the spreadsheet, picking, numbers and selectors. Chosen with the developer.
- **The worker holds** the cook cache, the stash and the last graph. It opens the stored stash itself (IndexedDB works in workers) and writes it after Save to Cache, telling the app when storage fails.
- **Graphs arrive as clones**, so every node is a new object and the cache, keyed on node objects, would miss. `internGraph` gives each node equal to the previous graph's node at the same path that previous object back: structural sharing, restored. A renamed node is a new object in the worker, so it cooks again.
- **Nothing is sent twice.** Each geometry object has a key in the worker; a reply carries a geometry only when the main thread does not already hold it from the last cook reply, and buffers only with a display geometry the viewport does not draw yet. `fresh` sends everything again (after a selector, which showed other geometry, or a failed request).
- **One cook request at a time.** What changes while one is with the worker is cooked when its reply is in, the latest state only; with ADR 0009's once-a-frame requests, a slider drag cooks as fast as the worker can.
- **What was synchronous** asks the worker: a selector's input (`geometry` request), Save to Cache (`press`). Group menus (lovely-nodes asks for their items synchronously) come with each cook reply for the selected node.
- **The wrangle's loop limit** is the snippet layer's default, 100 million (ADR 0011).
- Files: `cookProtocol.ts` (messages), `cookSession.ts` (what the worker does, pure apart from its state, tested in Node), `cookWorker.ts` (the message edge), `cookClient.ts` (the main thread's side), `internGraph.ts`; all in `src/app`.

## Consequences

- On a million points the main thread is not blocked longer than a few milliseconds while the worker cooks; it still clones the received geometry and uploads the buffers to WebGL.
- A request cannot be stopped once the worker runs it: a newer one waits. Stopping a long one would mean terminating the worker and losing its cache; not done.
- A geometry the app shows exists twice, in the worker's cache and on the main thread.
- Edge lists for edge picking are still built on the main thread, lazily, the first time edges are picked.
