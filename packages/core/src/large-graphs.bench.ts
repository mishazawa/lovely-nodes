// Benchmarks of core on large graphs (`npm run bench`; not part of `npm test`).
// Each operation runs on the same input graph every iteration: commands are pure.
// That also keeps the wire index of that graph cached (wire-index.ts), so the
// "fresh wire list" cases give each iteration a new list and pay for building it:
// what the operation costs right after an edit of the wires.
import { test, type BenchRegistration } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command } from "./command.js";
import type { Graph } from "./graph.js";
import { loadGraph } from "./load-graph.js";
import { saveGraph } from "./save-graph.js";
import { syntheticGraph, syntheticTypes } from "./test/synthetic-graph.js";
import { validate } from "./validate.js";

const BENCH_SIZES = [500, 2000, 5000] as const;

function pick<T>(items: readonly T[], at: "first" | "middle" | "last"): T {
  const index = at === "first" ? 0 : at === "last" ? items.length - 1 : Math.floor(items.length / 2);
  const item = items[index];
  if (item === undefined) throw new Error("nothing to pick");
  return item;
}

/** The same graph with a new wire list, as every edit of the wires leaves it: nothing is cached for it yet. */
function withFreshWires(graph: Graph): Graph {
  // The copy itself is under a microsecond at 5 000 nodes.
  return { nodes: graph.nodes, wires: [...graph.wires] };
}

for (const size of BENCH_SIZES) {
  test(`core, ${String(size)} nodes`, async ({ bench }) => {
    const { graph, document, root, bigSubnet } = syntheticGraph(size);
    const middleFilter = pick(root.filters, "middle");

    function command(name: string, command: Command): BenchRegistration<string> {
      // A refused command would time the refusal, not the operation.
      const result = applyCommand(graph, command, syntheticTypes);
      if (!result.ok) throw new Error(`${name} refused: ${result.error.type}`);
      return bench(name, () => {
        applyCommand(graph, command, syntheticTypes);
      });
    }

    // Onto the first Merge from the last source: the loop check walks everything downstream of the Merge.
    const connect: Command = {
      type: "wire/connect",
      from: { node: pick(root.sources, "last"), output: 0 },
      to: { node: pick(root.merges, "first"), input: 4 },
    };

    const operations = [
      command("wire/connect", connect),
      bench("wire/connect (fresh wire list)", () => {
        applyCommand(withFreshWires(graph), connect, syntheticTypes);
      }),
      // One edit as the network view sees it: the command, then validate on the graph it returns.
      bench("wire/connect, then validate the result", () => {
        const result = applyCommand(graph, connect, syntheticTypes);
        if (result.ok) validate(result.graph, syntheticTypes);
      }),
      command("wire/disconnect", { type: "wire/disconnect", to: { node: middleFilter, input: 0 } }),
      command("node/delete (wired)", { type: "node/delete", path: middleFilter }),
      command("parm/set", { type: "parm/set", path: middleFilter, parm: "amount", value: 2 }),
      bench("validate", () => {
        validate(graph, syntheticTypes);
      }),
      bench("validate (fresh wire list)", () => {
        validate(withFreshWires(graph), syntheticTypes);
      }),
      bench("loadGraph", () => {
        loadGraph(document, syntheticTypes);
      }),
      bench("saveGraph", () => {
        saveGraph(graph);
      }),
    ];
    if (bigSubnet !== null) {
      operations.push(command("node/rename (subnet holding a quarter of the nodes)", { type: "node/rename", path: bigSubnet, name: "renamed" }));
    }
    await bench.compare(...operations);
  });
}
