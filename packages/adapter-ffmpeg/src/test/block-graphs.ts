// Test-only: graphs with ffmpeg blocks (ADR 0030), built through core commands.
import type { Command, Graph, ParmValue } from "@lovely-nodes/core";
import { buildGraph, create, display, wire } from "./build-graph.js";

export const BEGIN = "ffmpeg::block_begin::v1";
export const END = "ffmpeg::block_end::v1";

/** A Block Begin linked to the sibling end `endName`. */
export function createBegin(endName: string): Command {
  return create(BEGIN, { block: `../${endName}` });
}

/** A Block End running `iterations` times. */
export function createEnd(iterations: ParmValue): Command {
  return create(END, { iterations });
}

/**
 * `testsrc1 → block_begin1 → body… → block_end1`, displaying the end. `body` lists node
 * types wired in a chain, each taking its default parms unless given as `[type, parms]`.
 */
export function loopGraph(
  body: readonly (string | readonly [string, Readonly<Record<string, ParmValue>>])[],
  iterations: ParmValue,
  extra: readonly Command[] = [],
): Graph {
  const commands: Command[] = [create("ffmpeg::testsrc::v1"), createBegin("block_end1"), createEnd(iterations)];
  let previous = "/block_begin1";
  const counts = new Map<string, number>();
  for (const entry of body) {
    const [nodeType, parms] = typeof entry === "string" ? [entry, undefined] : entry;
    commands.push(create(nodeType, parms));
    const base = nodeType.split("::")[1] ?? nodeType;
    const count = (counts.get(base) ?? 0) + 1;
    counts.set(base, count);
    const path = `/${base}${String(count)}`;
    commands.push(wire(previous, path));
    previous = path;
  }
  commands.push(wire("/testsrc1", "/block_begin1"), wire(previous, "/block_end1"), display("/block_end1"), ...extra);
  return buildGraph(commands);
}

/** The same chain written out by hand: `testsrc1 → body… × iterations`, displaying the last. */
export function chainGraph(body: readonly (string | readonly [string, Readonly<Record<string, ParmValue>>])[], iterations: number): Graph {
  const commands: Command[] = [create("ffmpeg::testsrc::v1")];
  let previous = "/testsrc1";
  const counts = new Map<string, number>();
  for (let k = 0; k < iterations; k++) {
    for (const entry of body) {
      const [nodeType, parms] = typeof entry === "string" ? [entry, undefined] : entry;
      commands.push(create(nodeType, parms));
      const base = nodeType.split("::")[1] ?? nodeType;
      const count = (counts.get(base) ?? 0) + 1;
      counts.set(base, count);
      const path = `/${base}${String(count)}`;
      commands.push(wire(previous, path));
      previous = path;
    }
  }
  commands.push(display(previous));
  return buildGraph(commands);
}
