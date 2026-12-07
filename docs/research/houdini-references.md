# How Houdini treats references on rename, copy and spare inputs

Research for [#206](https://github.com/mishazawa/lovely-nodes/issues/206), part of the map [#205](https://github.com/mishazawa/lovely-nodes/issues/205) (expressions and node references). Read in December 2026 against the current SideFX docs (Houdini 21/22).

Trust levels: **[docs]** is SideFX's official documentation. **[tutorial]** is a SideFX-hosted tutorial. **[forum]** is the SideFX forum, used only as secondary support; staff answers are marked as such, everything else is user reports. Where the docs say nothing, this file says so.

## 1. How a reference is written

- HScript reads another parameter with `ch()` (`chs()` for strings). "The argument to ch is a (possibly relative) path from the current node to the parameter." Examples: `ch("tz")` (own node), `ch("/obj/lamp/tx")` (absolute), `ch("../grid1/ry")` (relative, sibling in the same network). [docs] https://www.sidefx.com/docs/houdini/network/expressions.html
- Paths behave "similar to UNIX directory paths"; `ch("../tx")` reads the parent's parameter, which is how nodes inside a subnet or asset read its interface. [docs] https://www.sidefx.com/docs/houdini/expressions/ch.html
- The reference is plain text inside the expression; the docs describe no separate stored link object. Houdini tracks dependencies at **parameter** granularity, not channel: it may know a node depends on Translate without knowing whether on `tx`, `ty` or `tz`. [docs] https://www.sidefx.com/docs/houdini/network/dependencies.html
- Geometry expression functions take a node path string, or an integer instead: `0..` for direct inputs, negative numbers for spare inputs (see 4). [docs] https://www.sidefx.com/docs/houdini/model/compile.html
- VEX snippets address inputs by number (`v@opinput1_P`, `point(0, …)`), not by path. [docs] https://www.sidefx.com/docs/houdini/vex/snippets.html

## 2. Rename and move

- **Rename of the referenced node: references are rewritten.** "Houdini automatically updates any existing references to the node in the scene. You don't have to worry about renaming a node breaking expressions." [docs] https://www.sidefx.com/docs/houdini/network/rename.html. Repeated on the copying page: "Houdini will automatically update all references to a node if you rename it." [docs] https://www.sidefx.com/docs/houdini/network/copying.html
- Docs are **silent** on exactly which reference kinds that covers (`ch()` text inside expressions vs. node-path parameters such as Object Merge's Object or a spare input's path). "Any existing references" suggests all; not verified.
- Renaming fails for a node inside a locked asset (also for invalid names, name collisions, the root and top-level nodes). [docs] https://www.sidefx.com/docs/houdini/hom/hou/Node.html (`setName`)
- **Rename of the expression's own node:** docs silent. A relative path such as `../box1/sizey` does not contain the holder's own name, so it is unaffected by construction.
- **Moving into or out of a subnet:** the docs only warn: "Note that putting nodes inside a subnetwork changes their path." Nothing about whether references are fixed. [docs] https://www.sidefx.com/docs/houdini/network/organize.html
- The copying docs advise that if "you might move the destination node, you can paste an absolute reference instead", i.e. a relative reference is expected to break when its holder moves. [docs] https://www.sidefx.com/docs/houdini/network/copying.html
- [forum] Cut-and-paste of a node into a subnet breaks its expressions (user report). SideFX staff (old_school): the supported route is *Collapse into subnet*, or *Extract contents* and re-collapse; "All the references are kept", because when nodes are subnetted or turned into an asset Houdini resolves their dependencies and rewrites references relative to the new parent. He asked for an RFE for reference-preserving drag-and-drop, i.e. cut/paste does not do it. https://www.sidefx.com/forum/topic/7398/

## 3. Copy and paste

- **Parameter copy/paste** offers two forms: *Paste relative references* gives `ch("../sphere1/tx")`; *Paste other ▸ Paste absolute references* gives a full path, recommended for cross-network links or a holder that may move. [docs] https://www.sidefx.com/docs/houdini/network/copying.html, https://www.sidefx.com/docs/houdini/network/expressions.html
- **Reference copy:** *Actions ▸ Create reference copy* makes a copy "where every parameter is linked to the corresponding parameter on the original". [docs] https://www.sidefx.com/docs/houdini/network/copying.html. Scripted: `hou.Node.copyItems(..., channel_reference_originals=True, relative_references=...)` picks relative vs absolute paths. [docs] https://www.sidefx.com/docs/houdini/hom/hou/Node.html
- **Copy/paste of nodes that already hold expressions:** docs **silent**. Under the text model above the expression is copied verbatim, so a relative `../box1/sizey` re-resolves at the paste location (whatever `box1` is there, or an error), while an absolute path keeps pointing at the original. The forum report in section 2 is consistent with this.

## 4. Spare inputs

- Added per node with the gear menu, *Add Spare Input*; a "Spare Input ‹n›" field appears at the bottom of the parameter interface and holds the **path** of the referenced node. Hovering the label shows the number to use. [docs] https://www.sidefx.com/docs/houdini/model/compile.html
- Numbering counts down: the first spare input is `-1`, the second `-2`; direct inputs count up from `0`. The number replaces a path, e.g. `npoints(-1)`; functions taking a path string can take an integer instead. [docs] https://www.sidefx.com/docs/houdini/model/compile.html; [tutorial] https://www.sidefx.com/tutorials/adding-spare-input/. COP functions state the same convention (a node argument is "non-negative for the input ports or negative for any spare parameters"): [docs] https://www.sidefx.com/docs/houdini/expressions/copinputisnull.html
- Why they exist: inside compiled blocks "you cannot refer to the geometry in a node using the node path"; dependencies must be declared before cooking, and spare inputs are cooked first so threads read them without locking. Channel values may still be read by path (`ch("../sphere1/tx")`); only geometry access is restricted. [docs] https://www.sidefx.com/docs/houdini/model/compile.html
- Internal parameter name: docs **silent**. [forum, users] scripts read it as `spare_input0` (`evalParm("spare_input0")`, `chsop("../../spare_input0")`): https://www.sidefx.com/forum/topic/75099/. One user claims `spare_op0`, unconfirmed.
- Whether the stored path is rewritten on rename: docs **silent** specifically; only the general "any existing references" rename statement (section 2) covers it.
- Net effect: a spare input is one node-path parameter plus a numeric alias. Expressions name the alias, so their text never needs rewriting; only that one path parameter does.

## 5. Scope: crossing networks and assets

- References cross networks freely with absolute paths: `ch("/obj/lamp/tx")` works from anywhere. [docs] https://www.sidefx.com/docs/houdini/network/expressions.html. The dependency view draws same-network references as lines and cross-network ones as clickable in/out counters. [docs] https://www.sidefx.com/docs/houdini/network/dependencies.html
- Node-path parameters cross contexts too: Object Merge reads `/obj/dopnet1:wireobject1/Geometry` (into DOP data), and takes wildcards (`/obj/ball*`) and bundles (`@props`). [docs] https://www.sidefx.com/docs/houdini/nodes/sop/object_merge.html
- `/obj` to `/out`: the docs give no special rule; it is just another absolute path. Docs **silent** on any restriction.
- Locked assets: reading a parameter inside a locked asset from outside is not described as forbidden (docs **silent**). Editing is: a locked asset's contents cannot be changed until unlocked ("Allow editing of contents"). [docs] https://www.sidefx.com/docs/houdini/assets/edit.html. Nodes marked **Editable** in Type Properties are the exception. [forum, staff and users] https://www.sidefx.com/forum/topic/42050/. Nodes inside an asset reach its interface with relative `ch("../parm")`. [docs] https://www.sidefx.com/docs/houdini/expressions/ch.html

## 6. Cycles

- Detection exists in the UI: *View dependencies* colours a parameter red for a circular reference ("two nodes reference each other"), yellow for an ambiguous circular one, grey for an ambiguous dependency. [docs] https://www.sidefx.com/docs/houdini/network/dependencies.html
- Nothing in the docs says a cycle is refused at edit time. At evaluation Houdini reports an "Infinite recursion in evaluation" error. [forum] users: an expression reading the parameter it sets, or its own node's geometry, triggers it (https://www.sidefx.com/forum/topic/49226, https://www.sidefx.com/forum/post/284142); staff: setting a parameter on a node while it cooks does too (https://www.sidefx.com/forum/post/76444). No official page documents the error.
- "Expressions always operate on the values they get from the initial setup of the node, not from the previous frame": no feedback across frames. [docs] https://www.sidefx.com/docs/houdini/network/expressions.html

## Doc gaps (where the docs are silent)

- Which reference kinds the rename rewrite covers (expression text vs. node-path parameters, spare inputs).
- What happens to references on cut/paste or drag into or out of a subnet (forum only: they break; collapse/extract preserves them).
- What copying and pasting nodes does to the expressions they hold.
- The spare input's internal parameter name.
- Any restriction on reading across contexts (`/out` to `/obj`) or into locked assets.
- How cycles are detected or refused at edit time; the recursion error is forum-only.
