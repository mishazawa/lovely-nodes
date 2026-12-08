import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";
import { coreNodeTypes, createRegistry, type NodeShape, type NodeType, type NodeTypeRegistry } from "@lovely-nodes/core";
import { demoNodeTypes } from "./demo-types.js";
import { withIcon } from "./icons.js";

/** Default node colours the playground gives some types (ADR 0033): the file writer stands out. */
export const TYPE_COLOURS: Readonly<Record<string, string>> = { "ffmpeg::output::v1": "#2f6b55" };

/** Default node shapes the playground gives some types (ADR 0034): the file writer ends a chain. */
export const TYPE_SHAPES: Readonly<Record<string, NodeShape>> = { "ffmpeg::output::v1": "funnel-down" };

function withLooks(nodeType: NodeType): NodeType {
  const colour = TYPE_COLOURS[nodeType.type];
  const shape = TYPE_SHAPES[nodeType.type];
  return {
    ...nodeType,
    ...(colour === undefined ? {} : { colour }),
    ...(shape === undefined ? {} : { shape }),
  };
}

/**
 * The node types the playground offers: the ffmpeg adapter's, plus core's types: subnets and dots (ADR 0012, 0015),
 * each with the playground's own icon id where it has one (ADR 0032) and its default colours and shapes, plus the
 * demo types that show every parm kind and node look (`demo-types.ts`; nothing compiles them).
 */
export const playgroundTypes: NodeTypeRegistry = createRegistry([
  ...[...Object.values(ffmpegTypes), ...coreNodeTypes].map((nodeType) => withLooks(withIcon(nodeType))),
  ...demoNodeTypes,
]);
