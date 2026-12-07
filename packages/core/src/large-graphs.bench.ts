// Benchmarks of core on large graphs (`npm run bench`; not part of `npm test`).
// Each operation runs on the same input graph every iteration: commands are pure.
import { test, type BenchRegistration } from "vitest";
import { applyCommand } from "./apply-command.js";
import type { Command } from "./command.js";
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

    const operations = [
      // Onto the first Merge from the last source: the loop check walks everything downstream of the Merge.
      command("wire/connect", {
        type: "wire/connect",
        from: { node: pick(root.sources, "last"), output: 0 },
        to: { node: pick(root.merges, "first"), input: 4 },
      }),
      command("wire/disconnect", { type: "wire/disconnect", to: { node: middleFilter, input: 0 } }),
      command("node/delete (wired)", { type: "node/delete", path: middleFilter }),
      command("parm/set", { type: "parm/set", path: middleFilter, parm: "amount", value: 2 }),
      bench("validate", () => {
        validate(graph, syntheticTypes);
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
