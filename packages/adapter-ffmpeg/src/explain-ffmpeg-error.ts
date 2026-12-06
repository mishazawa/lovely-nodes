import { ROOT, nameOf, parentOf, type Path } from "@lovely-nodes/core";
import type { CompileResult, FilterSource, PadSource, SourceMap } from "./compile-result.js";
import { formatRatio } from "./stream-properties.js";

/** ffmpeg's log prefix for a filter: `[crop@crop1 @ 0x6000012c4000] `. */
const FILTER_PREFIX = /^\[([A-Za-z0-9_]+@[A-Za-z0-9_.]+) @ 0x[0-9a-fA-F]+\] (.*)$/;

/** A filter instance mentioned in the message itself, as in "Failed to configure output pad on concat@concat1". */
const INSTANCE_MENTION = /\b[A-Za-z0-9_]+@[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*\b/g;

/** concat's "Input link inN:v0 parameters (size WxH, SAR a:b) do not match the corresponding output link ... (WxH, SAR a:b)". */
const CONCAT_MISMATCH =
  /^Input link in(\d+):[va]\d+ parameters \(size (\d+)x(\d+), SAR (\d+):(\d+)\) do not match the corresponding output link \S+ parameters \((\d+)x(\d+), SAR (\d+):(\d+)\)/;

/** A node as a message names it: a root node by its name, a node inside a subnet by its path (`/grade/crop1`). */
function nodeLabel(path: Path): string {
  return parentOf(path) === ROOT ? nameOf(path) : path;
}

/**
 * How a filter instance reads in a message: its node's name, or which output a split
 * fans out. A node a rewrite pass created also names the user nodes it replaces:
 * `hflip1_fused (hflip1, transpose1, vflip1)`.
 */
function describeSource(source: FilterSource): string {
  const replaced = source.origins === undefined ? "" : ` (${source.origins.map(nodeLabel).join(", ")})`;
  const name = `${nodeLabel(source.node)}${replaced}`;
  return source.role === "split" ? `split of ${name}` : name;
}

function padLabel(pad: PadSource): string {
  return `input ${String(pad.input)} (${nodeLabel(pad.node)})`;
}

/**
 * The concat segment the mismatch is about. ffmpeg's pad name says which segment when it
 * is past the first (some versions always say `in0`); otherwise the one later segment whose
 * known size and SAR are what ffmpeg reports.
 */
function mismatchedPad(source: FilterSource, segment: number, size: string, sar: string): PadSource | undefined {
  if (segment > 0) return source.inputs[segment];
  const candidates = source.inputs.slice(1).filter((pad) => {
    const { w, h, sar: padSar } = pad.stream;
    if (w === undefined || h === undefined || `${String(w)}x${String(h)}` !== size) return false;
    return padSar === undefined || formatRatio(padSar) === sar;
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** `concat1, input 2 (crop1): size 160x120 ≠ 320x240`, adding the SAR when that differs too. */
function explainConcatMismatch(name: string, source: FilterSource, match: RegExpExecArray): string {
  const [, segment, w, h, sarNum, sarDen, outW, outH, outSarNum, outSarDen] = match;
  const size = `${w ?? ""}x${h ?? ""}`;
  const outSize = `${outW ?? ""}x${outH ?? ""}`;
  const sar = `${sarNum ?? ""}:${sarDen ?? ""}`;
  const outSar = `${outSarNum ?? ""}:${outSarDen ?? ""}`;
  const differences: string[] = [];
  if (size !== outSize) differences.push(`size ${size} ≠ ${outSize}`);
  if (sar !== outSar) differences.push(`SAR ${sar} ≠ ${outSar}`);
  const pad = mismatchedPad(source, Number(segment), size, sar);
  const where = pad === undefined ? `${name}, a segment` : `${name}, ${padLabel(pad)}`;
  return `${where}: ${differences.join(", ")}`;
}

/** Replaces each filter instance the source map knows with its graph name. */
function nameInstances(text: string, sourceMap: SourceMap): string {
  return text.replace(INSTANCE_MENTION, (instance) => {
    const source = Object.hasOwn(sourceMap, instance) ? sourceMap[instance] : undefined;
    return source === undefined ? instance : describeSource(source);
  });
}

function explainLine(line: string, sourceMap: SourceMap): string {
  const prefixed = FILTER_PREFIX.exec(line);
  const instance = prefixed?.[1];
  const message = prefixed?.[2];
  const source = instance !== undefined && Object.hasOwn(sourceMap, instance) ? sourceMap[instance] : undefined;
  if (source === undefined || message === undefined) return nameInstances(line, sourceMap);

  const name = describeSource(source);
  const mismatch = CONCAT_MISMATCH.exec(message);
  if (mismatch !== null) return explainConcatMismatch(name, source, mismatch);
  return `${name}: ${nameInstances(message, sourceMap)}`;
}

/**
 * ffmpeg's stderr in graph terms: lines from a filter the compile emitted name its node
 * (`concat1: Failed to configure output pad on concat1`), and concat's size/SAR mismatch
 * names the segment (`concat1, input 2 (crop1): size 160x120 ≠ 320x240`). Every other
 * line passes through unchanged; blank lines are dropped. Pure; it never runs ffmpeg.
 */
export function explainFfmpegError(stderr: string, compiled: CompileResult): string[] {
  const lines = stderr.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (!compiled.ok) return lines;
  return lines.map((line) => explainLine(line, compiled.sourceMap));
}
