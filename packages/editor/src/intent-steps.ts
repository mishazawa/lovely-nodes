import { isDot, isValidName, nameOf, parentOf, type Command, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import { arrangeNodes, nodesIn } from "./auto-layout.js";
import { boxAroundNodes, createNote, deleteItem, dropNodes, setItemText } from "./box-note-edits.js";
import { itemsIn, type BoxesAndNotes, type NetworkItemRef } from "./boxes-notes.js";
import { collapseSelection, type SubnetEdit } from "./collapse-selection.js";
import { deleteSelectionCommands } from "./delete-selection.js";
import { describePlanError } from "./describe-plan-error.js";
import { duplicateSelection } from "./duplicate-selection.js";
import { contextMenuSelection } from "./context-menu.js";
import type { EditorState, Overlay, TextEditorTarget } from "./editor-state.js";
import { displaySelectionCommands, templateSelectionCommands, toggleSelectionFlagCommands } from "./flag-selection.js";
import { extractContents } from "./extract-contents.js";
import type { Point } from "./geometry.js";
import { restorePositions } from "./history.js";
import type { OneShotIntent } from "./intents.js";
import type { Layout } from "./layout.js";
import { enterSubnet, goUp, jumpTo, type NetworkMove } from "./navigation.js";
import { currentView, frameStep, moveStep, panStep, zoomStep } from "./navigation-steps.js";
import { panelEditCommands, type PanelEdit } from "./parm-edit.js";
import { cornerUnderCursor, pasteFragment, type PasteResult } from "./paste-fragment.js";
import { scene } from "./scene.js";
import { selectNodes } from "./selection.js";
import { withColour, withShape } from "./node-appearance.js";
import { tabCreate } from "./tab-create.js";
import { toScreen } from "./view.js";

/** What a step reads: the editor state and the graph before it, and the node types. */
export type StepInput = {
  readonly state: EditorState;
  readonly graph: Graph;
  readonly types: NodeTypeRegistry;
};

/**
 * What a step asks for (ADR 0019): the state it leads to, in terms of the
 * graph after `transaction`; the transaction for core (null for none); and a
 * message for the user. A step that changes nothing and returns a message is
 * a refusal.
 */
export type StepResult = {
  readonly state: EditorState;
  readonly transaction: readonly Command[] | null;
  readonly message: string | null;
};

/** The place an empty network box goes when `box/create` has no `at`. */
const ORIGIN: Point = { x: 0, y: 0 };

/**
 * The pure step of a one-shot intent, built from the planners the network
 * view and the Parameter panel used before (`tabCreate`, `pasteFragment`,
 * `collapseSelection`, `panelEditCommands`, …). The editor store runs it:
 * dispatches the transaction, follows core's events, then lays the step's
 * state changes over the followed state (`withStepChanges`).
 */
export function intentStep(input: StepInput, intent: OneShotIntent): StepResult {
  const { state, graph, types } = input;
  const network = state.navigation.network;
  switch (intent.type) {
    case "selection/all":
      return changed({ ...state, selection: selectNodes(nodesIn(graph, network), state.selection.current), selectedItem: null });
    case "selection/delete": {
      if (state.selectedItem !== null) {
        return changed({ ...state, boxes: deleteItem(state.boxes, network, state.selectedItem), selectedItem: null });
      }
      return graphEdit(state, deleteSelectionCommands(graph, state.selection));
    }
    case "selection/duplicate": {
      if (state.selection.nodes.length === 0) return unchanged(state);
      const result = duplicateSelection({ graph, types, network, layout: state.layout, paths: state.selection.nodes });
      return result === null ? refused(state, "Nothing to duplicate here") : placed(state, result);
    }
    case "selection/collapse":
      return subnetEdit(state, collapseSelection({ graph, types, selection: state.selection, layout: state.layout }));
    case "selection/toggle-flag":
      return graphEdit(state, toggleSelectionFlagCommands(graph, state.selection, intent.flag));
    case "selection/display":
      return graphEdit(state, displaySelectionCommands(graph, state.selection));
    case "selection/template":
      return graphEdit(state, templateSelectionCommands(graph, state.selection));
    case "selection/colour": {
      const paths = state.selection.nodes.filter((path) => graph.nodes[path] !== undefined);
      const appearance = withColour(state.appearance, paths, intent.colour);
      const overlay = state.overlay?.type === "colour-palette" ? null : state.overlay;
      return changed(appearance === state.appearance && overlay === state.overlay ? state : { ...state, appearance, overlay });
    }
    case "selection/shape": {
      const paths = state.selection.nodes.filter((path) => graph.nodes[path] !== undefined && !isDot(graph.nodes[path]));
      const appearance = withShape(state.appearance, paths, intent.shape);
      const overlay = state.overlay?.type === "shape-palette" ? null : state.overlay;
      return changed(appearance === state.appearance && overlay === state.overlay ? state : { ...state, appearance, overlay });
    }
    case "selection/set": {
      for (const path of intent.nodes) {
        if (graph.nodes[path] === undefined || parentOf(path) !== network) return refused(state, `${path} is not a node of ${network}`);
      }
      return changed({ ...state, selection: selectNodes(intent.nodes), selectedItem: null });
    }
    case "fragment/paste": {
      const { fragment, at } = intent;
      const corner = cornerUnderCursor(fragment, at);
      const result = pasteFragment({ graph, types, fragment, network, layout: state.layout, corner });
      // Closes what is open in the same step: a node tool picked in the Tab menu is this paste.
      return result === null ? refused(state, "Nothing to paste here") : placed({ ...state, overlay: null }, result);
    }
    case "node/add": {
      const { nodeType, at } = intent;
      const from = intent.from ?? null;
      if (from !== null && !isNodeOf(graph, from.node, network)) return refused(state, `${from.node} is not a node of ${network}`);
      const result = tabCreate({ graph, types, nodeType, network, at, from, selection: state.selection, layout: state.layout });
      return {
        state: { ...state, layout: result.layout, selection: result.selection, selectedItem: null, overlay: null },
        transaction: result.transaction,
        message: null,
      };
    }
    case "box/create": {
      const created = boxAroundNodes(state.boxes, network, state.selection.nodes, state.layout, intent.at ?? ORIGIN);
      return changed({ ...state, boxes: created.data, selectedItem: null });
    }
    case "note/create": {
      const created = createNote(state.boxes, network, intent.at);
      return changed({ ...state, boxes: created.data, selectedItem: { type: "note", id: created.id } });
    }
    case "item/set-text": {
      const item = itemNamed(state.boxes, network, intent.id);
      if (item === null) return refused(state, `No box or note ${intent.id} in ${network}`);
      return changed({ ...state, boxes: setItemText(state.boxes, network, item, intent.text), overlay: null });
    }
    case "parm/edit":
      return panelEdit(input, intent.path, { kind: "parm", parm: intent.parm, input: intent.input });
    case "node/rename": {
      if (graph.nodes[intent.path] === undefined) return noNode(state, intent.path);
      const name = intent.name.trim();
      if (name === nameOf(intent.path)) return unchanged(state);
      if (!isValidName(name)) return refused(state, `"${name}" is not a valid node name`);
      return graphEdit(state, [{ type: "node/rename", path: intent.path, name }]);
    }
    case "flag/set": {
      const node = graph.nodes[intent.path];
      if (node === undefined) return noNode(state, intent.path);
      if ((node.flags[intent.flag] === true) === intent.value) return unchanged(state);
      return graphEdit(state, [{ type: "flag/set", path: intent.path, flag: intent.flag, value: intent.value }]);
    }
    case "wire/reorder":
      return panelEdit(input, intent.path, { kind: "reorder", input: intent.input, direction: intent.direction });
    case "subnet/extract":
      return subnetEdit(state, extractContents({ graph, types, path: intent.path, layout: state.layout }));
    case "graph/edit":
      return graphEdit(state, intent.commands.length === 0 ? null : intent.commands);
    case "layout/move":
      return layoutMove(state, graph, intent.positions);
    case "layout/arrange": {
      const nodes = state.selection.nodes.length > 0 ? state.selection.nodes : nodesIn(graph, network);
      return layoutMove(state, graph, arrangeNodes(graph, state.layout, nodes));
    }
    case "view/pan":
      return changed(panStep(state, intent.by.x, intent.by.y));
    case "view/zoom":
      return changed(zoomStep(state, toScreen(currentView(state), intent.at), intent.factor));
    case "view/frame":
      return changed(frameStep(state, contentBounds(input), intent.size));
    case "network/enter":
      return moved(state, enterSubnet(graph, intent.path));
    case "network/up":
      return moved(state, goUp(graph, network));
    case "network/go":
      return moved(state, jumpTo(graph, network, intent.path));
    case "overlay/tab-menu": {
      const from = intent.from;
      if (from === undefined) return opened(state, { type: "tab-menu", at: intent.at });
      if (!isNodeOf(graph, from.node, network)) return refused(state, `${from.node} is not a node of ${network}`);
      return opened(state, { type: "tab-menu", at: intent.at, from });
    }
    case "overlay/node-menu": {
      if (graph.nodes[intent.path] === undefined || parentOf(intent.path) !== network) {
        return refused(state, `${intent.path} is not a node of ${network}`);
      }
      const selection = contextMenuSelection(state.selection, intent.path);
      return changed({ ...state, selection, selectedItem: null, overlay: { type: "node-menu", path: intent.path, at: intent.at } });
    }
    case "overlay/colour-palette":
      if (!state.selection.nodes.some((path) => graph.nodes[path] !== undefined)) return refused(state, "Select nodes to colour");
      return opened(state, { type: "colour-palette", at: intent.at });
    case "overlay/shape-palette": {
      const shapeable = state.selection.nodes.some((path) => {
        const node = graph.nodes[path];
        return node !== undefined && !isDot(node);
      });
      if (!shapeable) return refused(state, "Select nodes to shape");
      return opened(state, { type: "shape-palette", at: intent.at });
    }
    case "overlay/text-editor": {
      const missing = missingTarget(input, intent.target);
      if (missing !== null) return refused(state, missing);
      return opened(state, { type: "text-editor", target: intent.target });
    }
    case "overlay/close":
      return state.overlay === null ? unchanged(state) : changed({ ...state, overlay: null });
  }
}

function changed(state: EditorState): StepResult {
  return { state, transaction: null, message: null };
}

function unchanged(state: EditorState): StepResult {
  return { state, transaction: null, message: null };
}

function refused(state: EditorState, message: string): StepResult {
  return { state, transaction: null, message };
}

function noNode(state: EditorState, path: Path): StepResult {
  return refused(state, `No node at ${path}`);
}

function graphEdit(state: EditorState, commands: readonly Command[] | null): StepResult {
  return { state, transaction: commands, message: null };
}

/** A paste or duplicate: the planned positions, the pasted nodes selected. */
function placed(state: EditorState, result: PasteResult): StepResult {
  return {
    state: { ...state, layout: result.layout, selection: result.selection, selectedItem: null },
    transaction: result.transaction,
    message: null,
  };
}

/** A collapse or extract: the planned positions (after the transaction's renames), the new selection; a planner refusal says why. */
function subnetEdit(state: EditorState, edit: SubnetEdit): StepResult {
  if (!edit.ok) return refused(state, describePlanError(edit.error));
  return {
    state: { ...state, layout: restorePositions(state.layout, edit.layout.after), selection: edit.selection, selectedItem: null },
    transaction: edit.commands,
    message: null,
  };
}

function panelEdit(input: StepInput, path: Path, edit: PanelEdit): StepResult {
  if (input.graph.nodes[path] === undefined) return noNode(input.state, path);
  return graphEdit(input.state, panelEditCommands(input.graph, input.types, path, edit));
}

/** Network changes close what is open over the network. */
function moved(state: EditorState, move: NetworkMove | null): StepResult {
  const next = moveStep(state, move);
  return changed(next === state ? state : { ...next, overlay: null });
}

/** The positions set, and boxes joined or left in each network as on the release of a node drag (`dropNodes`). */
function layoutMove(state: EditorState, graph: Graph, positions: Layout): StepResult {
  const byNetwork = new Map<Path, Path[]>();
  for (const path of Object.keys(positions)) {
    if (graph.nodes[path] === undefined) return noNode(state, path);
    const network = parentOf(path);
    byNetwork.set(network, [...(byNetwork.get(network) ?? []), path]);
  }
  if (byNetwork.size === 0) return unchanged(state);
  const layout = { ...state.layout, ...positions };
  let boxes = state.boxes;
  for (const [network, paths] of byNetwork) boxes = dropNodes(boxes, network, paths, layout);
  return changed({ ...state, layout, boxes });
}

/** `overlay` open in place of whatever was open. */
function isNodeOf(graph: Graph, path: Path, network: Path): boolean {
  return graph.nodes[path] !== undefined && parentOf(path) === network;
}

function opened(state: EditorState, overlay: Overlay): StepResult {
  return changed({ ...state, overlay });
}

/** Why an in-place text editor cannot open on `target` (not in the current network), or null when it can. */
function missingTarget(input: StepInput, target: TextEditorTarget): string | null {
  const { state, graph } = input;
  const network = state.navigation.network;
  if (target.type === "node-name") {
    if (graph.nodes[target.path] !== undefined && parentOf(target.path) === network) return null;
    return `${target.path} is not a node of ${network}`;
  }
  return itemNamed(state.boxes, network, target.id)?.type === target.type ? null : `No ${target.type} ${target.id} in ${network}`;
}

function itemNamed(boxes: BoxesAndNotes, network: Path, id: string): NetworkItemRef | null {
  const items = itemsIn(boxes, network);
  if (items.boxes[id] !== undefined) return { type: "box", id };
  if (items.notes[id] !== undefined) return { type: "note", id };
  return null;
}

/** What `view/frame` fits: the current network's nodes, boxes and notes as the scene draws them. */
function contentBounds(input: StepInput): ReturnType<typeof scene>["bounds"] {
  const { state, graph, types } = input;
  return scene({
    graph,
    types,
    layout: state.layout,
    view: currentView(state),
    selection: state.selection,
    problems: [],
    boxes: state.boxes,
    selectedItem: state.selectedItem,
  }).bounds;
}
