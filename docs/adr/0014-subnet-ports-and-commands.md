# 0014: Subnet ports set at creation; reparent and collapse/extract planners

## Context
ADR 0012 gave every subnet fixed ports, 4 inputs and 1 output, from its type. Collapsing a selection into a subnet (Houdini's *Collapse into Subnet*, `hou.Node.collapseIntoSubnet`) can meet more than 4 outer sources or more than one outward consumer; Houdini handles several outputs with Output nodes carrying an *Output Index*, and port counts of digital assets with Min/Max Inputs and Max Outputs in Type Properties. Core also had no way to move a node into another network, and `node/delete` of a subnet left its children behind. Settled in the map ticket "Subnet commands and undo" (#61).

## Decision
- **Port counts are subnet parms, set at creation.** `core::subnet::v1` has int parms `inputs` (default and minimum 4) and `outputs` (default and minimum 1). They are given in `node/create` and never change afterwards: `parm/set` on them is an error. Editable interfaces come with digital assets, as in Houdini's Type Properties.
- **Ports of a node** come from `portsOf(node, types)`: for a subnet from these parms, for every other type from the type, as before.
- **`core::subnet_output::v1` gets an int parm `output`** (1..outputs, Houdini's Output Index); `core::subnet_input::v1` keeps `input` (now 1..inputs). Deleting either never changes the subnet's ports. A subnet output that something consumes but no `subnet_output` feeds is a `validate` problem; output 1 still falls back to the inner display node.
- **`node/reparent { path, parent }`** moves a node and its subtree into another network, re-keying paths as `node/rename` does and suffixing a taken name. It refuses while the node has wires to nodes that stay behind. Inverse: `node/reparent` back under the old name.
- **`node/delete` of a subnet deletes its subtree**; the inverse recreates the children and inner wires (parents first, then wires).
- **Collapse and extract are planners, not commands.** Pure core functions return a transaction of catalog commands, so undo comes from ordinary inverses and agents can call them without the editor:
  - `collapseIntoSubnetCommands(graph, paths)`: disconnect boundary wires, create the subnet with `inputs = max(4, distinct outer sources)` and `outputs = max(1, selected nodes with outward wires)`, reparent the nodes, create one `subnet_input` per distinct source (inputs numbered by the source's left-to-right position) and one `subnet_output` per output, reconnect through the ports.
  - `extractSubnetCommands(graph, path)`: one level only; moves the children to the parent, removes `subnet_input`/`subnet_output`, wires outer sources straight to inner consumers and inner producers straight to outer consumers, deletes the subnet. Names clash → suffix.

## Consequences
- Revises ADR 0012's "4 inputs and 1 output, fixed by the type": the type now gives defaults and the node fixes the counts at creation.
- Code that asked a type for port counts (validate, wiring, scene, Tab filter, compile) asks `portsOf(node)`.
- Adding a port to an existing subnet means extract then collapse, until digital assets.
