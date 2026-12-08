// The main thread's side of the cook worker (ADR 0020): sends requests, matches each
// reply to its request by id, and passes the worker's notices on. Knows nothing of
// what the worker does with them (cookSession.ts).
import type { Graph, Path } from "@lovely-nodes/core";
import type { CookReply, CookRequest, CookResponse, GeometryReply, ImportReply, PressReply, WorkerMessage } from "./cookProtocol.js";
import type { ButtonPress } from "./pressButton.js";
import type { SceneNotice } from "./sceneFile.js";

/** What the client needs of a Worker; a fake in tests. */
export type WorkerPort = {
  postMessage(message: CookRequest): void;
  addEventListener(type: "message", listener: (event: { readonly data: WorkerMessage }) => void): void;
  terminate(): void;
};

export type CookClient = {
  cook(graph: Graph, network: Path, selected: Path | null, fresh: boolean, scene: number): Promise<CookReply>;
  geometry(graph: Graph, path: Path): Promise<GeometryReply>;
  press(graph: Graph, press: ButtonPress): Promise<PressReply>;
  /** Read a picked file into the stash (a File node's Open File…). */
  importFile(name: string, text: string): Promise<ImportReply>;
  dispose(): void;
};

type Waiting = { resolve(reply: CookResponse): void; reject(error: Error): void };

export function createCookClient(worker: WorkerPort, onNotice: (notice: SceneNotice) => void = () => {}): CookClient {
  let nextId = 1;
  const waiting = new Map<number, Waiting>();

  worker.addEventListener("message", ({ data }) => {
    if (data.type === "notice") {
      onNotice(data.notice);
      return;
    }
    const waiter = waiting.get(data.id);
    if (waiter === undefined) return;
    waiting.delete(data.id);
    if (data.type === "failed") waiter.reject(new Error(data.message));
    else waiter.resolve(data);
  });

  function send<R extends CookResponse>(request: CookRequest, type: R["type"]): Promise<R> {
    return new Promise<R>((resolve, reject) => {
      waiting.set(request.id, {
        resolve: (reply) => (reply.type === type ? resolve(reply as R) : reject(new Error(`expected a ${type} reply, got ${reply.type}`))),
        reject,
      });
      worker.postMessage(request);
    });
  }

  return {
    cook: (graph, network, selected, fresh, scene) => send<CookReply>({ type: "cook", id: nextId++, graph, network, selected, fresh, scene }, "cook"),
    geometry: (graph, path) => send<GeometryReply>({ type: "geometry", id: nextId++, graph, path }, "geometry"),
    press: (graph, press) => send<PressReply>({ type: "press", id: nextId++, graph, press }, "press"),
    importFile: (name, text) => send<ImportReply>({ type: "import", id: nextId++, name, text }, "import"),
    dispose() {
      worker.terminate();
      for (const waiter of waiting.values()) waiter.reject(new Error("the cook worker was stopped"));
      waiting.clear();
    },
  };
}

/** The real worker, bundled by Vite from cookWorker.ts. */
export function startCookWorker(onNotice?: (notice: SceneNotice) => void): CookClient {
  const worker = new Worker(new URL("./cookWorker.ts", import.meta.url), { type: "module", name: "cook" });
  return createCookClient(worker as unknown as WorkerPort, onNotice);
}
