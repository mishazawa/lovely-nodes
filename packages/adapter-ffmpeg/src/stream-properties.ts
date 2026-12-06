import {
  effectiveSource,
  getNodeType,
  type Graph,
  type NodeTypeRef,
  type NodeTypeRegistry,
  type OutputRef,
  type ParmValue,
} from "@lovely-nodes/core";
import { evaluateExpression } from "./expression.js";
import { inputCountOf } from "./input-count.js";

/** A reduced fraction, such as a sample aspect ratio `1:1`. */
export type Ratio = { readonly num: number; readonly den: number };

/**
 * What the compiler knows about a video stream. A missing field is unknown: it never
 * produces a problem, only a known value that disagrees with another does.
 * `duration` (seconds) only feeds estimates, so after `trim` on an unknown input it is
 * the upper bound the trim allows.
 */
export type StreamProperties = {
  readonly w?: number;
  readonly h?: number;
  readonly sar?: Ratio;
  readonly fps?: number;
  readonly duration?: number;
};

const UNKNOWN: StreamProperties = {};

/** How a node type's output 0 follows from its parms and the properties reaching its inputs (in input order; `{}` for an empty one). */
export type StreamRule = (
  parms: Readonly<Record<string, ParmValue>>,
  inputs: readonly StreamProperties[],
) => StreamProperties;

export type StreamRules = Readonly<Record<NodeTypeRef, StreamRule>>;

/** The properties of any output in the graph, computed on demand and remembered. */
export type StreamLookup = (ref: OutputRef) => StreamProperties;

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) [x, y] = [y, x % y];
  return x;
}

export function ratio(num: number, den: number): Ratio {
  const divisor = gcd(num, den);
  return divisor === 0 ? { num, den } : { num: num / divisor, den: den / divisor };
}

export function formatRatio(value: Ratio): string {
  return `${String(value.num)}:${String(value.den)}`;
}

/** Leaves out undefined fields, so "unknown" always reads as a missing key. */
function known(properties: { [K in keyof StreamProperties]: StreamProperties[K] | undefined }): StreamProperties {
  const result: { -readonly [K in keyof StreamProperties]: StreamProperties[K] } = {};
  if (properties.w !== undefined) result.w = properties.w;
  if (properties.h !== undefined) result.h = properties.h;
  if (properties.sar !== undefined) result.sar = properties.sar;
  if (properties.fps !== undefined) result.fps = properties.fps;
  if (properties.duration !== undefined) result.duration = properties.duration;
  return result;
}

function positiveNumber(value: ParmValue | undefined): number | undefined {
  const number = typeof value === "number" ? value : typeof value === "string" ? evaluateExpression(value, {}) : undefined;
  return number !== undefined && number > 0 ? number : undefined;
}

/** `WxH` as in `size=320x240`; ffmpeg's named sizes (`hd1080`) stay unknown. */
function parseSize(value: ParmValue | undefined): { w: number; h: number } | undefined {
  const match = typeof value === "string" ? /^\s*([0-9]+)x([0-9]+)\s*$/.exec(value) : null;
  if (match === null) return undefined;
  return { w: Number(match[1]), h: Number(match[2]) };
}

/** `testsrc2`: size, rate and duration from its parms, square pixels. */
function generatorRule(parms: Readonly<Record<string, ParmValue>>): StreamProperties {
  const size = parseSize(parms["size"]);
  return known({ w: size?.w, h: size?.h, sar: ratio(1, 1), fps: positiveNumber(parms["rate"]), duration: positiveNumber(parms["duration"]) });
}

/** `hflip`, `vflip`, `drawtext`, and `overlay` (which follows its main input 0). */
function passThrough(_parms: Readonly<Record<string, ParmValue>>, inputs: readonly StreamProperties[]): StreamProperties {
  return inputs[0] ?? UNKNOWN;
}

/** Swaps width and height; the pixel aspect turns over with them. */
function transposeRule(_parms: Readonly<Record<string, ParmValue>>, inputs: readonly StreamProperties[]): StreamProperties {
  const input = inputs[0] ?? UNKNOWN;
  const sar = input.sar === undefined || input.sar.num === 0 ? input.sar : ratio(input.sar.den, input.sar.num);
  return known({ ...input, w: input.h, h: input.w, sar });
}

function fpsRule(parms: Readonly<Record<string, ParmValue>>, inputs: readonly StreamProperties[]): StreamProperties {
  return known({ ...(inputs[0] ?? UNKNOWN), fps: positiveNumber(parms["fps"]) });
}

/** Keeps `duration` seconds from `start` (0 = to the end). */
function trimRule(parms: Readonly<Record<string, ParmValue>>, inputs: readonly StreamProperties[]): StreamProperties {
  const input = inputs[0] ?? UNKNOWN;
  const start = typeof parms["start"] === "number" ? parms["start"] : 0;
  const limit = positiveNumber(parms["duration"]);
  const remaining = input.duration === undefined ? undefined : Math.max(0, input.duration - start);
  let duration: number | undefined;
  if (remaining === undefined) duration = limit;
  else duration = limit === undefined ? remaining : Math.min(limit, remaining);
  return known({ ...input, duration });
}

/** The variables ffmpeg gives `scale` and `crop` size expressions that we can know. */
function sizeVariables(input: StreamProperties): Record<string, number> {
  const variables: Record<string, number> = {};
  if (input.w !== undefined) {
    variables["iw"] = input.w;
    variables["in_w"] = input.w;
  }
  if (input.h !== undefined) {
    variables["ih"] = input.h;
    variables["in_h"] = input.h;
  }
  if (input.w !== undefined && input.h !== undefined) variables["a"] = input.w / input.h;
  return variables;
}

/**
 * Evaluates a `w`/`h` expression pair the way `scale` and `crop` do: `w` first, then `h`
 * (which may read `ow`/`out_w`), then `w` again if it needed `oh`/`out_h`. Values are
 * truncated to integers, as ffmpeg does.
 */
function evaluateSize(
  wText: ParmValue | undefined,
  hText: ParmValue | undefined,
  variables: Readonly<Record<string, number>>,
): { w: number | undefined; h: number | undefined } {
  const evaluate = (text: ParmValue | undefined, extra: Record<string, number>): number | undefined => {
    const value = evaluateExpression(String(text), { ...variables, ...extra });
    return value === undefined ? undefined : Math.trunc(value);
  };
  let w = evaluate(wText, {});
  const h = evaluate(hText, w === undefined ? {} : { ow: w, out_w: w });
  if (w === undefined && h !== undefined) w = evaluate(wText, { oh: h, out_h: h });
  return { w, h };
}

/** `a * b / c` rounded to the nearest integer, halves away from zero (ffmpeg's `av_rescale`). */
function rescale(a: number, b: number, c: number): number {
  const exact = (a * b) / c;
  return Math.sign(exact) * Math.round(Math.abs(exact));
}

/**
 * `scale`: `0` keeps the input size, `-n` keeps the aspect ratio rounded to a multiple
 * of n (`-1` any, `-2` even), both negative keep the input size. The pixel aspect
 * changes when the picture is stretched.
 */
function scaleRule(parms: Readonly<Record<string, ParmValue>>, inputs: readonly StreamProperties[]): StreamProperties {
  const input = inputs[0] ?? UNKNOWN;
  const raw = evaluateSize(parms["w"], parms["h"], sizeVariables(input));
  let w = raw.w;
  let h = raw.h;
  if (w === 0) w = input.w;
  if (h === 0) h = input.h;
  if (w !== undefined && h !== undefined && w < 0 && h < 0) {
    w = input.w;
    h = input.h;
  }
  if (w !== undefined && w < 0) {
    const factor = -w;
    w = h === undefined || input.w === undefined || input.h === undefined ? undefined : rescale(h, input.w, input.h * factor) * factor;
  }
  if (h !== undefined && h < 0) {
    const factor = -h;
    h = w === undefined || input.w === undefined || input.h === undefined ? undefined : rescale(w, input.h, input.w * factor) * factor;
  }
  if (w !== undefined && w <= 0) w = undefined;
  if (h !== undefined && h <= 0) h = undefined;

  let sar: Ratio | undefined;
  if (input.sar !== undefined && input.sar.num !== 0 && w !== undefined && h !== undefined && input.w !== undefined && input.h !== undefined) {
    sar = ratio(input.sar.num * h * input.w, input.sar.den * w * input.h);
  }
  return known({ ...input, w, h, sar });
}

/**
 * `crop`: the window's size. An odd size stays unknown, because ffmpeg rounds it down to
 * the chroma subsampling of a pixel format the compiler doesn't know.
 */
function cropRule(parms: Readonly<Record<string, ParmValue>>, inputs: readonly StreamProperties[]): StreamProperties {
  const input = inputs[0] ?? UNKNOWN;
  const size = evaluateSize(parms["w"], parms["h"], sizeVariables(input));
  const usable = (value: number | undefined): number | undefined =>
    value !== undefined && value > 0 && value % 2 === 0 ? value : undefined;
  return known({ ...input, w: usable(size.w), h: usable(size.h) });
}

/** `concat` takes its first segment's picture; its duration is the segments' sum when all are known. */
function concatRule(_parms: Readonly<Record<string, ParmValue>>, inputs: readonly StreamProperties[]): StreamProperties {
  const first = inputs[0] ?? UNKNOWN;
  let duration: number | undefined = 0;
  for (const input of inputs) {
    duration = duration === undefined || input.duration === undefined ? undefined : duration + input.duration;
  }
  return known({ ...first, duration: inputs.length === 0 ? undefined : duration });
}

/** The ffmpeg adapter's rules. A type without one (`input`, audio nodes) gives unknown properties. */
export const ffmpegStreamRules: StreamRules = {
  "ffmpeg::testsrc::v1": generatorRule,
  "ffmpeg::hflip::v1": passThrough,
  "ffmpeg::vflip::v1": passThrough,
  "ffmpeg::drawtext::v1": passThrough,
  "ffmpeg::overlay::v1": passThrough,
  "ffmpeg::transpose::v1": transposeRule,
  "ffmpeg::fps::v1": fpsRule,
  "ffmpeg::trim::v1": trimRule,
  "ffmpeg::scale::v1": scaleRule,
  "ffmpeg::crop::v1": cropRule,
  "ffmpeg::concat::v1": concatRule,
};

/**
 * Infers stream properties over a graph, following bypassed nodes as compile does
 * (core's `effectiveSource`). Only output 0 of a node has properties; others are unknown.
 * A rule sees its fixed inputs by index and its multi-input's streams after them, in order.
 * Assumes no loops (compile has already checked).
 */
export function inferStreams(graph: Graph, types: NodeTypeRegistry, rules: StreamRules): StreamLookup {
  const memo = new Map<string, StreamProperties>();

  function propertiesOf(ref: OutputRef): StreamProperties {
    const key = `${ref.node}#o${String(ref.output)}`;
    const remembered = memo.get(key);
    if (remembered !== undefined) return remembered;
    const node = graph.nodes[ref.node];
    const rule = node === undefined || ref.output !== 0 || !Object.hasOwn(rules, node.type) ? undefined : rules[node.type];
    let result = UNKNOWN;
    const nodeType = node === undefined ? undefined : getNodeType(types, node.type);
    if (node !== undefined && rule !== undefined && nodeType !== undefined) {
      const inputs: StreamProperties[] = [];
      const inputCount = inputCountOf(graph, types, ref.node);
      for (let input = 0; input < inputCount; input++) {
        const source = effectiveSource(graph, { node: ref.node, input });
        // A multi-input wire fed nothing (through a bypass) is left out, as compile leaves it out of N.
        if (source === undefined && input >= nodeType.inputs.length) continue;
        inputs.push(source === undefined ? UNKNOWN : propertiesOf(source));
      }
      result = rule(node.parms, inputs);
    }
    memo.set(key, result);
    return result;
  }

  return propertiesOf;
}
