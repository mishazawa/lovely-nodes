// An operation declaration as a lovely-nodes node type: reference
// `sop::<name>::v1`, every input (and the multi-input) and the one output of port type `geometry`
// (ADR 0004, provisional). Nothing here restates inputs, parms or defaults.
import type { ButtonParmTemplate, InputPort, NodeType, NodeTypeRef, ValueParmTemplate } from "@lovely-nodes/core";
import type { ButtonDeclaration, OperationDeclaration, ParmDeclaration } from "../operations/index.js";

export const SOP_NAMESPACE = "sop";
export const GEOMETRY_PORT = "geometry";
/** The version every declaration is registered at until one changes incompatibly. */
export const FIRST_VERSION = 1;

export function nodeTypeRefOf(name: string, version: number = FIRST_VERSION): NodeTypeRef {
  return `${SOP_NAMESPACE}::${name}::v${version}`;
}

function parmTemplateOf(parm: ParmDeclaration): ValueParmTemplate {
  return {
    name: parm.name,
    label: parm.label,
    type: parm.kind,
    default: parm.default,
    help: parm.help,
    ...(parm.menu === undefined
      ? {}
      : { menuItems: parm.menu.map((item) => item.token), menuLabels: parm.menu.map((item) => item.label) }),
    ...(parm.range === undefined ? {} : { range: parm.range }),
    ...(parm.multiline === true ? { multiline: true } : {}),
  };
}

function buttonTemplateOf(button: ButtonDeclaration): ButtonParmTemplate {
  return { name: button.name, label: button.label, type: "button", help: button.help };
}

/** How many leading inputs are required: inputs are declared required-first, so count until the first optional one. */
function leadingRequired(declaration: OperationDeclaration): number {
  let count = 0;
  while (declaration.inputs[count]?.required === true) count++;
  return count;
}

export function nodeTypeOf(declaration: OperationDeclaration): NodeType {
  const inputs: InputPort[] = declaration.inputs.map((input) => ({
    accepts: [GEOMETRY_PORT],
    label: input.label,
    ...(input.help === undefined ? {} : { help: input.help }),
  }));
  return {
    type: nodeTypeRefOf(declaration.name),
    label: declaration.label,
    description: declaration.description,
    ...(declaration.aliases === undefined ? {} : { aliases: declaration.aliases }),
    inputs,
    ...(declaration.multiInput === undefined
      ? {}
      : { multiInput: { accepts: [GEOMETRY_PORT], label: declaration.multiInput.label, min: declaration.multiInput.min } }),
    outputs: [{ type: GEOMETRY_PORT, label: "Geometry" }],
    minInputs: leadingRequired(declaration),
    parms: [...declaration.parms.map(parmTemplateOf), ...(declaration.buttons ?? []).map(buttonTemplateOf)],
  };
}
