import { ffmpegTypes } from "@lovely-nodes/adapter-ffmpeg";
import { coreNodeTypes, createRegistry, type NodeTypeRegistry } from "@lovely-nodes/core";

/** The node types the playground offers: the ffmpeg adapter's, plus core's types: subnets and dots (ADR 0012, 0015). */
export const playgroundTypes: NodeTypeRegistry = createRegistry([...Object.values(ffmpegTypes), ...coreNodeTypes]);
