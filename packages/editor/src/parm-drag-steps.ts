import { declaredParm, getNodeType, isFixedParm, type Command, type Graph, type NodeTypeRegistry, type Path } from "@lovely-nodes/core";
import type { ParmDrag } from "./gesture-phases.js";
import type { StepInput, StepResult } from "./intent-steps.js";
import type { ParmDragIntent } from "./intents.js";
import { panelEditCommands, plainParmValue } from "./parm-edit.js";

/** What a parm drag step reads: a one-shot step's input and the running parm drag (null when none runs). */
export type ParmDragStepInput = StepInput & { readonly drag: ParmDrag | null };

/**
 * A parm drag step's result: a one-shot step's result plus the drag the
 * gesture goes on with; null when no parm drag runs after the step (a refused
 * start, or the release).
 */
export type ParmDragStepResult = StepResult & { readonly drag: ParmDrag | null };

/**
 * The pure step of a slider, ladder or ramp key intent (ADR 0019, "Parameter
 * panel"; several parms of one node, ADR 0042).
 * The start checks that the parm can be set and starts the drag, changing
 * nothing; a step is the `parm/set` its input means (none when it is the
 * value the parm already holds, or not a value of the parm's kind: a drag
 * never makes an expression); the end
 * stops the drag. The editor store never calls a step or end without a parm
 * drag, nor a start while a gesture runs.
 */
export function parmDragStep(input: ParmDragStepInput, intent: ParmDragIntent): ParmDragStepResult {
  const { state, graph, types, drag } = input;
  switch (intent.type) {
    case "parm/drag-start": {
      const node = graph.nodes[intent.path];
      if (node === undefined) return refused(input, `No node at ${intent.path}`);
      const parms = "parms" in intent ? intent.parms : [intent.parm];
      if (parms.length === 0) return refused(input, "No parm to drag");
      for (const parm of parms) {
        if (templateOf(graph, types, intent.path, parm) === undefined) return refused(input, `${intent.path} has no parm ${parm}`);
        if (isFixedParm(node.type, parm)) return refused(input, `${parm} is set when the node is created`);
      }
      return { state, transaction: null, message: null, drag: { kind: "parm", path: intent.path, parms } };
    }
    case "parm/drag-step": {
      if (drag === null) return { state, transaction: null, message: null, drag };
      const inputs = "inputs" in intent ? intent.inputs : [intent.input];
      const commands: Command[] = [];
      drag.parms.forEach((parm, index) => {
        const text = inputs[index];
        const template = templateOf(graph, types, drag.path, parm);
        if (text === undefined || template === undefined || plainParmValue(template, text) === null) return;
        commands.push(...(panelEditCommands(graph, types, drag.path, { kind: "parm", parm, input: text }) ?? []));
      });
      return { state, transaction: commands.length === 0 ? null : commands, message: null, drag };
    }
    case "parm/drag-end":
      return { state, transaction: null, message: null, drag: null };
  }
}

function refused(input: ParmDragStepInput, message: string): ParmDragStepResult {
  return { state: input.state, transaction: null, message, drag: null };
}

/** The declared parm `parm` of the node at `path` (a tuple component or multiparm instance parm too). */
function templateOf(graph: Graph, types: NodeTypeRegistry, path: Path, parm: string) {
  const node = graph.nodes[path];
  const nodeType = node === undefined ? undefined : getNodeType(types, node.type);
  return nodeType === undefined || node === undefined ? undefined : declaredParm(nodeType, node.parms, parm)?.template;
}
