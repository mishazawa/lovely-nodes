# lovely-nodes

A library for building Houdini-style node-graph editors. It models and edits graphs; what a graph means belongs to the adapter that defines its node types.

## Language

### Structure

**Graph**:
The whole document: the root network and everything inside it.
_Avoid_: scene, project, document model

**Network**:
The nodes and wires at one level of a graph. The root network's path is `/`.
_Avoid_: level, layer, canvas

**Current network**:
The network the editor is showing and editing; you dive into a subnet to make it current and go up to leave.
_Avoid_: active level, scope, context

**Subnet**:
A node that contains a network of its own. It has at least 4 inputs and 1 output, fixed when it is created.
_Avoid_: group, compound node

**Subnet input**:
A node inside a subnet that stands for one of the subnet's inputs; wires inside start from it.
_Avoid_: indirect input, socket

**Subnet output**:
The node inside a subnet whose input is what the subnet outputs; without one, the inner display node is used.
_Avoid_: output node (that is a file writer in ffmpeg)

**Collapse**:
Turning selected nodes into a new subnet in their place, with the wires that crossed the selection's edge routed through the subnet's ports.
_Avoid_: group, wrap

**Extract**:
Replacing a subnet with its contents, one level, wiring them straight to the outside.
_Avoid_: expand, ungroup, explode

**Dot**:
A node that passes its input through unchanged so one source can fan out from a convenient spot; it never appears in compiled output.
_Avoid_: reroute, elbow, knot

**Network box**:
A titled, coloured frame grouping nodes of one network on screen; it can collapse to a bar. Cosmetic only.
_Avoid_: group, frame, backdrop

**Block**:
A part of one network that an adapter repeats or feeds back: one block end, the one block begin and any block metas that name it, and the body between them (Houdini's Block Begin / Block End).
_Avoid_: loop node, group, scope

**Block begin**:
The node where a block's body starts; its input is the initial value and its link names the block end.
_Avoid_: loop start, feedback node

**Block end**:
The node where a block's body ends and its result comes out; it holds the block's parms, such as iterations.
_Avoid_: loop end, gather node

**Block meta**:
A node that gives the body facts about the running block, such as the iteration number; its link names the block end.
_Avoid_: metadata node, iteration node

**Block body**:
The nodes that a block begin or meta reaches along wires and that reach the block end.
_Avoid_: loop contents, inside

**Node tool**:
A Tab-menu entry that pastes a set of wired nodes at once, such as a whole block.
_Avoid_: preset, template, snippet

**Sticky note**:
A text note placed in a network. Cosmetic only.
_Avoid_: comment, annotation

**Scene file**:
The saved file holding a graph together with the editor's data for it (positions, boxes, notes, views).
_Avoid_: project, hip

**Editor data**:
What the editor keeps about a graph outside it and saves in the scene file: node positions, network boxes, sticky notes and the view of each network.
_Avoid_: layout (that is the positions alone), UI data, metadata

**Editor state**:
Everything the editor remembers while it is open: the editor data plus what lives only for the session, such as the selection.
_Avoid_: session, UI state

**Intent**:
Something the user or an agent asks the editor to do, such as select a node, paste, enter a subnet or press the pointer at a point. The editor turns it into a change of the editor state and at most one change of the graph.
_Avoid_: action (a keymap binding), command (a change of the graph), event

**Atomic node**:
A node implemented directly by its adapter, with no network inside to dive into, like Houdini's built-in operators.
_Avoid_: primitive, compiled node

**Node**:
One instance of a node type inside a network, with its own name, parms and flags.
_Avoid_: operator instance, block

**Node type**:
The schema an adapter registers for a kind of node: its ports, parms and their defaults. Identified by namespace, name and version, e.g. `ffmpeg::transpose::v1`.
_Avoid_: operator, node class, template

**Type label**:
The readable name of a node type, e.g. `Flip Horizontal` for `ffmpeg::hflip::v1`. Shown and searched in the Tab menu; nodes are still named after the type (`hflip1`).
_Avoid_: display name, title

**Path**:
A node's address, made of the names of the nodes that lead to it, e.g. `/video/rotate1`. A node is identified by its path; renaming a node changes its path.
_Avoid_: id, URI

**Selection**:
The nodes picked in the current network (or a single wire), which gestures such as move, delete and copy act on.
_Avoid_: picked set, focus

**Current node**:
The selected node clicked last; the Parameter panel shows it and the Tab menu wires to it.
_Avoid_: active node, primary selection

### Connections

**Port**:
A numbered input or output of a node (input 0, input 1, …), declared by its node type.
_Avoid_: socket, pin, slot

**Port type**:
The kind of data a port carries, named by the adapter (e.g. `video`, `audio`). An output has one; an input accepts a set. A mismatch is a problem, never a refused wire.
_Avoid_: data type, socket type

**Problem**:
Something wrong with a graph reported against a node, such as a wire whose port types don't match. A graph with problems still loads and edits.
_Avoid_: warning, lint, validation error

**Adapter problem**:
A problem only the host's adapter can know, found while it cooks or compiles (a snippet that does not compile, a missing file), which the host hands to the editor to show on the node beside `validate`'s. It carries the adapter's own message and a severity, error or warning; "warning" is that severity, never another word for a problem.
_Avoid_: cook error (one kind of it), diagnostic

**Multi-input**:
A node's last input when it takes an ordered list of wires instead of one (Houdini's Merge). Its wires continue the input numbering after the fixed inputs, and the list closes up when a wire is removed.
_Avoid_: variadic input, array input, dynamic port

**Fixed input**:
An input that takes at most one wire and keeps its index, even when an earlier one is empty.
_Avoid_: static input, single input

**Wire**:
A connection from one node's output port to another node's input port in the same network.
_Avoid_: edge, link, connection

### Node state

**Parm**:
A named value on a node, declared by its node type (Houdini's term).
_Avoid_: param, parameter, attribute, property, setting

**Parm template**:
The description of a parm in a node type: its name, label, kind of value, default, help text and, for menus, the allowed items.
_Avoid_: parm schema, parm definition

**Expression**:
Text a parm holds in place of a plain value; what it means belongs to the adapter, core sees only the references in it.
_Avoid_: formula, script, code

**Parm reference**:
A path to a parm written inside an expression as `(ch path)`, relative to the node holding it or absolute.
_Avoid_: channel reference, link, binding

**Node parm**:
A parm whose value is the path to another node, relative or absolute; core keeps it pointing at that node through rename, reparent, copy and paste.
_Avoid_: node reference (that is a later expression form), link parm, object path

**Flag**:
A boolean marker on a node that changes how the graph is read, such as display or bypass.
_Avoid_: toggle, state

**Display flag**:
The flag marking the node whose result is shown; at most one node per network has it.
_Avoid_: output flag, render flag

**Bypass flag**:
The flag that makes a node pass its input through unchanged.
_Avoid_: disable, mute

### Compiling

**Rewrite pass**:
An adapter rule that simplifies a copy of the graph during compile without changing what it produces; the user's graph never changes.
_Avoid_: optimisation, transform

**Foldable chain**:
A run of nodes, each feeding only the next, that one rewrite pass can collapse into fewer nodes.
_Avoid_: pattern, match

**D4**:
The 8 ways to place a picture using only quarter turns and mirror flips (the dihedral group of the square). Any chain of `transpose`, `hflip` and `vflip` lands in one of them.
_Avoid_: rotation group, orientation set
