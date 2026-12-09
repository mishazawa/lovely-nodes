// What the cook worker does with each request (ADR 0020): it holds the cook cache,
// the stash and the last graph, cooks, builds the viewport's draw buffers, and
// remembers which geometry the main thread already has, so an unchanged result is
// not sent again. Plain functions over that state; `cookWorker.ts` is only the
// message edge, so all of this is tested in Node.
import type { Graph } from "@lovely-nodes/core";
import { operationOf } from "../adapter/index.js";
import { cook, EMPTY_COOK_CACHE, freezeLocked, type CookCache, type GeometryStash } from "../cook/index.js";
import { readObj, type Geometry } from "../geometry/index.js";
import { fileStashName } from "../operations/index.js";
import { meshBuffers, templateLines, type MeshBuffers } from "../viewport/index.js";
import type { CookReply, CookRequest, CookResponse, GeometryReply, ImportReply, NodeMenus, PressReply, SentGeometry } from "./cookProtocol.js";
import { cookDisplay, cookSheet, sheetTarget, shownReports, templatedNodes } from "./cookDisplay.js";
import { groupMenuItems, groupMenuSource } from "./groupMenu.js";
import { internGraph } from "./internGraph.js";
import { pressButton } from "./pressButton.js";

/** A reply and the buffers to transfer with it (not copied: the worker gives them up). */
export type SessionReply = { readonly reply: CookResponse; readonly transfer: readonly ArrayBuffer[] };

export type CookSession = {
  handle(request: CookRequest): SessionReply;
  /** The stash as it is now, after any presses. */
  stash(): GeometryStash;
};

/** Called when a press, an imported file or a Lock flag changes the stash, to store the change (IndexedDB in the worker). */
export type StashChanged = (before: GeometryStash, after: GeometryStash) => void;

export function createCookSession(initialStash: GeometryStash, onStashChanged: StashChanged = () => {}): CookSession {
  let cache: CookCache = EMPTY_COOK_CACHE;
  let stash = initialStash;
  let graph: Graph | undefined;
  /** A number for each geometry object sent, so the main thread can tell them apart. */
  const keys = new WeakMap<Geometry, number>();
  let nextKey = 1;
  /** The keys of the geometry the main thread holds: the display's and the spreadsheet's from the last cook reply. */
  let mainHas = new Set<number>();
  /** The key of the display geometry whose buffers were sent last: the viewport draws it. */
  let shownKey: number | undefined;
  /** The scene the stash's locked geometry belongs to (`CookRequest.scene`). */
  let scene: number | undefined;
  /** The keys of the templated geometries whose wire was sent last, joined. */
  let shownTemplate: string | undefined;

  function keyOf(geometry: Geometry): number {
    let key = keys.get(geometry);
    if (key === undefined) {
      key = nextKey++;
      keys.set(geometry, key);
    }
    return key;
  }

  function graphOf(sent: Graph): Graph {
    graph = internGraph(graph, sent);
    return graph;
  }

  function cookReply(request: Extract<CookRequest, { type: "cook" }>): SessionReply {
    const current = graphOf(request.graph);
    if (request.fresh) mainHas = new Set();
    freeze(current, scene !== undefined && scene !== request.scene);
    scene = request.scene;
    const display = cookDisplay(current, request.network, cache, stash);
    cache = display.cache;
    const sheetCook = cookSheet(current, { ...display, cache }, sheetTarget(current, request.network, request.selected, display.display), stash);
    // The spreadsheet shows the display node itself: one cook, its reports once.
    const sheet = sheetCook.display === display.display ? display : sheetCook;
    cache = sheet === display ? cache : sheet.cache;
    const transfer: ArrayBuffer[] = [];
    let displayGeometry: SentGeometry | undefined;
    if (display.geometry !== undefined) {
      // Buffers go with a display geometry the viewport does not show yet, even one the main thread holds as the spreadsheet's.
      const key = keyOf(display.geometry);
      displayGeometry = send(display.geometry, request.fresh || key !== shownKey, transfer);
    }
    shownKey = displayGeometry?.key;
    const sheetGeometry = sheet === display ? displayGeometry : sheet.geometry === undefined ? undefined : send(sheet.geometry, false, transfer);
    mainHas = new Set([displayGeometry?.key, sheetGeometry?.key].filter((key) => key !== undefined));
    const template = templateReply(current, request.network, display.display, request.fresh, transfer);
    const reports = shownReports(display, sheet);
    const reply: CookReply = {
      type: "cook",
      id: request.id,
      display: display.display,
      displayGeometry,
      sheet: sheet.display,
      sheetNode: sheet.node,
      sheetGeometry,
      problems: reports.problems,
      logs: reports.logs,
      ...(template === undefined ? {} : { templateLines: template }),
      menus: request.selected === null ? undefined : menusOf(current, request.selected),
    };
    return { reply, transfer };
  }

  /** The locked nodes' geometry frozen or dropped as their flags say (ADR 0022), the change stored. */
  function freeze(current: Graph, forget: boolean): void {
    const frozen = freezeLocked(current, cache, operationOf, stash, forget);
    cache = frozen.cache;
    if (frozen.stash === stash) return;
    const before = stash;
    stash = frozen.stash;
    onStashChanged(before, stash);
  }

  /** The templated nodes cooked and their wire built, when it differs from what the viewport draws (their problems are not shown, as Houdini's). */
  function templateReply(current: Graph, network: string, display: string | undefined, fresh: boolean, transfer: ArrayBuffer[]): Float32Array | undefined {
    const geometries: Geometry[] = [];
    for (const path of templatedNodes(current, network, display)) {
      const templated = cook(current, path, cache, operationOf, stash);
      cache = templated.cache;
      if (templated.geometry !== undefined) geometries.push(templated.geometry);
    }
    const signature = geometries.map(keyOf).join(",");
    if (!fresh && signature === shownTemplate) return undefined;
    shownTemplate = signature;
    const lines = templateLines(geometries);
    if (lines.byteLength > 0) transfer.push(lines.buffer as ArrayBuffer);
    return lines;
  }

  /** The geometry as the main thread gets it: the key alone when it already has it. */
  function send(geometry: Geometry, withBuffers: boolean, transfer: ArrayBuffer[]): SentGeometry {
    const key = keyOf(geometry);
    const sent = mainHas.has(key) ? { key } : { key, geometry };
    if (!withBuffers) return sent;
    const buffers = sendableBuffers(meshBuffers(geometry));
    transfer.push(...buffersOf(buffers));
    return { ...sent, buffers };
  }

  /** The group menus of every Group parm of the node, each listing its input's groups. */
  function menusOf(current: Graph, path: string): NodeMenus | undefined {
    const node = current.nodes[path];
    if (node === undefined) return undefined;
    const items: Record<string, NodeMenus["items"][string]> = {};
    for (const parm of Object.keys(node.parms)) {
      const source = groupMenuSource(current, path, parm);
      if (source === undefined) continue;
      const input = cook(current, source.input, cache, operationOf, stash);
      cache = input.cache;
      items[parm] = input.geometry === undefined ? [] : groupMenuItems(input.geometry, source.classes);
    }
    return { path, items };
  }

  function geometryReply(request: Extract<CookRequest, { type: "geometry" }>): SessionReply {
    const input = cook(graphOf(request.graph), request.path, cache, operationOf, stash);
    cache = input.cache;
    if (input.geometry === undefined) return { reply: { type: "geometry", id: request.id, geometry: undefined, buffers: undefined }, transfer: [] };
    const buffers = sendableBuffers(meshBuffers(input.geometry));
    const reply: GeometryReply = { type: "geometry", id: request.id, geometry: input.geometry, buffers };
    return { reply, transfer: buffersOf(buffers) };
  }

  function pressReply(request: Extract<CookRequest, { type: "press" }>): SessionReply {
    const outcome = pressButton(graphOf(request.graph), request.press, cache, stash);
    if (outcome === undefined) return { reply: { type: "press", id: request.id, handled: false, problems: [] }, transfer: [] };
    const before = stash;
    stash = outcome.stash;
    cache = outcome.cache;
    if (stash !== before) onStashChanged(before, stash);
    const reply: PressReply = { type: "press", id: request.id, handled: true, problems: outcome.problems };
    return { reply, transfer: [] };
  }

  /** The file read and kept in the stash under its name, replacing an earlier one of that name. */
  function importReply(request: Extract<CookRequest, { type: "import" }>): SessionReply {
    const read = readObj(request.text);
    if (read.geometry.points.count === 0) {
      const reply: ImportReply = { type: "import", id: request.id, read: false, problems: [`'${request.name}' holds no points: is it a Wavefront .obj file?`, ...read.problems] };
      return { reply, transfer: [] };
    }
    const before = stash;
    stash = new Map(stash).set(fileStashName(request.name), read.geometry);
    onStashChanged(before, stash);
    return { reply: { type: "import", id: request.id, read: true, problems: read.problems }, transfer: [] };
  }

  return {
    handle(request) {
      switch (request.type) {
        case "cook":
          return cookReply(request);
        case "geometry":
          return geometryReply(request);
        case "press":
          return pressReply(request);
        case "import":
          return importReply(request);
      }
    },
    stash: () => stash,
  };
}

/**
 * Buffers that can be transferred: `allPointPositions` is the geometry's own P column,
 * which the cache keeps, so it goes as a copy.
 */
function sendableBuffers(buffers: MeshBuffers): MeshBuffers {
  return { ...buffers, allPointPositions: buffers.allPointPositions.slice() };
}

/** Each distinct, non-empty ArrayBuffer under the buffers, once. */
export function buffersOf(buffers: MeshBuffers): ArrayBuffer[] {
  const found = new Set<ArrayBuffer>();
  for (const array of Object.values(buffers)) {
    if (array.buffer instanceof ArrayBuffer && array.byteLength > 0) found.add(array.buffer);
  }
  return [...found];
}
