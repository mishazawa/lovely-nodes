// The cook loop (ADR 0009, 0020): has the worker cook the display node again only when
// the graph or the current network changed, or the selected node (the spreadsheet's)
// when the selection changed; layout and view changes do not cook. One request at a
// time: what changes meanwhile is cooked when the reply is in, the latest state only.
// It holds the geometry of the last reply by key, which the worker counts on, and says
// when the next cook should have everything sent again.
import type { Graph, Path } from "@lovely-nodes/core";
import type { Geometry } from "../geometry/index.js";
import type { CookClient } from "./cookClient.js";
import type { CookReply, SentGeometry } from "./cookProtocol.js";

/** What is cooked: the graph, the current network, the selected node. */
export type CookState = { readonly graph: Graph; readonly network: Path; readonly selected: Path | null };

export type CookLoopOptions = {
  readonly client: Pick<CookClient, "cook">;
  /** The editor's state now. */
  readonly current: () => CookState;
  /** Whether a cook has been shown yet: until then the same state cooks too. */
  readonly hasShown: () => boolean;
  /** How many scenes were opened (New, Open) since the page loaded (ADR 0022). */
  readonly scene: () => number;
  /** The graph or the network changed since the last cook. */
  readonly onEdited: () => void;
  /** A reply, with the geometry it names: sent with it, or held from the last reply. */
  readonly onCooked: (reply: CookReply, display: Geometry | undefined, sheet: Geometry | undefined) => void;
  readonly onFailed: (error: unknown) => void;
};

export type CookLoop = {
  /** Cook the editor's state now if it changed since the last cook, or `force` (the stash changed). */
  update(options?: { readonly force?: boolean }): void;
  /** Ask the worker to send everything again with the next cook: after a selector, or a failed request. */
  sendAllNext(): void;
};

export function createCookLoop(options: CookLoopOptions): CookLoop {
  /** The geometry of the last cook reply by key: what the worker counts on the app holding. */
  let held = new Map<number, Geometry>();
  let cookedGraph: Graph | undefined;
  let cookedNetwork: Path | undefined;
  let cookedSelected: Path | null = null;
  /** A cook request is with the worker; another waits for its reply. */
  let cooking = false;
  let cookAgain: { force: boolean } | undefined;
  let freshNext = false;

  function update({ force = false }: { readonly force?: boolean } = {}): void {
    const { graph, network, selected } = options.current();
    const edited = graph !== cookedGraph || network !== cookedNetwork;
    if (!force && !edited && selected === cookedSelected && options.hasShown()) return;
    if (cooking) {
      cookAgain = { force: force || (cookAgain?.force ?? false) };
      return;
    }
    cookedGraph = graph;
    cookedNetwork = network;
    cookedSelected = selected;
    if (edited) options.onEdited();
    cooking = true;
    const fresh = freshNext;
    freshNext = false;
    options.client
      .cook(graph, network, selected, fresh, options.scene())
      .then(received, options.onFailed)
      .finally(() => {
        cooking = false;
        const again = cookAgain;
        cookAgain = undefined;
        if (again !== undefined) update(again);
      });
  }

  function received(reply: CookReply): void {
    const display = receive(reply.displayGeometry);
    const sheet = receive(reply.sheetGeometry);
    held = new Map();
    for (const [sent, geometry] of [[reply.displayGeometry, display], [reply.sheetGeometry, sheet]] as const) {
      if (sent !== undefined && geometry !== undefined) held.set(sent.key, geometry);
    }
    options.onCooked(reply, display, sheet);
  }

  /** The geometry a reply names: sent with it, or held from the last reply. */
  function receive(sent: SentGeometry | undefined): Geometry | undefined {
    if (sent === undefined) return undefined;
    return sent.geometry ?? held.get(sent.key);
  }

  return {
    update,
    sendAllNext: () => {
      freshNext = true;
    },
  };
}
