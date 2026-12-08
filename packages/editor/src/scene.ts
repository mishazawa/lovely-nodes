import {
  SUBNET_INPUT_TYPE,
  SUBNET_OUTPUT_TYPE,
  getNodeType,
  isDot,
  isExpression,
  isSubnet,
  nameOf,
  parentOf,
  portsOf,
  type FlagName,
  type Graph,
  type GraphNode,
  type InputPort,
  type InputRef,
  type NodeShape,
  type NodePorts,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type ParmValue,
  type Path,
  type Wire,
  wireInto,
  wiresFrom,
  wiresInto,
} from "@lovely-nodes/core";
import type { EditorProblem } from "./adapter-problem.js";
import { nodesIn } from "./auto-layout.js";
import { blockAreas, type SceneBlock } from "./block-areas.js";
import { EMPTY_BOXES_AND_NOTES, type BoxesAndNotes, type NetworkItemRef } from "./boxes-notes.js";
import { barInlet, barOutlet, itemHitRegions, sceneItems, type ItemHit, type SceneBox, type SceneNote } from "./boxes-notes-scene.js";
import {
  DOT_RADIUS,
  FLAG_WIDTH,
  MULTI_BAR_HEIGHT,
  NODE_HEIGHT,
  NODE_WIDTH,
  PORT_HIT_RADIUS,
  WIRE_HIT_WIDTH,
  multiInputLayout,
  multiSlotOffset,
  portOffsetX,
  type Point,
  type Rect,
} from "./geometry.js";
import type { Layout } from "./layout.js";
import type { Appearances } from "./node-appearance.js";
import { isNodeShape } from "./node-shape.js";
import type { View } from "./view.js";

/**
 * What is selected in the current network (docs/editor/selection.md): a set of
 * nodes with one current node (the last clicked, always in the set), or a
 * single wire identified by its input end. The two exclude each other: when
 * `wire` is set, `nodes` is empty. `nodes` keeps selection order, without repeats.
 */
export type Selection = {
  readonly nodes: readonly Path[];
  /** Null exactly when `nodes` is empty. */
  readonly current: Path | null;
  readonly wire: InputRef | null;
};

export const EMPTY_SELECTION: Selection = { nodes: [], current: null, wire: null };

/**
 * A wire being dragged from an output. `detach` is the input end of an existing
 * wire that was picked up; that wire is hidden while the draft is shown.
 */
export type WireDraft = {
  readonly from: OutputRef;
  readonly detach: InputRef | null;
  /** The loose end, under the pointer, in network space. */
  readonly pointer: Point;
};

/**
 * The wire a dragged node would be inserted into on release (drop onto a
 * wire), and whether one of the node's inputs accepts the wire's type.
 */
export type InsertTarget = {
  readonly wire: InputRef;
  readonly accepted: boolean;
};

export type SceneInput = {
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
  readonly layout: Layout;
  readonly view: View;
  readonly selection: Selection;
  /** Usually `validate(graph, types)`, with the host's problems after them (ADR 0024); passed in so callers compute it once per change. */
  readonly problems: readonly EditorProblem[];
  /** The wire being dragged, if any. */
  readonly wireDraft?: WireDraft | null;
  /** The selection box being dragged, in network space, if any. */
  readonly box?: Rect | null;
  /** The wire a dragged node would drop into, if any; drawn highlighted. */
  readonly insertTarget?: InsertTarget | null;
  /** Network boxes and sticky notes (editor data, ADR 0015); none when absent. */
  readonly boxes?: BoxesAndNotes;
  /** The box or note selected in place of nodes, if any. */
  readonly selectedItem?: NetworkItemRef | null;
  /** Node colours and shapes the user picked (editor data, ADR 0033, ADR 0034); none when absent. */
  readonly appearance?: Appearances;
  /** The knife stroke being drawn and the input ends of the wires it has crossed, if any. */
  readonly knife?: KnifeStroke | null;
  /** The wire stroke being drawn, the nodes it has visited and the wires it would make, if any. */
  readonly wireStroke?: WireStroke | null;
};

/** A wire stroke in network space: the nodes visited, in order, and the wires releasing would make. */
export type WireStroke = {
  readonly stroke: readonly Point[];
  readonly visited: readonly Path[];
  readonly wires: readonly Wire[];
};

/** The wire stroke as drawn: its polyline, the visited nodes (highlighted) and the planned wires (dashed). */
export type SceneWireStroke = {
  readonly stroke: readonly Point[];
  readonly visited: readonly Path[];
  /** One curve per planned wire; a wire onto a multi-input ends at its free slot. */
  readonly wires: readonly SceneCurve[];
};

/** A knife stroke in network space and the wires it has crossed so far, by input end. */
export type KnifeStroke = {
  readonly stroke: readonly Point[];
  readonly cut: readonly InputRef[];
};

export type ScenePort = {
  readonly index: number;
  /** Centre of the port dot. */
  readonly x: number;
  readonly y: number;
  readonly connected: boolean;
  /** Inputs only: one of the leading `minInputs`. */
  readonly required: boolean;
  /** Inputs only: empty while required, a type mismatch, or out of range. */
  readonly problem: boolean;
  /** Subnet inputs only: the number drawn by the dot, counted from 1; null elsewhere. */
  readonly number: number | null;
  /** Drawn faint: an unwired subnet input. */
  readonly dimmed: boolean;
  /**
   * The port's `label` and `help` from its node type (a multi-input's wire end
   * carries the multi-input's), for the tooltip; null when it declares none.
   */
  readonly label: string | null;
  readonly help: string | null;
};

/**
 * A multi-input drawn as a wide bar (Houdini's Merge) holding one wire end per
 * wire, in order, plus a free slot where the next wire lands. Its wire ends are
 * the node's `inputs` from `first` on (flat numbering, ADR 0008).
 */
export type SceneMultiInput = {
  /** Flat index of its first wire: the number of fixed inputs. */
  readonly first: number;
  /** How many wires it holds. */
  readonly count: number;
  readonly bar: Rect;
  /** Centre of the free slot after the last wire end. */
  readonly slot: Point;
  /** Fewer wires than the type's `min` (`too-few-inputs`). */
  readonly problem: boolean;
  /** The multi-input's `label` and `help`, for the tooltip; null when it declares none. */
  readonly label: string | null;
  readonly help: string | null;
};

/** What a node is to subnet navigation; the drawer styles each differently. */
export type NodeRole = "node" | "subnet" | "subnet-input" | "subnet-output";

export type SceneNode = {
  readonly path: Path;
  /**
   * `box` for an ordinary node; `dot` for a dot (ADR 0015), drawn as a small circle
   * filling `box`, without name or flags: its flag rects are empty and not hit regions.
   */
  readonly shape: "box" | "dot";
  readonly name: string;
  /** The node type's short name, e.g. `hflip` for `ffmpeg::hflip::v1`. */
  readonly typeLabel: string;
  /**
   * The colour the body is filled with (ADR 0033): the node's own (editor data),
   * else its type's `colour`, else null for the palette's node colour.
   */
  readonly colour: string | null;
  /**
   * The outline the body is drawn with (ADR 0034): the node's own shape (editor
   * data), else its type's `shape`, else `rectangle`. A dot is always a circle.
   */
  readonly outline: NodeShape;
  /** The node type's `icon` id (ADR 0032), drawn inside the box with the host's picture; null without one, and on a dot. */
  readonly icon: string | null;
  readonly role: NodeRole;
  /**
   * Shown beside the node in place of the type label, or null: a `subnet_input`
   * names its input and the outer source feeding it (`input 1 ← file1`), a
   * `subnet_output` its output (`output 1`).
   */
  readonly caption: string | null;
  /**
   * The dim text after the name beside the node, or null: the caption when there
   * is one, else the type label in brackets when the name does not already say
   * the type (`asd (vflip)`; `vflip6` needs none).
   */
  readonly sideNote: string | null;
  readonly box: Rect;
  /** The flag strips: bypass and lock on the left edge, template and display on the right. Empty on a dot. */
  readonly bypassFlag: Rect;
  readonly lockFlag: Rect;
  readonly templateFlag: Rect;
  readonly displayFlag: Rect;
  readonly bypass: boolean;
  readonly display: boolean;
  /** Template and lock are marks the host gives meaning to; the box only shows them. */
  readonly template: boolean;
  readonly lock: boolean;
  readonly selected: boolean;
  /** The selection's current node (also `selected`). */
  readonly current: boolean;
  readonly problems: readonly EditorProblem[];
  /** Indexed by flat input index: the fixed inputs, then the multi-input's wire ends. */
  readonly inputs: readonly ScenePort[];
  readonly outputs: readonly ScenePort[];
  /** Null unless the node type declares a multi-input. */
  readonly multiInput: SceneMultiInput | null;
};

/** A cubic Bézier running down from `start` to `end`. */
export type SceneCurve = {
  readonly start: Point;
  readonly control1: Point;
  readonly control2: Point;
  readonly end: Point;
};

/** A wire from an output dot down to an input dot. */
export type SceneWire = SceneCurve & {
  readonly from: OutputRef;
  readonly to: InputRef;
  readonly selected: boolean;
  readonly problem: boolean;
  /**
   * The target of a node dropped onto a wire: drawn thicker in the accent
   * colour (`accepted`), or in the problem colour when no input of the node
   * accepts the wire's type (`mismatch`). Null for every other wire.
   */
  readonly insert: "accepted" | "mismatch" | null;
  /** Crossed by the knife stroke being drawn: releasing cuts it. */
  readonly cut: boolean;
};

/** Where a pointer can land, topmost last. Interactions (#23) hit-test these. */
export type HitRegion =
  | { readonly kind: "wire"; readonly to: InputRef; readonly points: readonly Point[]; readonly width: number }
  | { readonly kind: "node"; readonly path: Path; readonly rect: Rect }
  | { readonly kind: "flag"; readonly path: Path; readonly flag: FlagName; readonly rect: Rect }
  /** A multi-input bar; `append` is the flat index the next wire gets. */
  | { readonly kind: "multi-input"; readonly path: Path; readonly append: number; readonly rect: Rect }
  | { readonly kind: "input"; readonly path: Path; readonly input: number; readonly centre: Point; readonly radius: number }
  | { readonly kind: "output"; readonly path: Path; readonly output: number; readonly centre: Point; readonly radius: number }
  /** A part of a network box or sticky note; these lie under everything else. */
  | ItemHit;

export type Scene = {
  /** The view's translate + scale; everything else is in network space. */
  readonly view: View;
  readonly nodes: readonly SceneNode[];
  readonly wires: readonly SceneWire[];
  /** Network boxes of the network, drawn under everything. */
  readonly boxes: readonly SceneBox[];
  /** Sticky notes not hidden in a collapsed box, drawn over boxes and under wires. */
  readonly notes: readonly SceneNote[];
  /**
   * The areas of the network's blocks (ADR 0030), drawn over boxes and under
   * notes, wires and nodes; recomputed each scene (`blockAreas`), never hit regions.
   */
  readonly blocks: readonly SceneBlock[];
  readonly hits: readonly HitRegion[];
  /** Bounding box of the drawn nodes, boxes and notes, for framing; null when there are none. */
  readonly bounds: Rect | null;
  /** The dragged wire from its output dot to the pointer; never a hit region. */
  readonly draft: SceneCurve | null;
  /** The selection box being dragged; never a hit region. */
  readonly box: Rect | null;
  /** The knife stroke being drawn, a polyline; never a hit region. */
  readonly knife: readonly Point[] | null;
  /** The wire stroke being drawn; never a hit region. */
  readonly wireStroke: SceneWireStroke | null;
};

/** Points sampled along each wire curve for hit-testing. */
const WIRE_SAMPLES = 16;

/**
 * The scene built just before and the input it was built from. `scene` takes
 * from it the pieces whose inputs did not change (docs/editor/network-view.md,
 * "Rendering"; ADR 0022), so a drag step costs what moved. The result is equal
 * to a scene built from scratch.
 */
export type PreviousScene = {
  readonly input: SceneInput;
  readonly scene: Scene;
};

/**
 * Computes everything the drawer needs for the network `view.network`. Pure.
 * Nodes come in network order, then the selected ones, the current node last
 * (drawn on top and hit first).
 * Nodes without a layout position are left out (run `autoLayout` first), and so
 * are wires touching them. Nodes in a collapsed box are hidden; a wire to or
 * from one runs to the box's bar instead, and a wire between two nodes of the
 * same collapsed box is not drawn.
 *
 * With `previous`, a node whose inputs are unchanged (its graph node, position,
 * selection marks, problems and the wires into and out of it) is taken from the
 * previous scene as is, and a wire between two such nodes keeps its curve and
 * hit-region points; the result equals the scene built without `previous`.
 */
export function scene(input: SceneInput, previous: PreviousScene | null = null): Scene {
  const { graph, types, layout, view, selection, problems } = input;
  const wireDraft = input.wireDraft ?? null;
  const insertTarget = input.insertTarget ?? null;
  const knife = input.knife ?? null;
  const problemsByPath = groupProblems(problems);
  const selected = new Set(selection.nodes);
  const items = sceneItems(input.boxes ?? EMPTY_BOXES_AND_NOTES, view.network, input.selectedItem ?? null);
  const reuse = reuseFrom(input, previous);
  const appearance = input.appearance ?? {};

  const nodes: SceneNode[] = [];
  const byPath = new Map<Path, SceneNode>();
  for (const path of nodesIn(graph, view.network)) {
    const position = layout[path];
    if (position === undefined || items.hidden.has(path)) continue;
    const marks = { selected: selected.has(path), current: selection.current === path };
    const nodeProblems = problemsByPath.get(path) ?? [];
    const looks: NodeLooks = { colour: nodeColour(graph, types, appearance, path), outline: nodeOutline(graph, types, appearance, path) };
    const built =
      (reuse === null ? undefined : reusedNode(reuse, graph, path, position, marks, nodeProblems, looks)) ??
      sceneNode(graph, types, path, position, marks, nodeProblems, looks);
    nodes.push(built);
    byPath.set(path, built);
  }
  raiseSelected(nodes);

  const previousWires = reuse === null ? null : reusableWires(reuse, byPath);
  const wires: SceneWire[] = [];
  /** The hit-region points of each wire in `wires`, sampled or reused. */
  const wirePoints: (readonly Point[])[] = [];
  for (const wire of graph.wires) {
    const fromBox = items.hidden.get(wire.from.node);
    const toBox = items.hidden.get(wire.to.node);
    if (fromBox !== undefined && fromBox === toBox) continue;
    if (wireDraft !== null && wireDraft.detach !== null && sameInput(wireDraft.detach, wire.to)) continue;
    const start = fromBox !== undefined ? barOutlet(fromBox) : byPath.get(wire.from.node)?.outputs[wire.from.output];
    const end = toBox !== undefined ? barInlet(toBox) : byPath.get(wire.to.node)?.inputs[wire.to.input];
    if (start === undefined || end === undefined) continue;
    const state: WireMarks = {
      selected: selection.wire !== null && sameInput(selection.wire, wire.to),
      problem: hasMismatch(problemsByPath.get(wire.to.node) ?? [], wire.to.input),
      insert: insertTarget !== null && sameInput(insertTarget.wire, wire.to) ? (insertTarget.accepted ? "accepted" : "mismatch") : null,
      cut: knife !== null && knife.cut.some((to) => sameInput(to, wire.to)),
    };
    // Both ends are ports of reused nodes: the same objects as before, so the same curve.
    const kept = previousWires?.get(end);
    if (kept !== undefined && kept.start === start) {
      wires.push(sameWireMarks(kept.wire, state) ? kept.wire : { ...kept.wire, ...state });
      wirePoints.push(kept.points);
      continue;
    }
    const built = sceneWire(wire.from, wire.to, start, end, state);
    wires.push(built);
    wirePoints.push(sampleWire(built));
  }

  return {
    view,
    nodes,
    wires,
    boxes: items.boxes,
    notes: items.notes,
    blocks: blockAreas(graph, types, view.network, (path) => byPath.get(path)?.box, (path) => nodeColour(graph, types, appearance, path)),
    hits: [...itemHitRegions(items), ...hitRegions(nodes, wires, wirePoints, reuse)],
    bounds: boundsOf([...nodes.map((node) => node.box), ...items.boxes.map((box) => box.rect), ...items.notes.map((note) => note.rect)]),
    draft: draftCurve(byPath, wireDraft),
    box: input.box ?? null,
    knife: knife === null ? null : knife.stroke,
    wireStroke: sceneWireStroke(byPath, input.wireStroke ?? null),
  };
}

/** What `scene` reads from the previous scene, when it can reuse any of it. */
type Reuse = {
  readonly graph: Graph;
  readonly layout: Layout;
  readonly scene: Scene;
  /** The previous scene's nodes by path. */
  readonly nodes: ReadonlyMap<Path, SceneNode>;
  /** The graph's wires are the previous array, so no node's wires changed. */
  readonly sameWires: boolean;
  /** Where the previous scene's wire hit regions start in its `hits` (one per wire, in order). */
  readonly wireHitsAt: number;
  /** Where each previous node's hit regions start in the previous `hits`. */
  readonly nodeHitsAt: ReadonlyMap<SceneNode, number>;
};

/**
 * The previous scene when its nodes can be compared one by one: the same
 * network, node types and enclosing node (a node's role depends on it); null
 * otherwise, and everything is built afresh.
 */
function reuseFrom(input: SceneInput, previous: PreviousScene | null): Reuse | null {
  if (previous === null) return null;
  const before = previous.input;
  const network = input.view.network;
  if (before.types !== input.types || before.view.network !== network) return null;
  if (before.graph.nodes[network] !== input.graph.nodes[network]) return null;
  const nodes = new Map<Path, SceneNode>();
  // Hit regions are item hits, then one per wire, then each node's (`hitRegions`), so offsets follow from counts.
  const { hits, wires } = previous.scene;
  let nodeHits = 0;
  for (const node of previous.scene.nodes) {
    nodes.set(node.path, node);
    nodeHits += nodeHitCount(node);
  }
  const wireHitsAt = hits.length - nodeHits - wires.length;
  if (wireHitsAt < 0 || (wires.length > 0 && hits[wireHitsAt]?.kind !== "wire")) return null;
  const nodeHitsAt = new Map<SceneNode, number>();
  let at = wireHitsAt + wires.length;
  for (const node of previous.scene.nodes) {
    nodeHitsAt.set(node, at);
    at += nodeHitCount(node);
  }
  return {
    graph: before.graph,
    layout: before.layout,
    scene: previous.scene,
    nodes,
    sameWires: before.graph.wires === input.graph.wires,
    wireHitsAt,
    nodeHitsAt,
  };
}

/**
 * The previous scene's node at `path` when everything it was built from is the
 * same: the graph node object, the position, the selection marks, the problems
 * and the wires into and out of it. A `subnet_input` also names what feeds its
 * subnet from outside, so it is kept only while no wire changed at all.
 */
function reusedNode(
  reuse: Reuse,
  graph: Graph,
  path: Path,
  position: Point,
  marks: SelectionMarks,
  problems: readonly EditorProblem[],
  looks: NodeLooks,
): SceneNode | undefined {
  const old = reuse.nodes.get(path);
  if (old === undefined || reuse.graph.nodes[path] !== graph.nodes[path]) return undefined;
  if (old.colour !== looks.colour || old.outline !== looks.outline) return undefined;
  const was = reuse.layout[path];
  if (was === undefined || was.x !== position.x || was.y !== position.y) return undefined;
  if (old.selected !== marks.selected || old.current !== marks.current) return undefined;
  if (!samePlainData(old.problems, problems)) return undefined;
  if (!reuse.sameWires) {
    if (old.role === "subnet-input") return undefined;
    if (!sameWireList(wiresInto(reuse.graph.wires, path), wiresInto(graph.wires, path))) return undefined;
    if (!sameWireList(wiresFrom(reuse.graph.wires, path), wiresFrom(graph.wires, path))) return undefined;
  }
  return old;
}

/** A previous wire whose both ends were ports of nodes reused in this scene, with its hit-region points. */
type KeptWire = { readonly wire: SceneWire; readonly start: ScenePort; readonly points: readonly Point[] };

/**
 * The previous scene's wires that ran between ports of nodes this scene
 * reused, keyed by their input port object; a wire ending on a collapsed
 * box's bar is not among them.
 */
function reusableWires(reuse: Reuse, byPath: ReadonlyMap<Path, SceneNode>): Map<Point, KeptWire> {
  const kept = new Map<Point, KeptWire>();
  const { hits } = reuse.scene;
  reuse.scene.wires.forEach((wire, index) => {
    const toNode = reuse.nodes.get(wire.to.node);
    const fromNode = reuse.nodes.get(wire.from.node);
    if (toNode === undefined || fromNode === undefined) return;
    if (byPath.get(wire.to.node) !== toNode || byPath.get(wire.from.node) !== fromNode) return;
    const end = toNode.inputs[wire.to.input];
    const start = fromNode.outputs[wire.from.output];
    const hit = hits[reuse.wireHitsAt + index];
    if (end === undefined || start === undefined || hit?.kind !== "wire") return;
    if (end.x !== wire.end.x || end.y !== wire.end.y || start.x !== wire.start.x || start.y !== wire.start.y) return;
    kept.set(end, { wire, start, points: hit.points });
  });
  return kept;
}

function sameWireList(a: readonly Wire[], b: readonly Wire[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) {
    const x = a[index];
    const y = b[index];
    if (x === y) continue;
    if (x === undefined || y === undefined) return false;
    if (x.from.node !== y.from.node || x.from.output !== y.from.output || x.to.node !== y.to.node || x.to.input !== y.to.input) return false;
  }
  return true;
}

/** Equality of plain data (problems): primitives, arrays and objects compared field by field. */
function samePlainData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  for (const key of aKeys) {
    if (!Object.hasOwn(b, key)) return false;
    if (!samePlainData((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])) return false;
  }
  return true;
}

/**
 * Moves the selected nodes after the others and the current node last, keeping
 * their order otherwise: later nodes are drawn on top and hit first, so the
 * node being worked on lies over any node under it.
 */
function raiseSelected(nodes: SceneNode[]): void {
  const rank = (node: SceneNode): number => (node.current ? 2 : node.selected ? 1 : 0);
  nodes.sort((a, b) => rank(a) - rank(b));
}

function sceneWireStroke(byPath: ReadonlyMap<Path, SceneNode>, stroke: WireStroke | null): SceneWireStroke | null {
  if (stroke === null) return null;
  const wires: SceneCurve[] = [];
  for (const wire of stroke.wires) {
    const start = byPath.get(wire.from.node)?.outputs[wire.from.output];
    const target = byPath.get(wire.to.node);
    const multi = target?.multiInput ?? null;
    const end = target?.inputs[wire.to.input] ?? (multi !== null && wire.to.input >= multi.first ? multi.slot : undefined);
    if (start !== undefined && end !== undefined) wires.push(curve(start, end));
  }
  return { stroke: stroke.stroke, visited: stroke.visited, wires };
}

function draftCurve(byPath: ReadonlyMap<Path, SceneNode>, draft: WireDraft | null): SceneCurve | null {
  if (draft === null) return null;
  const port = byPath.get(draft.from.node)?.outputs[draft.from.output];
  if (port === undefined) return null;
  return curve(port, draft.pointer);
}

function sceneNode(
  graph: Graph,
  types: NodeTypeRegistry,
  path: Path,
  position: Point,
  marks: SelectionMarks,
  problems: readonly EditorProblem[],
  looks: NodeLooks,
): SceneNode {
  const node = graph.nodes[path];
  if (node === undefined) throw new Error(`scene: no node ${path}`);
  if (isDot(node)) return dotNode(graph, path, position, marks, problems, looks.colour);
  const ports = portsOf(node, types);
  const counts = portCounts(graph, ports, path);
  const box: Rect = { x: position.x, y: position.y, width: NODE_WIDTH, height: NODE_HEIGHT };

  const role = roleOf(graph, path);
  const multi = counts.multi;
  const top = multi === null ? null : multiInputLayout(multi.first);
  const inputs: ScenePort[] = [];
  for (let index = 0; index < counts.inputs; index++) {
    let x = box.x + portOffsetX(index, counts.inputs);
    if (multi !== null && top !== null) {
      x = box.x + (index < multi.first ? top.fixedX(index) : top.barX + multiSlotOffset(index - multi.first, multi.count, top.barWidth));
    }
    const connected = wireInto(graph.wires, { node: path, input: index }) !== undefined;
    inputs.push({
      index,
      x,
      y: box.y,
      connected,
      required: index < counts.minInputs,
      problem: problems.some((problem) => isInputProblem(problem, index)),
      number: role === "subnet" ? index + 1 : null,
      dimmed: role === "subnet" && !connected,
      ...portText(inputPortAt(ports, index)),
    });
  }
  let multiInput: SceneMultiInput | null = null;
  if (multi !== null && top !== null) {
    multiInput = {
      first: multi.first,
      count: multi.count,
      bar: { x: box.x + top.barX, y: box.y - MULTI_BAR_HEIGHT / 2, width: top.barWidth, height: MULTI_BAR_HEIGHT },
      slot: { x: box.x + top.barX + multiSlotOffset(multi.count, multi.count, top.barWidth), y: box.y },
      problem: problems.some((problem) => problem.type === "too-few-inputs"),
      ...portText(ports?.multiInput),
    };
  }
  const wiredOutputs = wiredOutputsOf(graph, path);
  const outputs: ScenePort[] = [];
  for (let index = 0; index < counts.outputs; index++) {
    outputs.push({
      index,
      x: box.x + portOffsetX(index, counts.outputs),
      y: box.y + NODE_HEIGHT,
      connected: wiredOutputs.has(index),
      required: false,
      problem: problems.some((problem) => problem.type === "port-out-of-range" && problem.port === "output" && problem.index === index),
      number: null,
      dimmed: false,
      ...portText(ports?.outputs[index]),
    });
  }

  return {
    path,
    shape: "box",
    name: nameOf(path),
    typeLabel: shortTypeName(node.type),
    colour: looks.colour,
    outline: looks.outline,
    icon: getNodeType(types, node.type)?.icon ?? null,
    role,
    caption: captionOf(graph, path, role),
    sideNote: sideNoteOf(nameOf(path), shortTypeName(node.type), captionOf(graph, path, role)),
    box,
    bypassFlag: flagStrip(box, 0),
    lockFlag: flagStrip(box, FLAG_WIDTH),
    templateFlag: flagStrip(box, NODE_WIDTH - 2 * FLAG_WIDTH),
    displayFlag: flagStrip(box, NODE_WIDTH - FLAG_WIDTH),
    bypass: node.flags.bypass === true,
    display: node.flags.display === true,
    template: node.flags.template === true,
    lock: node.flags.lock === true,
    selected: marks.selected,
    current: marks.current,
    problems,
    inputs,
    outputs,
    multiInput,
  };
}

/** The colour a node is drawn in (ADR 0033): its own, else its type's, else null. */
export function nodeColour(graph: Graph, types: NodeTypeRegistry, appearance: Appearances, path: Path): string | null {
  const own = appearance[path]?.colour;
  if (own !== undefined) return own;
  const node = graph.nodes[path];
  return (node === undefined ? undefined : getNodeType(types, node.type)?.colour) ?? null;
}

/** The outline a node is drawn with (ADR 0034): its own shape, else its type's, else `rectangle`. */
export function nodeOutline(graph: Graph, types: NodeTypeRegistry, appearance: Appearances, path: Path): NodeShape {
  const own = appearance[path]?.shape;
  if (own !== undefined) return own;
  const node = graph.nodes[path];
  const typed = node === undefined ? undefined : getNodeType(types, node.type)?.shape;
  return isNodeShape(typed) ? typed : "rectangle";
}

/** What the user and the node type decide about how a node looks. */
type NodeLooks = { readonly colour: string | null; readonly outline: NodeShape };

/** A boundary node counts as one only inside a subnet; at the root it is an ordinary (problem) node. */
function roleOf(graph: Graph, path: Path): NodeRole {
  const node = graph.nodes[path];
  if (isSubnet(node)) return "subnet";
  if (!isSubnet(graph.nodes[parentOf(path)])) return "node";
  if (node?.type === SUBNET_INPUT_TYPE) return "subnet-input";
  if (node?.type === SUBNET_OUTPUT_TYPE) return "subnet-output";
  return "node";
}

/**
 * `input N ← source` for a `subnet_input`: the subnet input it stands for and
 * what feeds that input outside (`(not connected)` when nothing does);
 * `output N` for a `subnet_output`.
 */
function captionOf(graph: Graph, path: Path, role: NodeRole): string | null {
  const parms = graph.nodes[path]?.parms ?? {};
  if (role === "subnet-output") return `output ${parmText(parms["output"])}`;
  if (role !== "subnet-input") return null;
  const number = parms["input"];
  const subnet = parentOf(path);
  const wire =
    typeof number === "number" ? wireInto(graph.wires, { node: subnet, input: number - 1 }) : undefined;
  return `input ${parmText(number)} ← ${wire === undefined ? "(not connected)" : outputName(wire.from)}`;
}

/** A parm value as a caption shows it; an expression by its text. */
function parmText(value: ParmValue | undefined): string {
  return isExpression(value) ? value.expr : String(value);
}

/** What is drawn above the name beside a node: the caption, else the type's short name unless the name contains it. */
export function sideNoteOf(name: string, typeLabel: string, caption: string | null): string | null {
  if (caption !== null) return caption;
  if (typeLabel === "" || name.toLowerCase().includes(typeLabel.toLowerCase())) return null;
  return typeLabel;
}

/** `file1`, or `file1 (output 1)` for any output but the first, as the Parameter panel names sources. */
function outputName(ref: OutputRef): string {
  return ref.output === 0 ? nameOf(ref.node) : `${nameOf(ref.node)} (output ${ref.output})`;
}

/** A full-height flag strip `offset` from the left edge of `box`. */
function flagStrip(box: Rect, offset: number): Rect {
  return { x: box.x + offset, y: box.y, width: FLAG_WIDTH, height: NODE_HEIGHT };
}

/**
 * A dot: a circle of `DOT_RADIUS` centred in the slot a node box would take at
 * `position`, so layout and the Tab menu place it like any node. Input 0 on top,
 * output 0 at the bottom; no flags, never bypassed or displayed.
 */
function dotNode(
  graph: Graph,
  path: Path,
  position: Point,
  marks: SelectionMarks,
  problems: readonly EditorProblem[],
  colour: string | null,
): SceneNode {
  const centre = { x: position.x + NODE_WIDTH / 2, y: position.y + NODE_HEIGHT / 2 };
  const box: Rect = { x: centre.x - DOT_RADIUS, y: centre.y - DOT_RADIUS, width: 2 * DOT_RADIUS, height: 2 * DOT_RADIUS };
  const noFlag: Rect = { x: box.x, y: box.y, width: 0, height: 0 };
  const node = graph.nodes[path];
  return {
    path,
    shape: "dot",
    name: nameOf(path),
    typeLabel: node === undefined ? "" : shortTypeName(node.type),
    colour,
    outline: "rectangle",
    icon: null,
    role: "node",
    caption: null,
    sideNote: null,
    box,
    bypassFlag: noFlag,
    lockFlag: noFlag,
    templateFlag: noFlag,
    displayFlag: noFlag,
    bypass: false,
    display: false,
    template: false,
    lock: false,
    selected: marks.selected,
    current: marks.current,
    problems,
    inputs: [
      {
        index: 0,
        x: centre.x,
        y: box.y,
        connected: wireInto(graph.wires, { node: path, input: 0 }) !== undefined,
        required: false,
        problem: problems.some((problem) => isInputProblem(problem, 0)),
        number: null,
        dimmed: false,
        label: null,
        help: null,
      },
    ],
    outputs: [
      {
        index: 0,
        x: centre.x,
        y: box.y + box.height,
        connected: wiredOutputsOf(graph, path).has(0),
        required: false,
        problem: false,
        number: null,
        dimmed: false,
        label: null,
        help: null,
      },
    ],
    multiInput: null,
  };
}

/** Whether a node is in the selection and is its current node. */
type SelectionMarks = { readonly selected: boolean; readonly current: boolean };

/** The output indices of `path` that have at least one wire. */
function wiredOutputsOf(graph: Graph, path: Path): Set<number> {
  const wired = new Set<number>();
  for (const wire of wiresFrom(graph.wires, path)) wired.add(wire.from.output);
  return wired;
}

type PortCounts = {
  readonly inputs: number;
  readonly outputs: number;
  readonly minInputs: number;
  /** Where the multi-input starts and how many wire ends it shows; null without one. */
  readonly multi: { readonly first: number; readonly count: number } | null;
};

/**
 * Port counts from the node's ports, widened to cover every wired port so wires
 * to an unknown type or an out-of-range port still have an end to draw. A
 * multi-input shows one end per index up to its highest wired one.
 */
function portCounts(graph: Graph, ports: NodePorts | undefined, path: Path): PortCounts {
  let inputs = ports?.inputs.length ?? 0;
  let outputs = ports?.outputs.length ?? 0;
  for (const wire of wiresInto(graph.wires, path)) inputs = Math.max(inputs, wire.to.input + 1);
  for (const wire of wiresFrom(graph.wires, path)) outputs = Math.max(outputs, wire.from.output + 1);
  const minInputs = ports === undefined ? 0 : (ports.minInputs ?? ports.inputs.length);
  let multi: PortCounts["multi"] = null;
  if (ports?.multiInput !== undefined) {
    const first = ports.inputs.length;
    multi = { first, count: inputs - first };
  }
  return { inputs, outputs, minInputs, multi };
}

/**
 * The declared port at flat input `index`: a fixed input, else the multi-input
 * whose wire end it is; undefined past both (a wire to an out-of-range input).
 */
function inputPortAt(ports: NodePorts | undefined, index: number): InputPort | undefined {
  if (ports === undefined) return undefined;
  if (index < ports.inputs.length) return ports.inputs[index];
  return ports.multiInput;
}

/** A port's label and help for the scene, null where it declares none. */
function portText(port: { readonly label?: string; readonly help?: string } | undefined): { label: string | null; help: string | null } {
  return { label: port?.label ?? null, help: port?.help ?? null };
}

/** Vertical pull of the curve's control points; never flatter than 30 units. */
function wireBend(start: Point, end: Point): number {
  return Math.max(30, Math.abs(end.y - start.y) / 2);
}

/** How a wire is marked, apart from its curve. */
type WireMarks = { readonly selected: boolean; readonly problem: boolean; readonly insert: SceneWire["insert"]; readonly cut: boolean };

function sameWireMarks(wire: SceneWire, marks: WireMarks): boolean {
  return wire.selected === marks.selected && wire.problem === marks.problem && wire.insert === marks.insert && wire.cut === marks.cut;
}

function sceneWire(from: OutputRef, to: InputRef, start: Point, end: Point, state: WireMarks): SceneWire {
  return { from, to, ...curve(start, end), ...state };
}

function curve(start: Point, end: Point): SceneCurve {
  const bend = wireBend(start, end);
  return {
    start: { x: start.x, y: start.y },
    control1: { x: start.x, y: start.y + bend },
    control2: { x: end.x, y: end.y - bend },
    end: { x: end.x, y: end.y },
  };
}

export function sampleWire(wire: SceneCurve, samples: number = WIRE_SAMPLES): Point[] {
  const points: Point[] = [];
  for (let step = 0; step <= samples; step++) points.push(bezierPoint(wire, step / samples));
  return points;
}

function bezierPoint(wire: SceneCurve, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * wire.start.x + b * wire.control1.x + c * wire.control2.x + d * wire.end.x,
    y: a * wire.start.y + b * wire.control1.y + c * wire.control2.y + d * wire.end.y,
  };
}

/** How many hit regions `hitRegions` gives a node. */
function nodeHitCount(node: SceneNode): number {
  return 1 + (node.shape === "box" ? 4 : 0) + (node.multiInput === null ? 0 : 1) + node.inputs.length + node.outputs.length;
}

/**
 * Wires underneath, then each node's body, flags (none on a dot), multi-input
 * bar and ports on top. `wirePoints` holds each wire's sampled curve; a node
 * reused from the previous scene keeps its hit regions.
 */
function hitRegions(
  nodes: readonly SceneNode[],
  wires: readonly SceneWire[],
  wirePoints: readonly (readonly Point[])[],
  reuse: Reuse | null,
): HitRegion[] {
  const hits: HitRegion[] = [];
  wires.forEach((wire, index) => {
    hits.push({ kind: "wire", to: wire.to, points: wirePoints[index] ?? sampleWire(wire), width: WIRE_HIT_WIDTH });
  });
  for (const node of nodes) {
    const at = reuse?.nodeHitsAt.get(node);
    if (reuse !== null && at !== undefined) {
      const count = nodeHitCount(node);
      for (let index = at; index < at + count; index++) {
        const hit = reuse.scene.hits[index];
        if (hit !== undefined) hits.push(hit);
      }
      continue;
    }
    hits.push({ kind: "node", path: node.path, rect: node.box });
    if (node.shape === "box") {
      hits.push({ kind: "flag", path: node.path, flag: "bypass", rect: node.bypassFlag });
      hits.push({ kind: "flag", path: node.path, flag: "lock", rect: node.lockFlag });
      hits.push({ kind: "flag", path: node.path, flag: "template", rect: node.templateFlag });
      hits.push({ kind: "flag", path: node.path, flag: "display", rect: node.displayFlag });
    }
    const multi = node.multiInput;
    if (multi !== null) {
      const rect = { x: multi.bar.x, y: node.box.y - PORT_HIT_RADIUS, width: multi.bar.width, height: 2 * PORT_HIT_RADIUS };
      hits.push({ kind: "multi-input", path: node.path, append: multi.first + multi.count, rect });
    }
    for (const port of node.inputs) {
      hits.push({ kind: "input", path: node.path, input: port.index, centre: { x: port.x, y: port.y }, radius: PORT_HIT_RADIUS });
    }
    for (const port of node.outputs) {
      hits.push({ kind: "output", path: node.path, output: port.index, centre: { x: port.x, y: port.y }, radius: PORT_HIT_RADIUS });
    }
  }
  return hits;
}

function boundsOf(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function groupProblems(problems: readonly EditorProblem[]): Map<Path, EditorProblem[]> {
  const grouped = new Map<Path, EditorProblem[]>();
  for (const problem of problems) {
    const list = grouped.get(problem.path);
    if (list === undefined) grouped.set(problem.path, [problem]);
    else list.push(problem);
  }
  return grouped;
}

function isInputProblem(problem: EditorProblem, input: number): boolean {
  if (problem.type === "empty-input" || problem.type === "port-type-mismatch") return problem.input === input;
  if (problem.type === "port-out-of-range") return problem.port === "input" && problem.index === input;
  return false;
}

function hasMismatch(problems: readonly EditorProblem[], input: number): boolean {
  return problems.some((problem) => problem.type === "port-type-mismatch" && problem.input === input);
}

function sameInput(a: InputRef, b: InputRef): boolean {
  return a.node === b.node && a.input === b.input;
}

/** `ffmpeg::hflip::v1` → `hflip`; anything else is shown whole. */
export function shortTypeName(ref: NodeTypeRef): string {
  const parts = ref.split("::");
  return parts.length === 3 && parts[1] !== undefined && parts[1] !== "" ? parts[1] : ref;
}
