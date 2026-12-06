import { coreNodeTypes, createRegistry, type NodeTypeRegistry } from "@lovely-nodes/core";
import { types } from "./fixtures.js";

/** The test types, core's types (dots, subnets) and a node with two outputs: audio first, then video. */
export const insertTypes: NodeTypeRegistry = createRegistry([
  ...Object.values(types),
  ...coreNodeTypes,
  { type: "test::split::v1", inputs: [{ accepts: ["video"] }], outputs: [{ type: "audio" }, { type: "video" }], parms: [] },
  { type: "test::sink::v1", inputs: [{ accepts: ["video"] }], outputs: [], parms: [] },
]);
