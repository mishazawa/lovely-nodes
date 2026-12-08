# 0009. Cook live during parm drags, at most once a frame

Status: accepted, 2026-12-08. Issue #23.

## Context

During a parm slider drag lovely-nodes sets the parm on every pointer step, and the app cooked on every store notification that changed the graph. Pointer events can arrive several times per frame, so a drag could cook more often than the screen shows, and a heavy network freezes the page for each of those cooks. The options were: cook live on every step (as built), cook live but at most once a frame, or cook only when the drag ends.

## Decision

- **Live, at most once a frame.** The developer chose this, as Houdini cooks during a drag by default. The app's store subscription no longer cooks; it requests a cook for the next animation frame (`oncePerFrame`, `src/app/oncePerFrame.ts`). Requests in the same frame replace each other, and the frame cooks the store's latest graph and network.
- The first cook on page load and the cook after a button press (Save to Cache) stay immediate: they are single events, not a stream.
- Cooking only on release was not chosen: it hides what a parm does while it is dragged, and lovely-nodes' public API gives no "drag ended" signal.

## Consequences

- A drag cooks no more than the display refreshes. A cook that takes longer than a frame still delays the page; moving the cook off the main thread (stage 6, #29; ADR 0011) removes that, and this decision stays the same there: request a cook per frame, show the latest result.
- The viewport, spreadsheet and problems update one frame after the edit, not in the same task.
