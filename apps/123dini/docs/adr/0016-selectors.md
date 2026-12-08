# 0016. Selectors: picking a node's group in the viewport

Status: accepted, 2026-12-08. Developer feedback on the stand after #68.

## Context

Until now (ADR 0013) a viewport selection only became a group through G or Delete, which made a new Group or Blast node after the display node at once. There was no way to change the group of a node that already exists by picking, and the developer found the flow unlike Houdini's: there you select a node, press Enter over the viewport to enter its selector, pick, and press Enter to accept or Esc to cancel. Transform's Group Type also lacked Edges.

## Decision

- **An operation declares its selector** (`OperationDeclaration.selector`): the string parm the picks are written to (`group`, `basegroup` for Group), the classes it may name (point, primitive, edge; the first is the default) and the menu parm that says which (`grouptype`, tokens `points`, `prims`, `edges`). Transform, Blast and Group have a Group Type; Clip, Divide, Mirror, Normal, PolyExtrude, Reverse and Subdivide pick primitives, Fuse points, PolyBevel edges. The wrangle and Copy to Points have none yet.
- **Enter over the viewport** starts the selector of the current node of the network, else of the display node, when its operation declares one and its first input is wired. The viewport shows that input's geometry (the elements the pattern numbers), starts from what the pattern picks now in the class it names (the Group Type, or its guess), and allows only the declared classes (2, 3, 4).
- **Enter accepts**: the picks are written as the pattern (`0-2 5`, edges `p0-1 p3-7`) and the Group Type set to their class, in one history entry, only what changed. **Esc cancels** and changes nothing. Either way the viewport goes back to the display node.
- **G and Delete stay as shortcuts** (developer's choice, over removing them): they make the Group or Blast after the display node as before, from the picks so far (G also with nothing picked), and start its selector at once. Enter keeps it; Esc removes the node and gives the display flag back to the node before.
- **The viewport knows nothing of nodes**: `startSelector({ prompt, types, selection })`, `onEnter`, `onSelectorEnd(accepted, selection)`. Which node, which parm, the commands: `src/app/selector.ts`, pure; class and elements of a pattern: `src/operations/selector.ts`.
- **Transform's Group Type has Edges** (`groupTypeWithEdgesParm`): an edge pattern moves the points at both ends of its edges; Guess takes edges when every token is an edge (`p3-7`) or names only edge groups. Blast keeps points and primitives (deleting edges is dissolving, not yet).

## Not yet

- A menu beside the Group field listing the input's groups, as in Houdini: needs string parms with host-supplied menus in lovely-nodes (mishazawa/lovely-nodes#249).
- Selectors for the wrangle (its Run Over class), Copy to Points' target points and second-input groups.

## Consequences

- A new operation with a group parm declares its selector, or Enter does nothing on it.
- While a selector is on the viewport does not follow the display node; if its node is deleted (undo) the selector ends.
