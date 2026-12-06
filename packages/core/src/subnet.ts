import type { CommandError } from "./command-error.js";
import { dotNodeType } from "./dot.js";
import type { Graph, GraphNode, ParmValue } from "./graph.js";
import { nodesIn } from "./network.js";
import type { InputPort, NodeType, NodeTypeRef, OutputPort } from "./node-type.js";
import type { Path } from "./path.js";

/** A node that contains a network of its own (ADR 0012, 0014). */
export const SUBNET_TYPE: NodeTypeRef = "core::subnet::v1";
/** Inside a subnet, stands for the subnet input named by its parm `input` (1-based). */
export const SUBNET_INPUT_TYPE: NodeTypeRef = "core::subnet_input::v1";
/** Inside a subnet, what feeds it is the subnet output named by its parm `output` (1-based). */
export const SUBNET_OUTPUT_TYPE: NodeTypeRef = "core::subnet_output::v1";

/** Fewest ports a subnet has; also the defaults of its `inputs` and `outputs` parms. */
export const MIN_SUBNET_INPUTS = 4;
export const MIN_SUBNET_OUTPUTS = 1;

/** Subnet parms that fix its port counts; set only in `node/create`. */
const PORT_COUNT_MINIMUMS: Readonly<Record<string, number>> = {
  inputs: MIN_SUBNET_INPUTS,
  outputs: MIN_SUBNET_OUTPUTS,
};

const ANY_INPUT: InputPort = { accepts: ["*"] };
const ANY_OUTPUT: OutputPort = { type: "*" };

/** The node types core itself provides (subnets and dots). Register them next to an adapter's types. */
export const coreNodeTypes: readonly NodeType[] = [
  {
    type: SUBNET_TYPE,
    label: "Subnetwork",
    description: "A node with a network of its own inside. Dive in to edit it; its inputs and outputs are the Subnet Input and Subnet Output nodes inside.",
    aliases: ["group"],
    // The defaults; `portsOf` gives a subnet its ports from its parms.
    inputs: [ANY_INPUT, ANY_INPUT, ANY_INPUT, ANY_INPUT],
    outputs: [ANY_OUTPUT],
    minInputs: 0,
    parms: [
      { name: "inputs", label: "Inputs", type: "int", default: MIN_SUBNET_INPUTS, help: "How many inputs the subnet has; fixed when it is created." },
      { name: "outputs", label: "Outputs", type: "int", default: MIN_SUBNET_OUTPUTS, help: "How many outputs the subnet has; fixed when it is created." },
    ],
  },
  {
    type: SUBNET_INPUT_TYPE,
    label: "Subnet Input",
    description: "Inside a subnet, stands for one of the subnet's inputs: wires from it carry what is plugged into that input outside.",
    inputs: [],
    outputs: [ANY_OUTPUT],
    parms: [{ name: "input", label: "Input", type: "int", default: 1, help: "Which of the subnet's inputs this node stands for, counted from 1." }],
  },
  {
    type: SUBNET_OUTPUT_TYPE,
    label: "Subnet Output",
    description: "Inside a subnet, what is wired into it is what the subnet outputs. Without one, the subnet outputs its display node.",
    inputs: [ANY_INPUT],
    outputs: [],
    // Like a bypassed node, it passes on what it gets: an empty input is reported by
    // whatever consumes the subnet's output.
    minInputs: 0,
    parms: [{ name: "output", label: "Output", type: "int", default: 1, help: "Which of the subnet's outputs this node feeds, counted from 1." }],
  },
  dotNodeType,
];

export function isSubnet(node: Pick<GraphNode, "type"> | undefined): boolean {
  return node?.type === SUBNET_TYPE;
}

/** Whether `node` stands for a subnet port inside the subnet: a `subnet_input` or `subnet_output`. */
export function isSubnetBoundary(node: Pick<GraphNode, "type">): boolean {
  return node.type === SUBNET_INPUT_TYPE || node.type === SUBNET_OUTPUT_TYPE;
}

/**
 * How many inputs and outputs a subnet has, from its parms. A missing or non-integer
 * value counts as the default, and a value below the minimum as the minimum.
 */
export function subnetPortCounts(parms: Readonly<Record<string, ParmValue>>): { inputs: number; outputs: number } {
  return {
    inputs: portCount(parms["inputs"], MIN_SUBNET_INPUTS),
    outputs: portCount(parms["outputs"], MIN_SUBNET_OUTPUTS),
  };
}

function portCount(value: ParmValue | undefined, minimum: number): number {
  return typeof value === "number" && Number.isInteger(value) ? Math.max(minimum, value) : minimum;
}

/** The ports of a subnet with these parms: every input optional, everything typed `*`. */
export function subnetPorts(
  parms: Readonly<Record<string, ParmValue>>,
): Pick<NodeType, "inputs" | "outputs" | "minInputs"> {
  const counts = subnetPortCounts(parms);
  const inputs: InputPort[] = [];
  for (let index = 0; index < counts.inputs; index++) inputs.push(ANY_INPUT);
  const outputs: OutputPort[] = [];
  for (let index = 0; index < counts.outputs; index++) outputs.push(ANY_OUTPUT);
  return { inputs, outputs, minInputs: 0 };
}

/** Refuses port-count parms below their minimum when a subnet is created. */
export function checkSubnetParms(parms: Readonly<Record<string, ParmValue>>): CommandError | undefined {
  for (const [parm, minimum] of Object.entries(PORT_COUNT_MINIMUMS)) {
    const value = parms[parm];
    if (typeof value === "number" && value < minimum) return { type: "parm-out-of-range", parm, value, min: minimum };
  }
  return undefined;
}

/** Whether `parm` of a node of type `nodeType` is fixed at creation, so `parm/set` refuses it. */
export function isFixedParm(nodeType: NodeTypeRef, parm: string): boolean {
  return nodeType === SUBNET_TYPE && Object.hasOwn(PORT_COUNT_MINIMUMS, parm);
}

/**
 * The `subnet_output` inside `subnet` standing for its output `output` (0-based), the
 * first by path when several do; undefined when none does.
 */
export function subnetOutputNode(graph: Graph, subnet: Path, output: number): Path | undefined {
  for (const path of nodesIn(graph, subnet)) {
    const node = graph.nodes[path];
    if (node?.type === SUBNET_OUTPUT_TYPE && node.parms["output"] === output + 1) return path;
  }
  return undefined;
}
