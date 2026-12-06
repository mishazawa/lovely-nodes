import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";
import { coreNodeTypes, createRegistry, type NodeTypeRegistry } from "@lovely-nodes/core";

/** The node types the playground offers: the ffmpeg adapter's, plus core's subnet types (ADR 0012). */
export const playgroundTypes: NodeTypeRegistry = createRegistry([...Object.values(ffmpegTypes), ...coreNodeTypes]);
