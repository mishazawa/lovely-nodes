// Runs real ffmpeg (local only; skipped when ffmpeg is absent, as in CI).
// Each chain is compiled fused and unfused in the same test and both outputs hashed;
// never a stored md5 (ADR 0006). transpose can't take every pixel format directly (a
// 4:2:2 source would be converted, so md5s would differ), hence yuv420p, rgb24 and an odd size.
import type { Graph } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { compile } from "./compile.js";
import { ffmpegTypes } from "./node-types.js";
import { hasFfmpeg, md5Of } from "./test/run-ffmpeg.js";
import { chainGraph, LONG_CHAIN, PAIRS, type FilterSpec } from "./test/transform-chains.js";

const FORMATS = [
  { name: "yuv420p 320x240", size: "320x240", pixFmt: "yuv420p" },
  { name: "rgb24 320x240", size: "320x240", pixFmt: "rgb24" },
  { name: "yuv420p odd 321x241", size: "321x241", pixFmt: "yuv420p" },
] as const;

/** Five frames are enough to compare pixels and keep the run short. */
const DURATION = 0.2;

const CHAINS: readonly (readonly FilterSpec[])[] = [
  ...PAIRS.map(([first, second]) => [first, second]),
  LONG_CHAIN,
  ["hflip", "!transpose=clock", "vflip"],
];

function md5OfCompiled(graph: Graph, pixFmt: string, passes: boolean): { md5: string; args: readonly string[] } {
  const compiled = compile(graph, ffmpegTypes, { passes, sink: ["-pix_fmt", pixFmt, "-f", "md5", "-"] });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.problems));
  return { md5: md5Of(compiled.args), args: compiled.args };
}

describe.skipIf(!hasFfmpeg())("ffmpeg integration: D4 fusion renders like the chain as drawn", () => {
  for (const format of FORMATS) {
    it.each(CHAINS.map((chain) => [chain.join(",")]))(`${format.name}: %s`, (chain) => {
      const { graph } = chainGraph(chain.split(","), { size: format.size, duration: DURATION });
      const fused = md5OfCompiled(graph, format.pixFmt, true);
      const drawn = md5OfCompiled(graph, format.pixFmt, false);
      // Guards against a vacuous pass: fusion must have changed every command but the one
      // already written as its table row.
      if (chain !== "hflip,vflip") expect(fused.args).not.toEqual(drawn.args);
      expect(fused.md5).toBe(drawn.md5);
    });
  }
});
