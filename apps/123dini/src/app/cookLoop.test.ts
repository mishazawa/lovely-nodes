// The cook loop over a fake client whose replies the test lets through one by one: one
// request at a time, the latest state next, nothing cooked when nothing changed, held
// geometry reused, everything asked for again after a failure.
import { emptyGraph, type Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { emptyGeometry, type Geometry } from "../geometry/index.js";
import { createCookLoop, type CookState } from "./cookLoop.js";
import type { CookReply, SentGeometry } from "./cookProtocol.js";

type Request = { readonly graph: Graph; readonly fresh: boolean; readonly scene: number; resolve(reply: CookReply): void; reject(error: Error): void };

function reply(displayGeometry: SentGeometry | undefined): CookReply {
  return { type: "cook", id: 0, display: "/a", displayGeometry, sheet: "/a", sheetNode: "/a", sheetGeometry: displayGeometry, problems: [], logs: [], menus: undefined };
}

/** Lets pending promise callbacks run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function harness() {
  const requests: Request[] = [];
  let state: CookState = { graph: emptyGraph(), network: "/", selected: null };
  let shown = false;
  const cooked: (Geometry | undefined)[] = [];
  const failures: unknown[] = [];
  let edits = 0;
  const loop = createCookLoop({
    client: {
      cook: (graph, _network, _selected, fresh, scene) => new Promise<CookReply>((resolve, reject) => requests.push({ graph, fresh, scene, resolve, reject })),
    },
    current: () => state,
    hasShown: () => shown,
    scene: () => 3,
    onEdited: () => edits++,
    onCooked: (_reply, display) => {
      shown = true;
      cooked.push(display);
    },
    onFailed: (error) => failures.push(error),
  });
  return {
    loop,
    requests,
    cooked,
    failures,
    edits: () => edits,
    set: (next: Partial<CookState>) => (state = { ...state, ...next }),
  };
}

describe("cook loop", () => {
  it("cooks the first time, then only when the state changed or it is forced", async () => {
    const h = harness();
    h.loop.update();
    expect(h.requests).toHaveLength(1);
    expect(h.requests[0]?.scene).toBe(3);
    h.requests[0]?.resolve(reply(undefined));
    await settle();
    h.loop.update();
    expect(h.requests).toHaveLength(1);
    h.set({ selected: "/a" });
    h.loop.update();
    expect(h.requests).toHaveLength(2);
    h.requests[1]?.resolve(reply(undefined));
    await settle();
    h.loop.update({ force: true });
    expect(h.requests).toHaveLength(3);
  });

  it("says when the graph or the network changed, not the selection", async () => {
    const h = harness();
    h.loop.update();
    expect(h.edits()).toBe(1);
    h.requests[0]?.resolve(reply(undefined));
    await settle();
    h.set({ selected: "/a" });
    h.loop.update();
    expect(h.edits()).toBe(1);
    h.requests[1]?.resolve(reply(undefined));
    await settle();
    h.set({ network: "/sub" });
    h.loop.update();
    expect(h.edits()).toBe(2);
  });

  it("sends one request at a time and cooks the latest state when the reply is in", async () => {
    const h = harness();
    h.loop.update();
    const second = emptyGraph();
    h.set({ graph: second });
    h.loop.update();
    h.set({ graph: emptyGraph() });
    const latest = emptyGraph();
    h.set({ graph: latest });
    h.loop.update();
    expect(h.requests).toHaveLength(1);
    h.requests[0]?.resolve(reply(undefined));
    await settle();
    expect(h.requests).toHaveLength(2);
    expect(h.requests[1]?.graph).toBe(latest);
  });

  it("keeps a forced request that waited", async () => {
    const h = harness();
    h.loop.update();
    h.loop.update({ force: true });
    h.loop.update();
    h.requests[0]?.resolve(reply(undefined));
    await settle();
    expect(h.requests).toHaveLength(2);
  });

  it("reuses the geometry it holds when a reply names it by key only", async () => {
    const h = harness();
    const geometry = emptyGeometry();
    h.loop.update();
    h.requests[0]?.resolve(reply({ key: 7, geometry }));
    await settle();
    h.loop.update({ force: true });
    h.requests[1]?.resolve(reply({ key: 7 }));
    await settle();
    expect(h.cooked).toEqual([geometry, geometry]);
    expect(h.cooked[1]).toBe(geometry);
  });

  it("reports a failed request and asks for everything with the next", async () => {
    const h = harness();
    h.loop.update();
    expect(h.requests[0]?.fresh).toBe(false);
    h.requests[0]?.reject(new Error("worker gone"));
    await settle();
    expect(h.failures).toHaveLength(1);
    h.loop.sendAllNext();
    h.loop.update({ force: true });
    expect(h.requests[1]?.fresh).toBe(true);
    h.requests[1]?.resolve(reply(undefined));
    await settle();
    h.loop.update({ force: true });
    expect(h.requests[2]?.fresh).toBe(false);
  });
});
