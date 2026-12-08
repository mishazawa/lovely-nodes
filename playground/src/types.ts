import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";
import { coreNodeTypes, createRegistry, type NodeType, type NodeTypeRegistry } from "@lovely-nodes/core";
import { withIcon } from "./icons.js";

/** Default node colours the playground gives some types (ADR 0033): the file writer stands out. */
export const TYPE_COLOURS: Readonly<Record<string, string>> = { "ffmpeg::output::v1": "#2f6b55" };

function withColour(nodeType: NodeType): NodeType {
  const colour = TYPE_COLOURS[nodeType.type];
  return colour === undefined ? nodeType : { ...nodeType, colour };
}

/**
 * The node types the playground offers: the ffmpeg adapter's, plus core's types: subnets and dots (ADR 0012, 0015),
 * each with the playground's own icon id where it has one (ADR 0032) and its default colours.
 */
export const playgroundTypes: NodeTypeRegistry = createRegistry(
  [...Object.values(ffmpegTypes), ...coreNodeTypes].map((nodeType) => withColour(withIcon(nodeType))),
);
