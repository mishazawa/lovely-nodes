import type { FlagName, Path } from "@lovely-nodes/core";
import { problemMark } from "./draw-look.js";
import { rectContains, type Point } from "./geometry.js";
import { hitTest } from "./hit-test.js";
import type { HitRegion, Scene, SceneNode } from "./scene.js";

/**
 * What the pointer is over, for the drawer's hover highlight: the topmost hit
 * region under it (a node, a flag, a port, a multi-input bar, a part of a box
 * or note), or null. The view keeps it as raw input, never in the editor state.
 */
export type Hover = HitRegion | null;

export function hoverAt(scene: Scene, point: Point): Hover {
  return hitTest(scene, point);
}

/** Equal keys draw the same highlight, so a pointer move that keeps it needs no redraw. */
export function hoverKey(hover: Hover): string {
  if (hover === null) return "";
  switch (hover.kind) {
    case "wire":
      return `wire ${hover.to.node} ${hover.to.input}`;
    case "node":
      return `node ${hover.path}`;
    case "flag":
      return `flag ${hover.path} ${hover.flag}`;
    case "multi-input":
      return `multi ${hover.path}`;
    case "input":
      return `input ${hover.path} ${hover.input}`;
    case "output":
      return `output ${hover.path} ${hover.output}`;
    case "item":
      return `item ${hover.item.type} ${hover.item.id} ${hover.part}`;
  }
}

/** The node whose body lights up: the one under the pointer, or whose flag, port or bar is. */
export function hoveredNode(hover: Hover): Path | null {
  if (hover === null || hover.kind === "wire" || hover.kind === "item") return null;
  return hover.path;
}

/** What a click on each flag strip does, its tooltip. */
export const FLAG_TOOLTIPS: { readonly [flag in FlagName]: string } = {
  display: "Display: click to show this node",
  bypass: "Bypass: click to toggle",
  template: "Template: click to move it here, Shift+click to add",
  lock: "Lock: click to toggle",
};

/**
 * The tooltip at `point` (network space), or null: what a flag does
 * (`FLAG_TOOLTIPS`, none when `options.flags` is false), a port's
 * number (`input 1 (required)`, `output 0`), a multi-input bar's wires, each
 * after the port's label when it has one (`Main (input 0, required)`) and
 * followed by its help on the next line, and the
 * problems of a node over its problem mark or of a dot over its circle (the
 * kind of each, and the message of one the host supplied).
 */
export function tooltipAt(scene: Scene, point: Point, options: { readonly flags: boolean } = { flags: true }): string | null {
  const hit = hitTest(scene, point);
  if (hit === null || hit.kind === "wire" || hit.kind === "item") return null;
  const node = scene.nodes.find((candidate) => candidate.path === hit.path);
  if (node === undefined) return null;
  switch (hit.kind) {
    case "flag":
      return options.flags ? FLAG_TOOLTIPS[hit.flag] : null;
    case "output": {
      const port = node.outputs[hit.output];
      return portTooltip(port?.label ?? null, port?.help ?? null, [`output ${hit.output}`]);
    }
    case "input": {
      const port = node.inputs[hit.input];
      if (port === undefined) return null;
      const where = [`input ${port.number ?? port.index}`];
      if (port.required) where.push("required");
      return portTooltip(port.label, port.help, where);
    }
    case "multi-input": {
      const multi = node.multiInput;
      if (multi === null) return null;
      return portTooltip(multi.label, multi.help, [`inputs ${multi.first}+`, `${multi.count} wired`]);
    }
    case "node":
      return problemTooltip(node, point);
  }
}

/**
 * A port's tooltip from where it is (`input 0`, `required`): without a label
 * `input 0 (required)`, with one `Main (input 0, required)`; its help, if any,
 * on the next line.
 */
function portTooltip(label: string | null, help: string | null, where: readonly string[]): string {
  const [first, ...rest] = where;
  const line = label === null ? `${first}${rest.length === 0 ? "" : ` (${rest.join(", ")})`}` : `${label} (${where.join(", ")})`;
  return help === null ? line : `${line}\n${help}`;
}

function problemTooltip(node: SceneNode, point: Point): string | null {
  if (node.problems.length === 0) return null;
  if (node.shape === "box" && !rectContains(problemMark(node).rect, point)) return null;
  return node.problems.map((problem) => (problem.type === "adapter" ? problem.message : problem.type)).join(", ");
}
