import { DOT_RADIUS, FLAG_WIDTH, NODE_HEIGHT, NODE_WIDTH, PORT_RADIUS } from "./geometry.js";
import { drawBoxesAndNotes } from "./draw-boxes-notes.js";
import { nodeClassName, nodeContentKey, nodeTransform, wireClassName, wireKey } from "./draw-keys.js";
import { visibleArea, visibleItems } from "./scene-cull.js";
import type { ViewportSize } from "./view.js";
import {
  wirePathData,
  type Scene,
  type SceneMultiInput,
  type SceneNode,
  type ScenePort,
  type SceneWire,
} from "./scene.js";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Draws scenes into one `<svg>`, keeping what it drew between calls. */
export type SceneDrawer = {
  /**
   * Makes the svg show `scene`. With a `size` (the svg's, in pixels), only the
   * nodes and wires near the viewport are drawn.
   */
  draw(scene: Scene, size: ViewportSize | null): void;
};

type DrawnNode = { readonly group: SVGElement; readonly content: string; className: string; transform: string };
type DrawnWire = { readonly path: SVGElement; className: string; d: string };

/**
 * The thin, swappable half of the network view (ADR 0007): all decisions are
 * already in the scene. Drawing is incremental: nodes are kept by path and
 * wires by input end, and a draw only sets the attributes that changed (a
 * moved node's transform, its wires' `d`), building or removing elements only
 * for items that appear, change content or go. Boxes and notes are rebuilt only
 * when they change; the drag marks (draft wire, selection box, strokes) on every draw.
 */
export function createSceneDrawer(svg: SVGSVGElement): SceneDrawer {
  const viewport = element(svg, "g", { class: "ln-viewport" });
  const wiresGroup = element(svg, "g", { class: "ln-wires" });
  const nodesGroup = element(svg, "g", { class: "ln-nodes" });
  let items = element(svg, "g", { class: "ln-items" });
  let itemsKey = "";
  let viewportTransform = "";
  let drawnNodes = new Map<string, DrawnNode>();
  let drawnWires = new Map<string, DrawnWire>();
  svg.replaceChildren(viewport);

  function drawNodes(nodes: readonly SceneNode[], visited: ReadonlySet<string>): SVGElement[] {
    const next = new Map<string, DrawnNode>();
    const groups: SVGElement[] = [];
    for (const node of nodes) {
      const className = nodeClassName(node, visited.has(node.path));
      const transform = nodeTransform(node);
      const content = nodeContentKey(node);
      let drawn = drawnNodes.get(node.path);
      if (drawn === undefined || drawn.content !== content) {
        drawn = { group: drawNode(svg, node, className, transform), content, className, transform };
      } else {
        if (drawn.className !== className) {
          drawn.group.setAttribute("class", className);
          drawn.className = className;
        }
        if (drawn.transform !== transform) {
          drawn.group.setAttribute("transform", transform);
          drawn.transform = transform;
        }
      }
      next.set(node.path, drawn);
      groups.push(drawn.group);
    }
    drawnNodes = next;
    return groups;
  }

  function drawWires(wires: readonly SceneWire[]): SVGElement[] {
    const next = new Map<string, DrawnWire>();
    const paths: SVGElement[] = [];
    for (const wire of wires) {
      const key = wireKey(wire.to);
      const className = wireClassName(wire);
      const d = wirePathData(wire);
      let drawn = drawnWires.get(key);
      if (drawn === undefined) {
        const path = element(svg, "path", { class: className, d, "data-to-node": wire.to.node, "data-to-input": String(wire.to.input) });
        drawn = { path, className, d };
      } else {
        if (drawn.className !== className) {
          drawn.path.setAttribute("class", className);
          drawn.className = className;
        }
        if (drawn.d !== d) {
          drawn.path.setAttribute("d", d);
          drawn.d = d;
        }
      }
      next.set(key, drawn);
      paths.push(drawn.path);
    }
    drawnWires = next;
    return paths;
  }

  return {
    draw(scene, size) {
      const { view } = scene;
      const transform = `translate(${view.x} ${view.y}) scale(${view.scale})`;
      if (transform !== viewportTransform) {
        viewport.setAttribute("transform", transform);
        viewportTransform = transform;
      }
      const shown = size === null ? scene : visibleItems(scene.nodes, scene.wires, visibleArea(view, size));

      const nextItemsKey = JSON.stringify([scene.boxes, scene.notes]);
      if (nextItemsKey !== itemsKey) {
        items = drawBoxesAndNotes(svg, scene.boxes, scene.notes);
        itemsKey = nextItemsKey;
      }

      const wireElements = drawWires(shown.wires);
      if (scene.draft !== null) wireElements.push(element(svg, "path", { class: "ln-wire ln-draft", d: wirePathData(scene.draft) }));
      for (const planned of scene.wireStroke?.wires ?? []) {
        wireElements.push(element(svg, "path", { class: "ln-wire ln-planned", d: wirePathData(planned) }));
      }
      placeChildren(wiresGroup, wireElements);
      placeChildren(nodesGroup, drawNodes(shown.nodes, new Set(scene.wireStroke?.visited ?? [])));
      placeChildren(viewport, [items, wiresGroup, nodesGroup, ...dragMarks(svg, scene)]);
    },
  };
}

/** The selection box, the knife stroke and the wire stroke, over the nodes. */
function dragMarks(svg: SVGSVGElement, scene: Scene): SVGElement[] {
  const marks: SVGElement[] = [];
  if (scene.box !== null) {
    const { x, y, width, height } = scene.box;
    marks.push(element(svg, "rect", { class: "ln-select-box", x: String(x), y: String(y), width: String(width), height: String(height) }));
  }
  if (scene.knife !== null) {
    const points = scene.knife.map((point) => `${point.x},${point.y}`).join(" ");
    marks.push(element(svg, "polyline", { class: "ln-knife", points }));
  }
  if (scene.wireStroke !== null) {
    const points = scene.wireStroke.stroke.map((point) => `${point.x},${point.y}`).join(" ");
    marks.push(element(svg, "polyline", { class: "ln-wire-stroke", points }));
  }
  return marks;
}

/**
 * Makes `children` the children of `parent`, in order, moving only elements
 * out of place and removing the rest. Elements already in order cost no DOM write.
 */
function placeChildren(parent: SVGElement, children: readonly SVGElement[]): void {
  let next = parent.firstChild;
  for (const child of children) {
    if (child === next) {
      next = next.nextSibling;
    } else {
      parent.insertBefore(child, next);
    }
  }
  // Everything wanted now sits before `next`: what follows is no longer drawn.
  while (next !== null) {
    const after: ChildNode | null = next.nextSibling;
    next.remove();
    next = after;
  }
}

function drawNode(svg: SVGSVGElement, node: SceneNode, className: string, transform: string): SVGElement {
  const group = element(svg, "g", { class: className, "data-path": node.path, transform });
  if (node.shape === "dot") {
    group.append(drawDotBody(svg, node));
    return group;
  }

  group.append(
    element(svg, "rect", { class: "ln-body", width: String(NODE_WIDTH), height: String(NODE_HEIGHT), rx: "4" }),
    flagRect(svg, "bypass", node.bypass, 0),
    flagRect(svg, "display", node.display, NODE_WIDTH - FLAG_WIDTH),
    nameBeside(svg, node),
  );
  if (node.problems.length > 0) {
    const warn = text(svg, "ln-warn", NODE_WIDTH - FLAG_WIDTH - 14, 19, "!");
    warn.append(titleOf(svg, node.problems.map((problem) => problem.type).join(", ")));
    group.append(warn);
  }
  if (node.multiInput !== null) group.append(...drawMultiInput(svg, node, node.multiInput));
  for (const port of node.inputs) {
    group.append(drawPort(svg, node, port, `input ${port.number ?? port.index}${port.required ? " (required)" : ""}`));
    if (port.number !== null) group.append(portNumber(svg, node, port, port.number));
  }
  for (const port of node.outputs) group.append(drawPort(svg, node, port, `output ${port.index}`));
  return group;
}

/** A dot is only a circle: no name, flags or port marks; its ports are still hit regions. */
function drawDotBody(svg: SVGSVGElement, node: SceneNode): SVGElement {
  const circle = element(svg, "circle", { class: "ln-body", cx: String(DOT_RADIUS), cy: String(DOT_RADIUS), r: String(DOT_RADIUS) });
  if (node.problems.length > 0) circle.append(titleOf(svg, node.problems.map((problem) => problem.type).join(", ")));
  return circle;
}

function flagRect(svg: SVGSVGElement, flag: "bypass" | "display", on: boolean, x: number): SVGElement {
  const rect = element(svg, "rect", {
    class: `ln-flag ln-${flag}${on ? " ln-on" : ""}`,
    x: String(x),
    y: "0",
    width: String(FLAG_WIDTH),
    height: String(NODE_HEIGHT),
    rx: "3",
  });
  rect.append(titleOf(svg, flag));
  return rect;
}

/** The multi-input bar and its free slot, relative to the node group; the wire ends are drawn as ports. */
function drawMultiInput(svg: SVGSVGElement, node: SceneNode, multi: SceneMultiInput): SVGElement[] {
  const bar = element(svg, "rect", {
    class: multi.problem ? "ln-multi ln-problem" : "ln-multi",
    x: String(multi.bar.x - node.box.x),
    y: String(multi.bar.y - node.box.y),
    width: String(multi.bar.width),
    height: String(multi.bar.height),
    rx: String(multi.bar.height / 2),
  });
  bar.append(titleOf(svg, `inputs ${multi.first}+ (${multi.count} wired)`));
  const slot = element(svg, "circle", {
    class: "ln-multi-slot",
    cx: String(multi.slot.x - node.box.x),
    cy: String(multi.slot.y - node.box.y),
    r: String(PORT_RADIUS - 1),
  });
  return [bar, slot];
}

/** Ports are drawn relative to the node group. */
function drawPort(svg: SVGSVGElement, node: SceneNode, port: ScenePort, title: string): SVGElement {
  const classes = ["ln-port"];
  if (port.problem) classes.push("ln-problem");
  if (port.dimmed) classes.push("ln-dimmed");
  const circle = element(svg, "circle", {
    class: classes.join(" "),
    cx: String(port.x - node.box.x),
    cy: String(port.y - node.box.y),
    r: String(PORT_RADIUS),
  });
  circle.append(titleOf(svg, title));
  return circle;
}

/** A subnet input's number, just above its dot. */
function portNumber(svg: SVGSVGElement, node: SceneNode, port: ScenePort, number: number): SVGElement {
  const label = text(svg, port.dimmed ? "ln-port-number ln-dimmed" : "ln-port-number", port.x - node.box.x, port.y - node.box.y - 8, String(number));
  label.setAttribute("text-anchor", "middle");
  return label;
}

/** The name to the right of the box, followed by the dim side note (`asd (vflip)`, `subnet_input1 input 1 ← file1`). */
function nameBeside(svg: SVGSVGElement, node: SceneNode): SVGElement {
  const label = text(svg, "ln-name", NODE_WIDTH + 10, 19, node.name);
  if (node.sideNote !== null) {
    const note = element(svg, "tspan", { class: node.caption === null ? "ln-type" : "ln-type ln-caption", dx: "6" });
    note.textContent = node.sideNote;
    label.append(note);
  }
  return label;
}

function text(svg: SVGSVGElement, className: string, x: number, y: number, content: string): SVGElement {
  const node = element(svg, "text", { class: className, x: String(x), y: String(y) });
  node.textContent = content;
  return node;
}

function titleOf(svg: SVGSVGElement, content: string): SVGElement {
  const title = element(svg, "title", {});
  title.textContent = content;
  return title;
}

function element(svg: SVGSVGElement, name: string, attributes: Record<string, string>): SVGElement {
  const created = svg.ownerDocument.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) created.setAttribute(key, value);
  return created;
}
