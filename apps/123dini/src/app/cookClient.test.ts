// The main thread's client of the cook worker, over a fake port that answers with a
// real cook session: replies find their requests, notices pass on, failures reject.
import { describe, expect, it } from "vitest";
import { nodeTypes } from "../adapter/index.js";
import { EMPTY_STASH } from "../cook/index.js";
import { createCookClient, type WorkerPort } from "./cookClient.js";
import type { CookRequest, WorkerMessage } from "./cookProtocol.js";
import { createCookSession } from "./cookSession.js";
import { INITIAL_SOURCE, INITIAL_WRANGLE, initialGraph } from "./initialGraph.js";
import type { SceneNotice } from "./sceneFile.js";

/** A port whose worker answers each request on a later task (or never, for undefined). */
function fakePort(answer: (request: CookRequest) => WorkerMessage | undefined) {
  const listeners: ((event: { data: WorkerMessage }) => void)[] = [];
  const port: WorkerPort & { emit(message: WorkerMessage): void; terminated: boolean } = {
    terminated: false,
    postMessage(request) {
      const reply = answer(structuredClone(request));
      if (reply !== undefined) setTimeout(() => port.emit(reply), 0);
    },
    addEventListener(_type, listener) {
      listeners.push(listener);
    },
    terminate() {
      port.terminated = true;
    },
    emit(message) {
      for (const listener of listeners) listener({ data: message });
    },
  };
  return port;
}

describe("cook client", () => {
  it("resolves each request with its own reply", async () => {
    const session = createCookSession(EMPTY_STASH);
    const client = createCookClient(fakePort((request) => session.handle(request).reply));
    const graph = initialGraph(nodeTypes);
    const [cooked, input] = await Promise.all([client.cook(graph, "/", null, false, 0), client.geometry(graph, INITIAL_SOURCE)]);
    expect(cooked.display).toBe(INITIAL_WRANGLE);
    expect(input.geometry?.points.count).toBe(9);
    const pressed = await client.press(graph, { path: INITIAL_SOURCE, parm: "nothing" });
    expect(pressed.handled).toBe(false);
  });

  it("passes notices on and rejects a failed request", async () => {
    const notices: SceneNotice[] = [];
    const port = fakePort((request) => ({ type: "failed", id: request.id, message: "boom" }));
    const client = createCookClient(port, (notice) => notices.push(notice));
    port.emit({ type: "notice", notice: { severity: "warning", text: "no storage" } });
    expect(notices).toEqual([{ severity: "warning", text: "no storage" }]);
    await expect(client.cook(initialGraph(nodeTypes), "/", null, false, 0)).rejects.toThrow("boom");
  });

  it("rejects what is still waiting when it is disposed", async () => {
    const port = fakePort(() => undefined);
    const client = createCookClient(port);
    const waiting = client.cook(initialGraph(nodeTypes), "/", null, false, 0);
    client.dispose();
    expect(port.terminated).toBe(true);
    await expect(waiting).rejects.toThrow("stopped");
  });
});
