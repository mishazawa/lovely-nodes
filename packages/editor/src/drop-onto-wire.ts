import { portsOf, wiresInto, type Command, type Graph, type InputRef, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { Point } from "./geometry.js";
import type { GestureContext, Modifiers } from "./gesture.js";
import { wireUnder } from "./hit-test.js";
import { insertIntoWire, type InsertIntoWirePlan } from "./insert-into-wire.js";
import type { InsertTarget } from "./scene.js";

/**
 * Whether dragging `paths` may end in a drop onto a wire (docs/editor/gestures.md "Drop
 * a node onto a wire"): exactly one node, with no wire out of it, and at least
 * one input (fixed or multi) and one output. Its inputs may be wired: the
 * insert replaces the one it goes into. A multi-selection only moves.
 */
export function canDropOntoWire(graph: Graph, types: NodeTypeRegistry | undefined, paths: readonly Path[]): boolean {
  if (types === undefined || paths.length !== 1) return false;
  const path = paths[0];
  if (path === undefined || graph.wires.some((wire) => wire.from.node === path)) return false;
  return hasInsertablePorts(graph, types, path);
}

/** True when the node at `path` has at least one input (fixed or multi) and one output, so it can sit in a wire. */
export function hasInsertablePorts(graph: Graph, types: NodeTypeRegistry, path: Path): boolean {
  const node = graph.nodes[path];
  const ports = node === undefined ? undefined : portsOf(node, types);
  if (ports === undefined || ports.outputs.length === 0) return false;
  return ports.inputs.length > 0 || ports.multiInput !== undefined;
}

/**
 * The wire the dragged node `path` would be inserted into with the pointer at
 * `point`: the wire under it (the nearest when several are), with whether an
 * input of the node accepts its type. Null while Shift is held, or with no
 * wire under the pointer.
 */
export function dropOntoWireTarget(context: GestureContext, path: Path, point: Point, modifiers: Modifiers): InsertTarget | null {
  if (modifiers.shift) return null;
  const plan = planAt(context, path, point);
  return plan === null ? null : { wire: plan.wire, accepted: plan.accepted };
}

/** The transaction of dropping `path` at `point`: the two connects of `insertIntoWire`, or null when it lands on no wire. */
export function dropOntoWireCommands(context: GestureContext, path: Path, point: Point, modifiers: Modifiers): readonly Command[] | null {
  if (modifiers.shift) return null;
  return planAt(context, path, point)?.commands ?? null;
}

/** The nodes that feed `path`, directly or through others; empty for an unwired node. */
function upstreamOf(graph: Graph, path: Path): Set<Path> {
  const found = new Set<Path>();
  const queue: Path[] = [path];
  while (queue.length > 0) {
    const next = queue.pop();
    if (next === undefined) break;
    // Core's cached lookup: linear in the nodes upstream, not in the whole graph.
    for (const wire of wiresInto(graph.wires, next)) {
      if (found.has(wire.from.node)) continue;
      found.add(wire.from.node);
      queue.push(wire.from.node);
    }
  }
  return found;
}

function planAt(context: GestureContext, path: Path, point: Point): (InsertIntoWirePlan & { readonly wire: InputRef }) | null {
  const { graph, types } = context;
  const node = graph.nodes[path];
  if (types === undefined || node === undefined) return null;
  const wire = wireUnder(context.scene, point);
  const ports = portsOf(node, types);
  if (wire === null || ports === undefined) return null;
  // Never into its own input wire, nor into a wire whose consumer feeds the node: that would close a loop.
  if (wire.node === path || upstreamOf(graph, path).has(wire.node)) return null;
  const plan = insertIntoWire({ graph, types, wire, path, ports });
  return plan === null ? null : { ...plan, wire };
}
