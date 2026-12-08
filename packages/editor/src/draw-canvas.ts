import type { Path } from "@lovely-nodes/core";
import type { SceneBox, SceneNote } from "./boxes-notes-scene.js";
import type { NetworkItemRef } from "./boxes-notes.js";
import { BLOCK_RADIUS, type SceneBlock } from "./block-areas.js";
import { backingSize, canvasTransform } from "./canvas-size.js";
import {
  DRAFT_LOOK,
  PLANNED_LOOK,
  NAME_FONT_SIZE,
  SIDE_NOTE_FONT_SIZE,
  bodyLook,
  boxLabel,
  collapseMark,
  iconRect,
  lookKey,
  nameAt,
  sideNoteAt,
  noteText,
  portNumberAt,
  problemColour,
  problemMark,
  resizeMark,
  showsText,
  wireLook,
  type BodyLook,
  type WireLook,
} from "./draw-look.js";
import type { NetworkPalette, PaletteColour } from "./draw-palette.js";
import { drawRuns } from "./draw-runs.js";
import { DOT_RADIUS, PORT_RADIUS, type Point, type Rect } from "./geometry.js";
import { shapeOutline, type ShapeOutline } from "./node-shape.js";
import { rectsMeet, visibleArea, visibleItems } from "./scene-cull.js";
import type { Scene, SceneCurve, SceneNode, ScenePort } from "./scene.js";
import { hoveredNode, type Hover } from "./view-hover.js";
import type { ViewportSize } from "./view.js";

/** What a frame is drawn with besides the scene: all of it read by the view just before drawing. */
export type DrawFrame = {
  /** The canvas element's size in CSS pixels. */
  readonly size: ViewportSize;
  /** `devicePixelRatio`: the canvas holds this many pixels per CSS pixel. */
  readonly pixelRatio: number;
  readonly palette: NetworkPalette;
  readonly hover: Hover;
  /**
   * The picture of a node type's icon id (ADR 0032), ready to draw now, or null:
   * the view passes the host's `nodeIcon`, skipping images still loading. No
   * icons are drawn without it.
   */
  readonly icon?: (id: string) => CanvasImageSource | null;
};

/** Draws scenes onto one `<canvas>`. */
export type SceneDrawer = {
  /** Clears the canvas and draws `scene`: only the items whose bounds meet the viewport (and `CULL_MARGIN`). */
  draw(scene: Scene, frame: DrawFrame): void;
};

/**
 * The thin, swappable half of the network view (ADR 0007, ADR 0021): every
 * decision is already in the scene and in the pure looks of `draw-look.ts`.
 * A draw repaints the whole canvas, layer by layer (boxes, block areas, notes, wires,
 * node bodies, flags, bars, ports, icons, text, drag marks), batching items that
 * share a look into one path, so a large network costs few canvas calls.
 * Overlapping nodes split the node layers into runs (`drawRuns`), so a node
 * lies whole over the ones before it.
 */
export function createSceneDrawer(canvas: HTMLCanvasElement): SceneDrawer {
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("createSceneDrawer: the canvas has no 2D context");

  return {
    draw(scene, frame) {
      const backing = backingSize(frame.size, frame.pixelRatio);
      if (canvas.width !== backing.width) canvas.width = backing.width;
      if (canvas.height !== backing.height) canvas.height = backing.height;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.setTransform(...canvasTransform(scene.view, frame.pixelRatio));

      const area = visibleArea(scene.view, frame.size);
      const shown = visibleItems(scene.nodes, scene.wires, area);
      const painter = createPainter(context, frame, scene.view.scale);
      for (const box of scene.boxes) if (rectsMeet(box.rect, area)) painter.box(box);
      painter.blocks(scene.blocks.filter((block) => rectsMeet(block.bounds, area)));
      for (const note of scene.notes) if (rectsMeet(note.rect, area)) painter.note(note);

      const curves: { curve: SceneCurve; look: WireLook }[] = shown.wires.map((wire) => ({ curve: wire, look: wireLook(wire) }));
      if (scene.draft !== null) curves.push({ curve: scene.draft, look: DRAFT_LOOK });
      for (const planned of scene.wireStroke?.wires ?? []) curves.push({ curve: planned, look: PLANNED_LOOK });
      painter.wires(curves);

      painter.nodes(shown.nodes, new Set(scene.wireStroke?.visited ?? []));
      painter.marks(scene);
    },
  };
}

/** How opaque a block area is in its end's colour; `--ln-block` carries its own alpha. */
const BLOCK_TINT_ALPHA = 0.22;

/** Draw calls for one frame: `frame` gives the colours and the hover, `scale` the view's zoom. */
function createPainter(context: CanvasRenderingContext2D, frame: DrawFrame, scale: number) {
  const { palette, hover } = frame;
  const text = showsText(scale);
  const colour = (name: PaletteColour): string => palette[name];
  const font = (weight: string, size: number): string => `${weight} ${size}px ${palette.font}`;

  function itemHover(item: NetworkItemRef, part: "collapse" | "colour" | "resize"): boolean {
    return hover?.kind === "item" && hover.item.type === item.type && hover.item.id === item.id && hover.part === part;
  }

  /** The collapse toggle, the colour swatch and the resize handle shared by boxes and notes. */
  function itemButtons(item: NetworkItemRef, drawn: SceneBox | SceneNote, markColour: string): void {
    const collapseHovered = itemHover(item, "collapse");
    fillPolygon(context, collapseMark(drawn.collapseButton, drawn.collapsed), collapseHovered ? colour("accent") : markColour);

    const swatchHovered = itemHover(item, "colour");
    context.beginPath();
    roundRect(context, drawn.colourSwatch, 3);
    context.fillStyle = drawn.colour;
    context.fill();
    context.strokeStyle = swatchHovered ? colour("accent") : "rgba(255, 255, 255, 0.7)";
    context.lineWidth = swatchHovered ? 2 : 1;
    context.stroke();

    if (drawn.resizeHandle !== null) {
      fillPolygon(context, resizeMark(drawn.resizeHandle), itemHover(item, "resize") ? colour("accent") : "rgba(0, 0, 0, 0.25)");
    }
  }

  return {
    box(box: SceneBox): void {
      const item: NetworkItemRef = { type: "box", id: box.id };
      context.fillStyle = box.colour;
      context.beginPath();
      if (!box.collapsed) roundRect(context, box.rect, 6);
      context.globalAlpha = 0.18;
      context.fill();
      context.beginPath();
      roundRect(context, box.titleBar, 6);
      context.globalAlpha = 0.85;
      context.fill();
      context.globalAlpha = 1;
      if (box.selected) {
        context.beginPath();
        if (!box.collapsed) roundRect(context, box.rect, 6);
        roundRect(context, box.titleBar, 6);
        strokeWith(context, colour("accent"), 2, []);
      }
      itemButtons(item, box, colour("name"));
      if (text) {
        const label = boxLabel(box);
        context.font = font("600", 12);
        context.fillStyle = colour("name");
        context.fillText(label.text, label.at.x, label.at.y);
      }
    },

    note(note: SceneNote): void {
      const item: NetworkItemRef = { type: "note", id: note.id };
      context.beginPath();
      roundRect(context, note.rect, 3);
      context.fillStyle = note.colour;
      context.fill();
      strokeWith(context, note.selected ? colour("accent") : "rgba(0, 0, 0, 0.35)", note.selected ? 2 : 1, []);
      if (text) {
        const layout = noteText(note);
        context.save();
        context.beginPath();
        context.rect(layout.clip.x, layout.clip.y, layout.clip.width, layout.clip.height);
        context.clip();
        context.font = font("400", 12);
        context.fillStyle = colour("noteText");
        for (const line of layout.lines) context.fillText(line.text, line.at.x, line.at.y);
        context.restore();
      }
      itemButtons(item, note, "rgba(0, 0, 0, 0.55)");
    },

    /** Block areas (ADR 0030): each outline with rounded corners, filled on its own so nested blocks overlap visibly. */
    blocks(blocks: readonly SceneBlock[]): void {
      for (const block of blocks) {
        context.beginPath();
        roundedOutline(context, block.outline, BLOCK_RADIUS);
        // A coloured end lends the area its colour, translucent like `--ln-block` (ADR 0033).
        context.fillStyle = block.colour ?? colour("block");
        context.globalAlpha = block.colour === null ? 1 : BLOCK_TINT_ALPHA;
        context.fill();
      }
      context.globalAlpha = 1;
    },

    /** Wires sharing a look are stroked as one path. */
    wires(curves: readonly { curve: SceneCurve; look: WireLook }[]): void {
      for (const { look, items } of groupByLook(curves, (entry) => entry.look)) {
        context.beginPath();
        for (const { curve } of items) {
          context.moveTo(curve.start.x, curve.start.y);
          context.bezierCurveTo(curve.control1.x, curve.control1.y, curve.control2.x, curve.control2.y, curve.end.x, curve.end.y);
        }
        strokeWith(context, colour(look.colour), look.width, look.dash);
      }
      context.setLineDash([]);
    },

    /** Each run of nodes that do not overlap is drawn layer by layer; runs in scene order, so later nodes lie on top. */
    nodes(nodes: readonly SceneNode[], visited: ReadonlySet<Path>): void {
      const lit = hoveredNode(hover);
      for (const run of drawRuns(nodes)) {
        bodies(context, palette, run, (node) => bodyLook(node, visited.has(node.path), node.path === lit));
        const boxes = run.filter((node) => node.shape === "box");
        flags(context, palette, boxes, hover);
        multiInputs(context, palette, boxes, hover);
        ports(context, palette, boxes, hover);
        if (text) {
          if (frame.icon !== undefined) icons(context, boxes, frame.icon);
          nodeText(context, palette, boxes);
        }
      }
    },

    /** The selection box, the knife stroke and the wire stroke, over the nodes, as thin on screen at any zoom. */
    marks(scene: Scene): void {
      const pixel = 1 / scale;
      if (scene.box !== null) {
        const { x, y, width, height } = scene.box;
        context.fillStyle = colour("accent");
        context.globalAlpha = 0.08;
        context.fillRect(x, y, width, height);
        context.globalAlpha = 1;
        context.beginPath();
        context.rect(x, y, width, height);
        strokeWith(context, colour("accent"), pixel, [4 * pixel, 3 * pixel]);
        context.setLineDash([]);
      }
      if (scene.knife !== null) polyline(context, scene.knife, colour("problem"), 1.5 * pixel);
      if (scene.wireStroke !== null) polyline(context, scene.wireStroke.stroke, colour("accent"), 1.5 * pixel);
    },
  };
}

function bodies(
  context: CanvasRenderingContext2D,
  palette: NetworkPalette,
  nodes: readonly SceneNode[],
  lookOf: (node: SceneNode) => BodyLook,
): void {
  const looked = nodes.map((node) => ({ node, look: lookOf(node) }));
  for (const { look, items } of groupByLook(looked, (entry) => entry.look)) {
    context.beginPath();
    for (const { node } of items) {
      if (node.shape === "dot") {
        const centreX = node.box.x + DOT_RADIUS;
        const centreY = node.box.y + DOT_RADIUS;
        context.moveTo(centreX + DOT_RADIUS, centreY);
        context.arc(centreX, centreY, DOT_RADIUS, 0, 2 * Math.PI);
      } else {
        outlinePath(context, shapeOutline(node.outline, node.box));
      }
    }
    context.fillStyle = look.tint ?? palette[look.fill];
    context.fill();
    if (look.lighten) {
      context.fillStyle = "rgba(255, 255, 255, 0.14)";
      context.fill();
    }
    strokeWith(context, palette[look.edge], look.edgeWidth, []);
  }
}

/**
 * The flag strips (bypass, lock, template, display): lit when on, lighter under
 * the pointer when off. On a node of another shape than a rectangle they are
 * cut to its outline (ADR 0034).
 */
function flags(context: CanvasRenderingContext2D, palette: NetworkPalette, nodes: readonly SceneNode[], hover: Hover): void {
  const rectangles: SceneNode[] = [];
  for (const node of nodes) {
    if (node.outline === "rectangle") {
      rectangles.push(node);
      continue;
    }
    context.save();
    context.beginPath();
    outlinePath(context, shapeOutline(node.outline, node.box));
    context.clip();
    flagStrips(context, palette, [node], hover);
    context.restore();
  }
  flagStrips(context, palette, rectangles, hover);
}

function flagStrips(context: CanvasRenderingContext2D, palette: NetworkPalette, nodes: readonly SceneNode[], hover: Hover): void {
  const byColour = new Map<PaletteColour, Rect[]>();
  const add = (name: PaletteColour, rect: Rect): void => {
    const list = byColour.get(name);
    if (list === undefined) byColour.set(name, [rect]);
    else list.push(rect);
  };
  for (const node of nodes) {
    const over = hover?.kind === "flag" && hover.path === node.path ? hover.flag : null;
    add(node.bypass ? "bypass" : over === "bypass" ? "flagHover" : "flag", node.bypassFlag);
    add(node.lock ? "lock" : over === "lock" ? "flagHover" : "flag", node.lockFlag);
    add(node.template ? "template" : over === "template" ? "flagHover" : "flag", node.templateFlag);
    add(node.display ? "display" : over === "display" ? "flagHover" : "flag", node.displayFlag);
  }
  for (const [name, rects] of byColour) {
    context.beginPath();
    for (const rect of rects) roundRect(context, rect, 3);
    context.fillStyle = palette[name];
    context.fill();
    strokeWith(context, palette.nodeEdge, 1, []);
  }
}

/** Multi-input bars and the dashed free slot after their wire ends. */
function multiInputs(context: CanvasRenderingContext2D, palette: NetworkPalette, nodes: readonly SceneNode[], hover: Hover): void {
  for (const node of nodes) {
    const multi = node.multiInput;
    if (multi === null) continue;
    const hovered = hover?.kind === "multi-input" && hover.path === node.path;
    context.beginPath();
    roundRect(context, multi.bar, multi.bar.height / 2);
    context.fillStyle = palette.flag;
    context.fill();
    strokeWith(context, hovered ? palette.accent : multi.problem ? palette.problem : palette.port, 1, []);
    context.beginPath();
    context.arc(multi.slot.x, multi.slot.y, PORT_RADIUS - 1, 0, 2 * Math.PI);
    strokeWith(context, palette.dim, 1, [2, 2]);
  }
  context.setLineDash([]);
}

function ports(context: CanvasRenderingContext2D, palette: NetworkPalette, nodes: readonly SceneNode[], hover: Hover): void {
  const byColour = new Map<PaletteColour, ScenePort[]>();
  const add = (name: PaletteColour, port: ScenePort): void => {
    const list = byColour.get(name);
    if (list === undefined) byColour.set(name, [port]);
    else list.push(port);
  };
  for (const node of nodes) {
    for (const port of node.inputs) {
      const hovered = hover?.kind === "input" && hover.path === node.path && hover.input === port.index;
      add(portColour(port, hovered), port);
    }
    for (const port of node.outputs) {
      const hovered = hover?.kind === "output" && hover.path === node.path && hover.output === port.index;
      add(portColour(port, hovered), port);
    }
  }
  for (const [name, list] of byColour) {
    context.beginPath();
    for (const port of list) {
      context.moveTo(port.x + PORT_RADIUS, port.y);
      context.arc(port.x, port.y, PORT_RADIUS, 0, 2 * Math.PI);
    }
    context.fillStyle = palette[name];
    context.fill();
    strokeWith(context, palette.nodeEdge, 1, []);
  }
}

function portColour(port: ScenePort, hovered: boolean): PaletteColour {
  if (hovered) return "accent";
  if (port.dimmed) return "portDimmed";
  if (port.problem) return "problem";
  return "port";
}

/** Each node type's icon (ADR 0032) inside its box, where the host gives a picture for it. */
function icons(context: CanvasRenderingContext2D, nodes: readonly SceneNode[], icon: (id: string) => CanvasImageSource | null): void {
  for (const node of nodes) {
    if (node.icon === null) continue;
    const picture = icon(node.icon);
    if (picture === null) continue;
    const rect = iconRect(node);
    context.drawImage(picture, rect.x, rect.y, rect.width, rect.height);
  }
}

/** Problem marks, subnet input numbers, then each name with its dim side note above it. */
function nodeText(context: CanvasRenderingContext2D, palette: NetworkPalette, nodes: readonly SceneNode[]): void {
  const family = palette.font;
  context.textAlign = "left";
  context.font = `700 12px ${family}`;
  for (const node of nodes) {
    const colour = problemColour(node);
    if (colour === null) continue;
    context.fillStyle = palette[colour];
    const mark = problemMark(node).at;
    context.fillText("!", mark.x, mark.y);
  }

  context.textAlign = "center";
  context.font = `400 9px ${family}`;
  context.fillStyle = palette.dim;
  for (const node of nodes) {
    for (const port of node.inputs) {
      if (port.number === null) continue;
      const at = portNumberAt(port);
      context.globalAlpha = port.dimmed ? 0.6 : 1;
      context.fillText(String(port.number), at.x, at.y);
    }
  }
  context.globalAlpha = 1;
  context.textAlign = "left";

  context.font = `400 ${NAME_FONT_SIZE}px ${family}`;
  context.fillStyle = palette.name;
  for (const node of nodes) {
    const at = nameAt(node);
    context.fillText(node.name, at.x, at.y);
  }
  context.font = `400 ${SIDE_NOTE_FONT_SIZE}px ${family}`;
  for (const node of nodes) {
    if (node.sideNote === null) continue;
    const at = sideNoteAt(node);
    context.fillStyle = node.caption === null ? palette.dim : palette.caption;
    context.fillText(node.sideNote, at.x, at.y);
  }
}

/** Groups entries by their look's key, in first-seen order, so each look is set once. */
function groupByLook<Entry, Look extends BodyLook | WireLook>(
  entries: readonly Entry[],
  lookOf: (entry: Entry) => Look,
): { look: Look; items: Entry[] }[] {
  const groups = new Map<string, { look: Look; items: Entry[] }>();
  for (const entry of entries) {
    const look = lookOf(entry);
    const key = lookKey(look);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { look, items: [entry] });
    else group.items.push(entry);
  }
  return [...groups.values()];
}

function strokeWith(context: CanvasRenderingContext2D, style: string, width: number, dash: readonly number[]): void {
  context.strokeStyle = style;
  context.lineWidth = width;
  context.setLineDash(dash.length === 0 ? [] : [...dash]);
  context.stroke();
}

function polyline(context: CanvasRenderingContext2D, points: readonly Point[], style: string, width: number): void {
  if (points.length === 0) return;
  context.beginPath();
  points.forEach((point, index) => (index === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)));
  context.lineCap = "round";
  context.lineJoin = "round";
  strokeWith(context, style, width, []);
  context.lineCap = "butt";
  context.lineJoin = "miter";
}

function fillPolygon(context: CanvasRenderingContext2D, points: readonly Point[], style: string): void {
  context.beginPath();
  points.forEach((point, index) => (index === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)));
  context.closePath();
  context.fillStyle = style;
  context.fill();
}

/** Adds a node's outline (ADR 0034) to the current path: polygon corners rounded by 3. */
function outlinePath(context: CanvasRenderingContext2D, outline: ShapeOutline): void {
  if (outline.kind === "round-rect") roundRect(context, outline.rect, outline.radius);
  else roundedOutline(context, outline.points, 3);
}

/** Adds a rounded rectangle to the current path. */
function roundRect(context: CanvasRenderingContext2D, rect: Rect, radius: number): void {
  context.roundRect(rect.x, rect.y, rect.width, rect.height, Math.min(radius, rect.width / 2, rect.height / 2));
}

/**
 * A closed convex polygon with its corners rounded: from the middle of each
 * edge to the middle of the next, an arc of `radius` at the corner between
 * (smaller where an edge is short, so two arcs never cross).
 */
function roundedOutline(context: CanvasRenderingContext2D, outline: readonly Point[], radius: number): void {
  const count = outline.length;
  const last = outline[count - 1];
  const first = outline[0];
  if (last === undefined || first === undefined) return;
  context.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
  for (let index = 0; index < count; index++) {
    const previous = outline[(index + count - 1) % count] ?? first;
    const corner = outline[index] ?? first;
    const next = outline[(index + 1) % count] ?? first;
    const fits = Math.min(radius, distance(previous, corner) / 2, distance(corner, next) / 2);
    context.arcTo(corner.x, corner.y, (corner.x + next.x) / 2, (corner.y + next.y) / 2, fits);
  }
  context.closePath();
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}
