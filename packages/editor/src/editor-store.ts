import { validate, type Command, type ReferenceTarget, type CommandError, type Graph, type NodeTypeRegistry, type Problem, type Store, type StoreBatch, type StoreEvent, type TransactionResult } from "@lovely-nodes/core";
import { sameAdapterProblems, type AdapterProblem, type EditorProblem } from "./adapter-problem.js";
import { layoutEveryNetwork } from "./auto-layout.js";
import { diffEditorStates, type EditorEvent } from "./editor-diff.js";
import { editorSceneInput } from "./editor-scene.js";
import type { EditorData } from "./editor-section.js";
import { editorDataOf, initialEditorState, type EditorState } from "./editor-state.js";
import { followEvents } from "./follow-events.js";
import {
  cancelledState,
  completionUndo,
  gestureEntry,
  pointerDragOf,
  startGesture,
  steppedGesture,
  undoOfSent,
  type Gesture,
  type GestureDrag,
} from "./gesture-phases.js";
import {
  EMPTY_HISTORY,
  canRedo,
  canUndo,
  entryToRedo,
  entryToUndo,
  pushEntry,
  redone,
  undoRedoChanged,
  undone,
  type History,
  type HistoryEntry,
} from "./history.js";
import { entryOfStep, followHistoryRenames, putBackBoxes, putBackPositions } from "./history-entry.js";
import { putBackAppearances } from "./node-appearance.js";
import { historyNote } from "./history-note.js";
import { intentStep, type StepResult } from "./intent-steps.js";
import { isNavigationIntent, type Intent, type ParmDragIntent, type PointerIntent } from "./intents.js";
import type { NodeTool } from "./node-tool.js";
import { parmDragStep } from "./parm-drag-steps.js";
import { pointerStep } from "./pointer-steps.js";
import { parmPressRefusal, type ParmPress, type ParmPressListener } from "./parm-press.js";
import { reportRefusal, type RefusalListener, type RefusedAction } from "./refusal.js";
import { scene, type PreviousScene, type Scene } from "./scene.js";
import { DEFAULT_SHAKE, type ShakeOptions } from "./shake.js";
import { withStepChanges } from "./step-changes.js";

/** One change of the editor store, delivered once to every listener (ADR 0019). */
export type EditorNotification = {
  readonly state: EditorState;
  /** The gesture running after the change; null means nothing is under way and the change is committed. */
  readonly gesture: Gesture | null;
  /** The store's graph after the change. */
  readonly graph: Graph;
  /** Core's events of the change, then the editor's. */
  readonly events: readonly (StoreEvent | EditorEvent)[];
  /**
   * A message for the user, shown once; null when there is none. A refusal
   * (the state unchanged, no events) says why; an undo or redo that changed
   * another network names it.
   */
  readonly message: string | null;
};

export type EditorListener = (notification: EditorNotification) => void;

/** What `dispatch` did: `ok` is false when the intent was refused, and `message` then says why. */
export type EditorDispatchResult = {
  readonly ok: boolean;
  readonly message: string | null;
};

export type EditorStoreOptions = {
  /** Core's store; the editor store follows every batch it delivers. */
  readonly store: Store;
  readonly types: NodeTypeRegistry;
  /** Editor data to start from (e.g. a loaded scene file); missing positions are auto-laid out. */
  readonly data?: EditorData | undefined;
  /**
   * When dragging nodes counts as a shake that takes them out of their chain;
   * given fields replace those of `DEFAULT_SHAKE` (3 sharp reversals, each
   * after a stroke of at least 20 screen px and within 45° of straight back,
   * within 600 ms).
   */
  readonly shake?: Partial<ShakeOptions> | undefined;
  /**
   * Called once for every transaction the editor store planned and core
   * refused, with what was attempted and core's error; the notification
   * still carries the message. Without it the refusal is written to the
   * console. Intents refused before reaching core (while a gesture runs, or
   * by their own step) are not reported here.
   */
  readonly onRefused?: RefusalListener | undefined;
  /**
   * Called for every press of a button parm (`parm/press`, ADR 0026) with
   * which button on which node; the host does the work. Without it a press
   * does nothing.
   */
  readonly onParmPress?: ParmPressListener | undefined;
  /**
   * Node tools (ADR 0030): ready-made pieces of network, such as an adapter's
   * block, that the Tab menu lists beside the node types; a pick is
   * `fragment/paste` of the tool's fragment. None when left out.
   */
  readonly tools?: readonly NodeTool[] | undefined;
};

export type EditorStore = {
  /** The node types the editor store was made with. */
  readonly types: NodeTypeRegistry;
  /** The node tools the editor store was made with (`[]` without). */
  readonly tools: readonly NodeTool[];
  /** The current graph of core's store the editor store sits beside. */
  readonly getGraph: () => Graph;
  readonly getState: () => EditorState;
  /** The gesture under way (a pointer drag in the network, a slider or ladder drag on a parm), or null. */
  readonly getGesture: () => Gesture | null;
  /** The part of the state saved in a scene file. */
  readonly getData: () => EditorData;
  /**
   * The scene of the current network for the state, the running drag and the
   * graph, problems marked: what the network view draws and what pointer
   * steps hit-test. Built once per state, drag and graph, from the previous
   * one. Its shape is in `@lovely-nodes/editor/internals`, with no stability
   * promise.
   */
  readonly getScene: () => Scene;
  /**
   * What is wrong with the current graph, as the network view marks it and the
   * Parameter panel lists it: `validate`'s problems, then the ones the host
   * supplied with `setProblems`.
   */
  readonly getProblems: () => readonly EditorProblem[];
  /**
   * Replaces the host's own problems as a whole (ADR 0024): what an adapter
   * found while cooking or compiling, shown on the nodes together with
   * `validate`'s. Call it each time a cook finishes; an empty list clears
   * them. Listeners get one notification with `problems:changed` (none when
   * the list equals the one already held). The problems are the host's: not
   * part of the graph or the editor state, never saved or undone, kept
   * through every graph change (a loaded scene and a rename included) until
   * the next call; one whose `path` names no node is not shown. Allowed
   * while a gesture runs.
   */
  readonly setProblems: (problems: readonly AdapterProblem[]) => void;
  /**
   * The parm the Parameter panel's Copy Parameter remembered (#251), which its
   * Paste Relative Reference, Paste Absolute Reference and Paste Value read;
   * null when nothing is copied. Like a clipboard it is beside the state: not
   * saved, not undone, and changing it notifies nothing. It follows a rename
   * or reparent of its node; a deleted node leaves it naming nothing.
   */
  readonly getCopiedParm: () => ReferenceTarget | null;
  /** Remembers `parm` as the copied parm (null forgets it). */
  readonly copyParm: (parm: ReferenceTarget | null) => void;
  /**
   * Runs an intent: its step, core's transaction, following core's events,
   * the step's state changes, the history entry, then one notification. A
   * one-shot intent is one entry (none for navigation and selection); a
   * pointer or parm drag intent starts, steps or completes the gesture, which
   * makes one entry when it completes, and `gesture/cancel` drops it with
   * none. While a
   * gesture runs, every other intent is refused except those changing only
   * the navigation. A refusal (by ownership, the step or core) notifies its
   * message; one by core is also reported to `onRefused`; see `docs/editor/gestures.md` for what each
   * phase keeps.
   */
  readonly dispatch: (intent: Intent) => EditorDispatchResult;
  /**
   * Takes back the latest entry: dispatches its inverse, then puts back the
   * positions, boxes, notes and memberships it touched, for nodes that exist.
   * Returns false when there is nothing to undo, a gesture runs, or core
   * refused the inverse (refused with a message, the state unchanged).
   */
  readonly undo: () => boolean;
  /** Applies the latest undone entry again; false as for `undo`. */
  readonly redo: () => boolean;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  /** Returns the function that unsubscribes. */
  readonly subscribe: (listener: EditorListener) => () => void;
  /**
   * Swaps in a whole graph and its editor data (e.g. a loaded scene file),
   * emptying the selection and clearing the history, in one notification.
   */
  readonly replace: (graph: Graph, data: EditorData) => void;
  /** Stops following core's store and drops every listener. */
  readonly destroy: () => void;
};

const HISTORY_CHANGED: EditorEvent = { type: "history:changed" };
const PROBLEMS_CHANGED: EditorEvent = { type: "problems:changed" };
const REFUSED = "That change was refused";
const BUSY = "Finish the drag first (Esc cancels it)";

/**
 * The editor's state and history beside core's store, one per core store (ADR
 * 0019). It follows every batch core's store delivers (a foreign `dispatch`
 * or `replace`) with one pure function and notifies its listeners once per
 * change, with core's events and the editor events in one list. A foreign
 * change is not recorded; the entries already recorded follow its renames.
 *
 * Delivery is synchronous, as in core's store: a change made from inside a
 * listener applies at once, but its notification is queued and delivered only
 * after every listener has seen the current one.
 */
export function createEditorStore(options: EditorStoreOptions): EditorStore {
  const { store, types } = options;
  const shake: ShakeOptions = { ...DEFAULT_SHAKE, ...options.shake };
  let state = initialEditorState(store.getGraph(), options.data);
  let gesture: Gesture | null = null;
  /** The gesture of the last notification published, to tell a change of only the gesture. */
  let published: Gesture | null = null;
  let history: History = EMPTY_HISTORY;
  /** The scene of the last state, drag and graph asked for, with what it was built from (`previous` of the next). */
  let sceneMemo: {
    state: EditorState;
    drag: ReturnType<typeof pointerDragOf>;
    graph: Graph;
    problems: readonly EditorProblem[];
    built: PreviousScene;
  } | null = null;
  /** The problems the host supplied (`setProblems`): beside the state, never part of it. */
  let hostProblems: readonly AdapterProblem[] = [];
  /** The parm Copy Parameter remembered (`copyParm`): beside the state, following renames. */
  let copiedParm: ReferenceTarget | null = null;
  /** `validate` of the graph last asked for. */
  let validateMemo: { graph: Graph; problems: readonly Problem[] } | null = null;
  /** The list last handed out: `validate`'s problems of `graph`, then `host`. */
  let problemsMemo: { graph: Graph; host: readonly AdapterProblem[]; problems: readonly EditorProblem[] } | null = null;
  const listeners = new Set<EditorListener>();
  const pending: EditorNotification[] = [];
  let delivering = false;

  /** An own dispatch under way: the first dispatch batch core delivers during the call is its own. */
  let ownCall: { claimed: boolean; deferred: StoreBatch[] } | null = null;
  /**
   * Graphs of own dispatches whose batches core queued (a dispatch made while
   * core was delivering): each is recognised once, by a dispatch batch with
   * that graph, then forgotten. A `replace` batch is never one of them.
   */
  const ownQueued: Graph[] = [];
  /** The data `replace` asked for, used when core delivers the replace of that graph. */
  let replacing: { readonly graph: Graph; readonly data: EditorData } | null = null;

  function notify(notification: EditorNotification): void {
    pending.push(notification);
    if (delivering) return;
    delivering = true;
    try {
      let next = pending.shift();
      while (next !== undefined) {
        deliver(next);
        next = pending.shift();
      }
    } finally {
      // A throwing listener aborts the rest of delivery; drop what is left so
      // the next change starts clean.
      pending.length = 0;
      delivering = false;
    }
  }

  function deliver(notification: EditorNotification): void {
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) listener(notification);
    }
  }

  /**
   * Makes `next` the state and notifies once: core's events, the editor
   * events between the state before and `next`, and `history:changed` when
   * the history moved from `historyBefore` in a way that changes what undo and
   * redo can do. Nothing is notified when nothing changed (the state, the
   * history and the gesture) and there is no message.
   */
  function publish(
    next: EditorState,
    graph: Graph,
    coreEvents: readonly StoreEvent[],
    message: string | null,
    historyBefore: History,
  ): void {
    const diff = diffEditorStates(state, next);
    state = next;
    copiedParm = followCopiedParm(copiedParm, coreEvents);
    const events: (StoreEvent | EditorEvent)[] = [...coreEvents, ...diff.events];
    if (undoRedoChanged(historyBefore, history)) events.push(HISTORY_CHANGED);
    const gestureChanged = gesture !== published;
    published = gesture;
    if (events.length === 0 && message === null && !gestureChanged) return;
    notify({ state, gesture, graph, events, message });
  }

  /** A refusal: the state stays and the message is notified. */
  function refuse(message: string): void {
    notify({ state, gesture, graph: store.getGraph(), events: [], message });
  }

  /** `refuse`, as what `dispatch` returns. */
  function refused(message: string): EditorDispatchResult {
    refuse(message);
    return { ok: false, message };
  }

  /** A transaction core refused: reported to `onRefused` (or the console), then refused as `refused`. */
  function refusedByCore(action: RefusedAction, error: CommandError, message = REFUSED): EditorDispatchResult {
    reportRefusal({ action, message, error }, options.onRefused);
    return refused(message);
  }

  /**
   * Ends the running gesture because core's graph changed under it: a foreign
   * dispatch completes it as it is (what it has done becomes an entry, in the
   * paths of the graph before that change; what it only planned is dropped);
   * a replace drops it, its changes taken back. The caller then follows the batch.
   */
  function endGestureForeign(batch: StoreBatch): void {
    const running = gesture;
    if (running === null) return;
    gesture = null;
    if (batch.source === "replace") {
      state = cancelledState(state, running.before);
      return;
    }
    const entry = gestureEntry(running.before, state, undoOfSent(running.sent));
    if (entry !== null) history = pushEntry(history, entry);
  }

  function followBatch(batch: StoreBatch): void {
    const historyBefore = history;
    endGestureForeign(batch);
    let base = state;
    if (batch.source === "replace") {
      if (replacing !== null && replacing.graph === batch.graph) {
        base = initialEditorState(batch.graph, replacing.data);
        replacing = null;
      }
      history = EMPTY_HISTORY;
    } else {
      history = followHistoryRenames(history, batch.events);
    }
    publish(followEvents(base, batch.events, batch.graph, types), batch.graph, batch.events, null, historyBefore);
  }

  const unsubscribe = store.subscribe((batch) => {
    if (batch.source === "dispatch") {
      if (ownCall !== null && !ownCall.claimed) {
        // Followed by the own dispatch from the result it returns.
        ownCall.claimed = true;
        return;
      }
      const queued = ownQueued.indexOf(batch.graph);
      if (queued !== -1) {
        ownQueued.splice(queued, 1);
        return;
      }
    }
    if (ownCall !== null) {
      // A batch caused by the own one, delivered before it returned: followed after it.
      ownCall.deferred.push(batch);
      return;
    }
    followBatch(batch);
  });

  /**
   * Dispatches `commands` to core as the editor store's own change, then runs
   * `settle` with the result (the caller follows it and notifies), then
   * follows the foreign batches core delivered during the call.
   */
  function ownDispatch(commands: readonly Command[], settle: (result: TransactionResult) => void): TransactionResult {
    const call = { claimed: false, deferred: [] as StoreBatch[] };
    ownCall = call;
    let result: TransactionResult;
    try {
      result = store.dispatch(commands);
    } finally {
      ownCall = null;
    }
    if (result.ok && !call.claimed) ownQueued.push(result.graph);
    settle(result);
    for (const batch of call.deferred) followBatch(batch);
    return result;
  }

  function dispatch(intent: Intent): EditorDispatchResult {
    switch (intent.type) {
      case "gesture/cancel":
        return cancelGesture();
      case "pointer/down":
      case "pointer/move":
      case "pointer/up":
      case "pointer/double":
      case "pointer/context":
        return pointer(intent);
      case "parm/drag-start":
      case "parm/drag-step":
      case "parm/drag-end":
        return parmDrag(intent);
      case "parm/press":
        return parmPress({ path: intent.path, parm: intent.parm });
      default:
        if (gesture !== null && !isNavigationIntent(intent)) return refused(BUSY);
        return runOneShot(state, intentStep({ state, graph: store.getGraph(), types }, intent), intent);
    }
  }

  /** Tells the host of a button press; the graph, the state and the history stay, and nothing is notified. */
  function parmPress(press: ParmPress): EditorDispatchResult {
    if (gesture !== null) return refused(BUSY);
    const refusal = parmPressRefusal(store.getGraph(), types, press);
    if (refusal !== null) return refused(refusal);
    options.onParmPress?.(press);
    return { ok: true, message: null };
  }

  /**
   * A one-shot step from `before` (the current state): its transaction, the
   * followed state with the step's changes laid over it, one entry when it
   * changed the graph, positions, boxes or notes.
   */
  function runOneShot(before: EditorState, step: StepResult, intent: Intent): EditorDispatchResult {
    if (step.transaction === null) {
      if (step.state === before) {
        if (step.message === null) return { ok: true, message: null };
        return refused(step.message);
      }
      const graph = store.getGraph();
      settleStep(before, withStepChanges(before, step.state, before, graph), graph, [], null, step.message);
      return { ok: true, message: step.message };
    }
    let outcome: EditorDispatchResult = { ok: true, message: step.message };
    ownDispatch(step.transaction, (result) => {
      if (!result.ok) {
        outcome = refusedByCore(intent.type, result.error);
        return;
      }
      const followed = followEvents(before, result.events, result.graph, types);
      settleStep(before, withStepChanges(before, step.state, followed, result.graph), result.graph, result.events, result.inverse, step.message);
    });
    return outcome;
  }

  /**
   * The scene of the state and the running drag over the store's graph,
   * derived once for each of them and built from the previous one, so a
   * drag step rebuilds only what moved.
   */
  function currentScene(): Scene {
    const graph = store.getGraph();
    const drag = pointerDragOf(gesture);
    const problems = problemsOf(graph);
    const memo = sceneMemo;
    if (memo !== null && memo.state === state && memo.drag === drag && memo.graph === graph && memo.problems === problems) {
      return memo.built.scene;
    }
    const input = editorSceneInput({ state, drag, graph, types, problems });
    const built = { input, scene: scene(input, memo?.built ?? null) };
    sceneMemo = { state, drag, graph, problems, built };
    return built.scene;
  }

  /** `validate`'s problems of `graph`, then the host's; one list per graph and host list. */
  function problemsOf(graph: Graph): readonly EditorProblem[] {
    if (problemsMemo !== null && problemsMemo.graph === graph && problemsMemo.host === hostProblems) return problemsMemo.problems;
    const validated = validatedOf(graph);
    const problems = hostProblems.length === 0 ? validated : [...validated, ...hostProblems];
    problemsMemo = { graph, host: hostProblems, problems };
    return problems;
  }

  /** `validate` runs once per graph, however often the host's list changes. */
  function validatedOf(graph: Graph): readonly Problem[] {
    if (validateMemo !== null && validateMemo.graph === graph) return validateMemo.problems;
    const problems = validate(graph, types);
    validateMemo = { graph, problems };
    return problems;
  }

  function setProblems(problems: readonly AdapterProblem[]): void {
    if (sameAdapterProblems(hostProblems, problems)) return;
    // A copy: the host may go on changing its own array.
    hostProblems = [...problems];
    notify({ state, gesture, graph: store.getGraph(), events: [PROBLEMS_CHANGED], message: null });
  }

  /**
   * A pointer intent. Without a gesture: a press starts one or is one-shot,
   * a double-click or right-click is one-shot, a move or release does
   * nothing. With one: a move is its step, a release completes it, anything
   * else is refused. A move or release while a parm drag runs does nothing.
   */
  function pointer(intent: PointerIntent): EditorDispatchResult {
    const running = gesture;
    const owned = intent.type === "pointer/move" || intent.type === "pointer/up";
    if (running !== null && !owned) return refused(BUSY);
    const drag = pointerDragOf(running);
    if (drag === null && owned) return { ok: true, message: null };
    const before = state;
    const input = { state: before, drag, graph: store.getGraph(), types, scene: currentScene(), shake };
    const step = pointerStep(input, intent);
    if (running === null) {
      return step.drag === null ? runOneShot(before, step, intent) : beginGesture(intent.type, before, step, step.drag);
    }
    return step.drag === null
      ? completeGesture(intent.type, running, before, step)
      : stepGesture(intent.type, running, before, step, step.drag);
  }

  /**
   * A slider or ladder intent. Without a gesture: a start begins a parm drag
   * (or is refused), a step or end does nothing. With a parm drag: a step
   * sets the parm (`parm/set`, live), the end completes the drag. While a
   * pointer gesture runs every one of them is refused.
   */
  function parmDrag(intent: ParmDragIntent): EditorDispatchResult {
    const running = gesture;
    const starts = intent.type === "parm/drag-start";
    if (running !== null && (starts || running.drag.kind !== "parm")) return refused(BUSY);
    if (running === null && !starts) return { ok: true, message: null };
    const before = state;
    const drag = running !== null && running.drag.kind === "parm" ? running.drag : null;
    const step = parmDragStep({ state: before, graph: store.getGraph(), types, drag }, intent);
    if (running === null) {
      return step.drag === null ? runOneShot(before, step, intent) : beginGesture(intent.type, before, step, step.drag);
    }
    return step.drag === null
      ? completeGesture(intent.type, running, before, step)
      : stepGesture(intent.type, running, before, step, step.drag);
  }

  /** The start: the press's transaction (a duplicate's copies) is sent at once; no entry yet. */
  function beginGesture(action: RefusedAction, before: EditorState, step: StepResult, drag: GestureDrag): EditorDispatchResult {
    const graph = store.getGraph();
    if (step.transaction === null) {
      gesture = startGesture(before, drag, null);
      publish(withStepChanges(before, step.state, before, graph), graph, [], step.message, history);
      return { ok: true, message: step.message };
    }
    let outcome: EditorDispatchResult = { ok: true, message: step.message };
    ownDispatch(step.transaction, (result) => {
      if (!result.ok) {
        // Nothing has started: the press is refused as a whole.
        outcome = refusedByCore(action, result.error);
        return;
      }
      gesture = startGesture(before, drag, result.inverse);
      const followed = followEvents(before, result.events, result.graph, types);
      publish(withStepChanges(before, step.state, followed, result.graph), result.graph, result.events, step.message, history);
    });
    return outcome;
  }

  /** A step in progress; a step whose transaction core refuses is skipped. */
  function stepGesture(action: RefusedAction, running: Gesture, before: EditorState, step: StepResult, drag: GestureDrag): EditorDispatchResult {
    const graph = store.getGraph();
    if (step.transaction === null) {
      gesture = steppedGesture(running, drag, null);
      publish(withStepChanges(before, step.state, before, graph), graph, [], step.message, history);
      return { ok: true, message: step.message };
    }
    let outcome: EditorDispatchResult = { ok: true, message: step.message };
    ownDispatch(step.transaction, (result) => {
      if (!result.ok) {
        outcome = refusedByCore(action, result.error);
        return;
      }
      gesture = steppedGesture(running, drag, result.inverse);
      const followed = followEvents(before, result.events, result.graph, types);
      publish(withStepChanges(before, step.state, followed, result.graph), result.graph, result.events, step.message, history);
    });
    return outcome;
  }

  /**
   * The release: one entry from the gesture's `before` to the state after
   * the release, with the release's inverse and the undo of what the gesture
   * sent. A release whose transaction core refuses still completes, with what
   * the gesture has done and the release's own state changes (a drop onto a
   * wire refused keeps the move); a gesture never hangs.
   */
  function completeGesture(action: RefusedAction, running: Gesture, before: EditorState, step: StepResult): EditorDispatchResult {
    const finish = (next: EditorState, graph: Graph, coreEvents: readonly StoreEvent[], undo: readonly Command[] | null, message: string | null): void => {
      const historyBefore = history;
      gesture = null;
      const entry = gestureEntry(running.before, next, undo);
      if (entry !== null) history = pushEntry(history, entry);
      publish(next, graph, coreEvents, message, historyBefore);
    };
    const graph = store.getGraph();
    if (step.transaction === null) {
      finish(withStepChanges(before, step.state, before, graph), graph, [], undoOfSent(running.sent), step.message);
      return { ok: true, message: step.message };
    }
    let outcome: EditorDispatchResult = { ok: true, message: step.message };
    ownDispatch(step.transaction, (result) => {
      if (!result.ok) {
        reportRefusal({ action, message: REFUSED, error: result.error }, options.onRefused);
        finish(withStepChanges(before, step.state, before, graph), graph, [], undoOfSent(running.sent), REFUSED);
        outcome = { ok: false, message: REFUSED };
        return;
      }
      const followed = followEvents(before, result.events, result.graph, types);
      const next = withStepChanges(before, step.state, followed, result.graph);
      finish(next, result.graph, result.events, completionUndo(result.inverse, running.sent), step.message);
    });
    return outcome;
  }

  /**
   * `gesture/cancel`: takes the graph back (the undo of what the gesture
   * sent), then puts the gesture's `before` back; no entry. Nothing when no
   * gesture runs. Should core refuse the undo, the gesture completes as it is.
   */
  function cancelGesture(): EditorDispatchResult {
    const running = gesture;
    if (running === null) return { ok: true, message: null };
    const undo = undoOfSent(running.sent);
    if (undo === null) {
      gesture = null;
      publish(cancelledState(state, running.before), store.getGraph(), [], null, history);
      return { ok: true, message: null };
    }
    let outcome: EditorDispatchResult = { ok: true, message: null };
    ownDispatch(undo, (result) => {
      gesture = null;
      if (!result.ok) {
        reportRefusal({ action: "gesture/cancel", message: REFUSED, error: result.error }, options.onRefused);
        const historyBefore = history;
        const entry = gestureEntry(running.before, state, undo);
        if (entry !== null) history = pushEntry(history, entry);
        publish(state, store.getGraph(), [], REFUSED, historyBefore);
        outcome = { ok: false, message: REFUSED };
        return;
      }
      const followed = followEvents(state, result.events, result.graph, types);
      publish(cancelledState(followed, running.before), result.graph, result.events, null, history);
    });
    return outcome;
  }

  /** Records the entry of a one-shot step (if it made one) and publishes `next`. */
  function settleStep(
    before: EditorState,
    next: EditorState,
    graph: Graph,
    coreEvents: readonly StoreEvent[],
    inverse: readonly Command[] | null,
    message: string | null,
  ): void {
    const historyBefore = history;
    const entry = entryOfStep(before, next, diffEditorStates(before, next), inverse);
    if (entry !== null) history = pushEntry(history, entry);
    publish(next, graph, coreEvents, message, historyBefore);
  }

  function undo(): boolean {
    return travel("undo");
  }

  function redo(): boolean {
    return travel("redo");
  }

  /**
   * Undo or redo: dispatches the entry's graph part, follows it, then puts
   * back the side of the entry's editor change it goes to, for nodes that
   * exist. The note naming another network is the notification's message.
   */
  function travel(kind: "undo" | "redo"): boolean {
    if (gesture !== null) {
      refuse(BUSY);
      return false;
    }
    const entry = kind === "undo" ? entryToUndo(history) : entryToRedo(history);
    if (entry === null) return false;
    const side = kind === "undo" ? "before" : "after";
    const finish = (graph: Graph, coreEvents: readonly StoreEvent[], followed: EditorState, inverse: readonly Command[] | null): void => {
      const historyBefore = history;
      history = kind === "undo" ? undone(history, inverse) : redone(history, inverse);
      const next = putBack(followed, entry, side, graph);
      const forward: HistoryEntry = { graph: kind === "undo" ? inverse : entry.graph, layout: entry.layout };
      publish(next, graph, coreEvents, historyNote(kind, forward, next.navigation.network), historyBefore);
    };
    if (entry.graph === null) {
      finish(store.getGraph(), [], state, null);
      return true;
    }
    let ok = false;
    ownDispatch(entry.graph, (result) => {
      if (!result.ok) {
        refusedByCore(kind, result.error, kind === "undo" ? "Can't undo: that change no longer applies" : "Can't redo: that change no longer applies");
        return;
      }
      ok = true;
      finish(result.graph, result.events, followEvents(state, result.events, result.graph, types), result.inverse);
    });
    return ok;
  }

  /** `followed` with one side of `entry`'s editor change put back, for nodes and networks `graph` has. */
  function putBack(followed: EditorState, entry: HistoryEntry, side: "before" | "after", graph: Graph): EditorState {
    const layout = layoutEveryNetwork(graph, putBackPositions(followed.layout, entry.layout?.[side] ?? {}, graph));
    const boxes = entry.boxes === undefined || entry.boxes === null ? followed.boxes : putBackBoxes(followed.boxes, entry.boxes[side], graph);
    const appearance =
      entry.appearance === undefined || entry.appearance === null
        ? followed.appearance
        : putBackAppearances(followed.appearance, entry.appearance[side], graph);
    if (layout === followed.layout && boxes === followed.boxes && appearance === followed.appearance) return followed;
    return { ...followed, layout, boxes, appearance };
  }

  function replace(graph: Graph, data: EditorData): void {
    replacing = { graph, data };
    store.replace(graph);
  }

  function subscribe(listener: EditorListener): () => void {
    // Wrap so the same function subscribed twice gets two independent subscriptions.
    const subscription: EditorListener = (notification) => listener(notification);
    listeners.add(subscription);
    return () => {
      listeners.delete(subscription);
    };
  }

  function destroy(): void {
    unsubscribe();
    listeners.clear();
  }

  return {
    types,
    tools: options.tools ?? [],
    getGraph: () => store.getGraph(),
    getState: () => state,
    getGesture: () => gesture,
    getData: () => editorDataOf(state),
    getScene: currentScene,
    getProblems: () => problemsOf(store.getGraph()),
    setProblems,
    getCopiedParm: () => copiedParm,
    copyParm(parm) {
      copiedParm = parm === null ? null : { node: parm.node, parm: parm.parm };
    },
    dispatch,
    undo,
    redo,
    canUndo: () => canUndo(history),
    canRedo: () => canRedo(history),
    subscribe,
    replace,
    destroy,
  };
}

/** The copied parm after core's events: its node re-keyed by a rename or reparent. */
function followCopiedParm(copied: ReferenceTarget | null, events: readonly StoreEvent[]): ReferenceTarget | null {
  if (copied === null) return null;
  let node = copied.node;
  for (const event of events) {
    if (event.type !== "node:renamed") continue;
    const renamed = event.renames.find((rename) => rename.from === node);
    if (renamed !== undefined) node = renamed.to;
  }
  return node === copied.node ? copied : { node, parm: copied.parm };
}
