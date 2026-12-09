// An operation declaration as a lovely-nodes node type: reference
// `sop::<name>::v1`, every input (and the multi-input) and the one output of port type `geometry`
// (ADR 0004, provisional). Nothing here restates inputs, parms or defaults.
import type { ButtonParmTemplate, InputPort, MultiParmTemplate, NodeType, NodeTypeRef, ValueParmTemplate } from "@lovely-nodes/core";
import type { ButtonDeclaration, MultiParmDeclaration, OperationDeclaration, ParmDeclaration } from "../operations/index.js";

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
    // Group names are added to the pattern or taken out of it, as several can be named.
    ...(parm.groupMenu === true ? { menu: "toggle" as const } : {}),
  };
}

/**
 * The parm templates of the declaration's parms: each run of a vector parm's
 * components becomes one tuple template (stored under the same names), the rest one
 * template each.
 */
function parmTemplatesOf(parms: readonly ParmDeclaration[]): ValueParmTemplate[] {
  const out: ValueParmTemplate[] = [];
  for (let i = 0; i < parms.length; i++) {
    const parm = parms[i] as ParmDeclaration;
    const run = tupleRun(parms, i);
    if (run === undefined) {
      out.push(parmTemplateOf(parm));
      continue;
    }
    out.push({
      ...parmTemplateOf(parm),
      name: run.name,
      label: run.label,
      size: run.components.length as 2 | 3 | 4,
      defaults: run.components.map((component) => Number(component.default)),
    });
    i += run.components.length - 1;
  }
  return out;
}

const AXES = ["x", "y", "z", "w"] as const;

/** The tuple starting at `parms[i]`: its x, y, … components in order, named `<name>x` …; undefined when `parms[i]` starts none. */
function tupleRun(parms: readonly ParmDeclaration[], i: number): { name: string; label: string; components: ParmDeclaration[] } | undefined {
  const first = parms[i];
  const tuple = first?.tuple;
  if (first === undefined || tuple === undefined || first.name !== `${tuple.name}x`) return undefined;
  const components: ParmDeclaration[] = [];
  for (const axis of AXES) {
    const parm = parms[i + components.length];
    if (parm?.tuple?.name !== tuple.name || parm.name !== `${tuple.name}${axis}`) break;
    components.push(parm);
  }
  return components.length >= 2 ? { ...tuple, components } : undefined;
}

function multiparmTemplateOf(multi: MultiParmDeclaration): MultiParmTemplate {
  return { name: multi.name, label: multi.label, type: "multi", default: multi.default, help: multi.help, parms: parmTemplatesOf(multi.parms) };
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
    parms: [...parmTemplatesOf(declaration.parms), ...(declaration.multiparms ?? []).map(multiparmTemplateOf), ...(declaration.buttons ?? []).map(buttonTemplateOf)],
    // Begin, metadata and end of a For-Each loop (ADR 0021): lovely-nodes checks the structure, the cook runs it.
    ...(declaration.block === undefined ? {} : { block: declaration.block }),
  };
}
