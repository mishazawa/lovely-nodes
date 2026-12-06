// Test-only: graphs of hflip/vflip/transpose chains for the D4 fusion tests.
import type { Command, Graph, ParmValue } from "@lovely-nodes/core";
import { buildGraph, bypass, create, display, wire } from "./build-graph.js";

/** A filter as written in a command: `hflip`, `vflip` or `transpose=<dir>`; a `!` prefix bypasses it. */
export type FilterSpec = string;

/**
 * Every ordered pair of the six D4 filters and the table row it folds to (#59), worked out
 * on a labelled pixel grid rather than with matrices, so it checks the pass independently.
 */
export const PAIRS: readonly (readonly [FilterSpec, FilterSpec, string])[] = [
  ["hflip", "hflip", ""],
  ["hflip", "vflip", "hflip,vflip"],
  ["hflip", "transpose=cclock_flip", "transpose=cclock"],
  ["hflip", "transpose=clock", "transpose=clock_flip"],
  ["hflip", "transpose=cclock", "transpose=cclock_flip"],
  ["hflip", "transpose=clock_flip", "transpose=clock"],
  ["vflip", "hflip", "hflip,vflip"],
  ["vflip", "vflip", ""],
  ["vflip", "transpose=cclock_flip", "transpose=clock"],
  ["vflip", "transpose=clock", "transpose=cclock_flip"],
  ["vflip", "transpose=cclock", "transpose=clock_flip"],
  ["vflip", "transpose=clock_flip", "transpose=cclock"],
  ["transpose=cclock_flip", "hflip", "transpose=clock"],
  ["transpose=cclock_flip", "vflip", "transpose=cclock"],
  ["transpose=cclock_flip", "transpose=cclock_flip", ""],
  ["transpose=cclock_flip", "transpose=clock", "hflip"],
  ["transpose=cclock_flip", "transpose=cclock", "vflip"],
  ["transpose=cclock_flip", "transpose=clock_flip", "hflip,vflip"],
  ["transpose=clock", "hflip", "transpose=cclock_flip"],
  ["transpose=clock", "vflip", "transpose=clock_flip"],
  ["transpose=clock", "transpose=cclock_flip", "vflip"],
  ["transpose=clock", "transpose=clock", "hflip,vflip"],
  ["transpose=clock", "transpose=cclock", ""],
  ["transpose=clock", "transpose=clock_flip", "hflip"],
  ["transpose=cclock", "hflip", "transpose=clock_flip"],
  ["transpose=cclock", "vflip", "transpose=cclock_flip"],
  ["transpose=cclock", "transpose=cclock_flip", "hflip"],
  ["transpose=cclock", "transpose=clock", ""],
  ["transpose=cclock", "transpose=cclock", "hflip,vflip"],
  ["transpose=cclock", "transpose=clock_flip", "vflip"],
  ["transpose=clock_flip", "hflip", "transpose=cclock"],
  ["transpose=clock_flip", "vflip", "transpose=clock"],
  ["transpose=clock_flip", "transpose=cclock_flip", "hflip,vflip"],
  ["transpose=clock_flip", "transpose=clock", "vflip"],
  ["transpose=clock_flip", "transpose=cclock", "hflip"],
  ["transpose=clock_flip", "transpose=clock_flip", ""],
];

/**
 * Seven filters whose state is `transpose=clock_flip`: `transpose=clock,hflip,transpose=clock`
 * is `hflip` (ARCHITECTURE), two vflips cancel, then `hflip,transpose=cclock_flip` is
 * `transpose=cclock` and a last `hflip` makes it `transpose=clock_flip`.
 */
export const LONG_CHAIN: readonly FilterSpec[] = [
  "transpose=clock",
  "hflip",
  "transpose=clock",
  "vflip",
  "vflip",
  "transpose=cclock_flip",
  "hflip",
];

/** The node type and parms a filter spec creates (the `!` bypass prefix ignored). */
function nodeOf(spec: FilterSpec): { readonly type: string; readonly parms?: Readonly<Record<string, ParmValue>> } {
  const [name = "", dir] = spec.replace(/^!/, "").split("=");
  return dir === undefined ? { type: `ffmpeg::${name}::v1` } : { type: `ffmpeg::${name}::v1`, parms: { dir } };
}

/**
 * testsrc1 (with `testsrc` parms) → one node per spec, in order, the last displayed. Nodes
 * are named as core names them (`hflip1`, `transpose1`, `hflip2`, …); the paths come back
 * in chain order.
 */
export function chainGraph(specs: readonly FilterSpec[], testsrc: Readonly<Record<string, ParmValue>> = {}): { graph: Graph; paths: string[] } {
  const commands: Command[] = [create("ffmpeg::testsrc::v1", testsrc)];
  const counts = new Map<string, number>();
  const paths: string[] = [];
  let previous = "/testsrc1";
  for (const spec of specs) {
    const { type, parms } = nodeOf(spec);
    const stem = type.split("::")[1] ?? type;
    const count = (counts.get(stem) ?? 0) + 1;
    counts.set(stem, count);
    const path = `/${stem}${count}`;
    commands.push(create(type, parms), wire(previous, path));
    if (spec.startsWith("!")) commands.push(bypass(path));
    paths.push(path);
    previous = path;
  }
  commands.push(display(previous));
  return { graph: buildGraph(commands), paths };
}

/** The filters of a `-filter_complex` string after its source, without labels or instance names or the `dir=` key: `hflip,transpose=clock`. */
export function filtersAfterSource(filterComplex: string): string {
  const filters: string[] = [];
  for (const chain of filterComplex.split(";")) {
    for (const call of chain.split(",")) {
      const bare = call.replace(/\[[^\]]*\]/g, "").replace(/@[^=]*/, "").replace("=dir=", "=");
      if (!bare.startsWith("testsrc2")) filters.push(bare);
    }
  }
  return filters.join(",");
}
