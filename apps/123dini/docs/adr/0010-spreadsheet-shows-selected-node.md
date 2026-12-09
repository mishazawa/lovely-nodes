# 0010. The spreadsheet shows the selected node

Status: accepted, 2026-12-08. Issue #23; built in stage 2 (#25): `sheetTarget` and `cookSheet` in `src/app/cookDisplay.ts`. Rows are virtual: only those in view are built, so there is no row cap.

## Context

The first slice's spreadsheet shows the display node of the current network, the geometry the viewport draws. In Houdini the Geometry Spreadsheet follows the selected node, so one can look at any step of the network without moving the display flag.

## Decision

- The spreadsheet shows the **selected node** of the current network (the one with the current-node highlight when several are selected). With nothing selected, it shows the display node, as now.
- The selected node is cooked on demand with the same cook cache as the display cook, so a node upstream of the display node is a cache hit, and cooking it does not recook what the display cook already has.
- The spreadsheet's title names the node it shows, so it is clear when it differs from what the viewport draws.

## Consequences

- The app cooks up to two targets per change: the display node for the viewport and the selected node for the spreadsheet. Cache sharing keeps the second cheap when it is upstream of the first.
- Problems of the selected node's cook are shown and marked too, so a node off the display path can be marked.
