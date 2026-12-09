// The real cook worker in a browser (ADR 0020): Vite bundles it, it opens the stored
// stash, cooks and transfers the draw buffers.
import { afterEach, describe, expect, it } from "vitest";
import { nodeTypes } from "../adapter/index.js";
import { startCookWorker, type CookClient } from "./cookClient.js";
import { INITIAL_SOURCE, INITIAL_WRANGLE, initialGraph } from "./initialGraph.js";

describe("cook worker", () => {
  let client: CookClient | undefined;
  afterEach(() => client?.dispose());

  it("cooks the display node off the main thread and sends its geometry and buffers", async () => {
    client = startCookWorker();
    const graph = initialGraph(nodeTypes);
    const reply = await client.cook(graph, "/", INITIAL_SOURCE, false, 0);
    expect(reply.display).toBe(INITIAL_WRANGLE);
    expect(reply.displayGeometry?.geometry?.points.count).toBe(9);
    expect(reply.displayGeometry?.buffers?.trianglePositions).toBeInstanceOf(Float32Array);
    expect(reply.sheet).toBe(INITIAL_SOURCE);
    expect(reply.problems).toEqual([]);

    const again = await client.cook(graph, "/", INITIAL_SOURCE, false, 0);
    expect(again.displayGeometry).toEqual({ key: reply.displayGeometry?.key });
  });
});
