import type { Command, NodeDelete } from "./command.js";
import { refuse, type CommandResult } from "./command-result.js";
import { displaySuccessor, moveDisplayTo } from "./display.js";
import type { GraphEvent } from "./event.js";
import type { Graph, GraphNode, Wire } from "./graph.js";
import { compactMultiInput, isMultiIndex, multiWireCount, reinsertCommands } from "./multi-input.js";
import type { NodeTypeRegistry } from "./node-type.js";
import { nameOf, parentOf, type Path } from "./path.js";
import { portsOf, type NodePorts } from "./ports.js";
import { wiresTouching } from "./wires.js";

/**
 * Deletes a node, its subtree when it is a subnet, and every wire touching them;
 * multi-inputs they fed compact. Deleting the display node moves display to the node
 * wired into its input 0, else to the first remaining sibling by name.
 */
export function deleteNode(graph: Graph, command: NodeDelete, types: NodeTypeRegistry): CommandResult {
  const node = graph.nodes[command.path];
  if (node === undefined) return refuse({ type: "path-not-found", path: command.path });

  const descendants = descendantsOf(graph, command.path);
  const deleted = new Set<Path>([command.path, ...descendants]);
  const outerWires = wiresTouching(graph.wires, command.path);
  const innerWires = graph.wires.filter((wire) => deleted.has(wire.to.node) && wire.to.node !== command.path);
  const removedWires = [...outerWires, ...innerWires];

  let nodes: Record<Path, GraphNode> = { ...graph.nodes };
  for (const path of deleted) delete nodes[path];
  let wires = graph.wires.filter((wire) => !removedWires.includes(wire));
  const compacted = new Set<Path>();
  for (const wire of outerWires) {
    const target = wire.to.node;
    const targetPorts = portsAt(graph, types, target);
    if (deleted.has(target) || targetPorts === undefined || compacted.has(target)) continue;
    if (!isMultiIndex(targetPorts, wire.to.input)) continue;
    wires = compactMultiInput(wires, target, targetPorts.inputs.length);
    compacted.add(target);
  }

  // Highest input first per node: applied one by one, each disconnect compacts correctly.
  const events: GraphEvent[] = [];
  for (const wire of [...removedWires].sort(highestInputFirst)) {
    events.push({ type: "wire:disconnected", from: wire.from, to: wire.to });
  }
  // Innermost first, the node itself last.
  for (const path of [...descendants].reverse()) events.push({ type: "node:deleted", path });
  events.push({ type: "node:deleted", path: command.path });

  if (node.flags.display === true) {
    const successor = displaySuccessor(graph, command.path);
    if (successor !== undefined) {
      const moved = moveDisplayTo({ nodes, wires }, successor);
      nodes = moved.nodes;
      events.push(...moved.events);
    }
  }

  // Recreating with display takes it back from the successor. Parents come before their
  // children (sorted paths), then the wires inside, then the wires outside.
  const inverse: Command[] = [recreateCommand(command.path, node)];
  for (const path of descendants) {
    const descendant = graph.nodes[path];
    if (descendant !== undefined) inverse.push(recreateCommand(path, descendant));
  }
  for (const wire of innerWires) inverse.push({ type: "wire/connect", from: wire.from, to: wire.to });
  inverse.push(...reconnectCommands(graph, types, outerWires, wires));

  return { ok: true, graph: { nodes, wires }, inverse, events };
}

/**
 * Commands that put the removed wires back, in sorted order. A wire into another node's
 * multi-input is re-inserted at its old position; `remaining` gives where each such
 * multi-input ends before the first re-insertion.
 */
function reconnectCommands(
  graph: Graph,
  types: NodeTypeRegistry,
  removed: readonly Wire[],
  remaining: readonly Wire[],
): Command[] {
  const commands: Command[] = [];
  const ends = new Map<Path, number>();
  for (const wire of removed) {
    const target = wire.to.node;
    const targetPorts = portsAt(graph, types, target);
    if (targetPorts === undefined || !isMultiIndex(targetPorts, wire.to.input)) {
      commands.push({ type: "wire/connect", from: wire.from, to: wire.to });
      continue;
    }
    const first = targetPorts.inputs.length;
    const end = ends.get(target) ?? first + multiWireCount(remaining, target, first);
    commands.push(...reinsertCommands(wire, end));
    ends.set(target, end + 1);
  }
  return commands;
}

/** Paths below `path`, sorted, so every parent comes before its children. */
function descendantsOf(graph: Graph, path: Path): Path[] {
  const prefix = `${path}/`;
  const paths: Path[] = [];
  for (const key of Object.keys(graph.nodes)) {
    if (key.startsWith(prefix)) paths.push(key);
  }
  paths.sort();
  return paths;
}

function recreateCommand(path: Path, node: GraphNode): Command {
  return {
    type: "node/create",
    nodeType: node.type,
    parent: parentOf(path),
    name: nameOf(path),
    parms: node.parms,
    flags: node.flags,
  };
}

function portsAt(graph: Graph, types: NodeTypeRegistry, path: Path): NodePorts | undefined {
  const node = graph.nodes[path];
  return node === undefined ? undefined : portsOf(node, types);
}

function highestInputFirst(a: Wire, b: Wire): number {
  if (a.to.node !== b.to.node) return a.to.node < b.to.node ? -1 : 1;
  return b.to.input - a.to.input;
}
