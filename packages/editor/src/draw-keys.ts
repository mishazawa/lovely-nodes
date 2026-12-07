import type { InputRef } from "@lovely-nodes/core";
import type { SceneNode, ScenePort, SceneWire } from "./scene.js";

/**
 * What the incremental drawer (`createSceneDrawer`) compares between two
 * scenes to decide what to touch in the SVG. Pure, so the decisions are tested
 * headless; the drawer only applies them.
 */

/** The key a drawn wire is kept under from one draw to the next: its input end, which holds one wire. */
export function wireKey(to: InputRef): string {
  return `${to.node}\n${to.input}`;
}

/** The class attribute of a wire's path. */
export function wireClassName(wire: SceneWire): string {
  const classes = ["ln-wire"];
  if (wire.selected) classes.push("ln-selected");
  if (wire.problem) classes.push("ln-problem");
  if (wire.insert !== null) classes.push(wire.insert === "accepted" ? "ln-insert" : "ln-insert ln-insert-mismatch");
  if (wire.cut) classes.push("ln-cut");
  return classes.join(" ");
}

/** The class attribute of a node's group; `visited` is a node the wire stroke has passed. */
export function nodeClassName(node: SceneNode, visited: boolean): string {
  const classes = ["ln-node"];
  if (visited) classes.push("ln-visited");
  if (node.role !== "node") classes.push(`ln-${node.role}`);
  if (node.selected) classes.push("ln-selected");
  if (node.current) classes.push("ln-current");
  if (node.bypass) classes.push("ln-bypassed");
  if (node.problems.length > 0) classes.push("ln-problem");
  if (node.shape === "dot") classes.push("ln-dot");
  return classes.join(" ");
}

/** The group's transform: the only thing that changes when a node moves. */
export function nodeTransform(node: SceneNode): string {
  return `translate(${node.box.x} ${node.box.y})`;
}

/**
 * Everything drawn inside a node's group, relative to its box: equal keys mean
 * the group's children can stay as they are. Leaves out the class and the
 * position, which the drawer updates on the group itself.
 */
export function nodeContentKey(node: SceneNode): string {
  const { x, y } = node.box;
  const parts: string[] = [
    node.shape,
    node.name,
    node.caption === null ? `type:${node.typeLabel}` : `caption:${node.caption}`,
    node.bypass ? "bypass" : "",
    node.display ? "display" : "",
    node.problems.map((problem) => problem.type).join(","),
  ];
  const multi = node.multiInput;
  if (multi !== null) {
    const { bar, slot } = multi;
    parts.push(`multi:${multi.first},${multi.count},${multi.problem},${bar.x - x},${bar.y - y},${bar.width},${bar.height},${slot.x - x},${slot.y - y}`);
  }
  for (const port of node.inputs) parts.push(`in:${portKey(port, x, y)},${port.required}`);
  for (const port of node.outputs) parts.push(`out:${portKey(port, x, y)}`);
  return parts.join("|");
}

function portKey(port: ScenePort, x: number, y: number): string {
  return `${port.index},${port.x - x},${port.y - y},${port.problem},${port.dimmed},${port.number}`;
}
