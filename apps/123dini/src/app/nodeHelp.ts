// Node help in the app (#30): a node type's page and the index of all of them, read
// from the operations' declarations, the same source as docs/nodes/sop.md. Pure: plain
// data that helpDialog.ts draws.
import type { OperationDeclaration, ParmDeclaration } from "../operations/index.js";

export type HelpRow = { readonly label: string; readonly name: string; readonly kind: string; readonly default: string; readonly help: string };

export type HelpPage = {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputs: readonly { readonly label: string; readonly required: boolean; readonly help: string }[];
  readonly parms: readonly HelpRow[];
  /** Each multiparm: its count, then the parms of one instance (`#` is the instance number). */
  readonly multiparms: readonly { readonly count: HelpRow; readonly parms: readonly HelpRow[] }[];
  readonly buttons: readonly { readonly label: string; readonly help: string }[];
};

export type HelpIndexEntry = { readonly name: string; readonly title: string; readonly summary: string };

export function nodeHelpPage(declaration: OperationDeclaration): HelpPage {
  const inputs = declaration.inputs.map((input) => ({ label: input.label, required: input.required, help: input.help ?? "" }));
  const multi = declaration.multiInput;
  return {
    name: declaration.name,
    title: declaration.label,
    description: declaration.description,
    inputs: multi === undefined ? inputs : [...inputs, { label: `${multi.label} (any number of wires, at least ${multi.min})`, required: multi.min > 0, help: "" }],
    parms: helpRows(declaration.parms),
    multiparms: (declaration.multiparms ?? []).map((multiparm) => ({
      count: { label: multiparm.label, name: multiparm.name, kind: "int", default: String(multiparm.default), help: multiparm.help },
      parms: helpRows(multiparm.parms),
    })),
    buttons: (declaration.buttons ?? []).map((button) => ({ label: button.label, help: button.help })),
  };
}

/** Every node type by title, each with the first sentence of its description. */
export function nodeHelpIndex(declarations: readonly OperationDeclaration[]): HelpIndexEntry[] {
  return declarations
    .map((declaration) => ({ name: declaration.name, title: declaration.label, summary: firstSentence(declaration.description) }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** One row per parm, the components of a vector parm (`tx ty tz`) together as one. */
function helpRows(parms: readonly ParmDeclaration[]): HelpRow[] {
  const rows: HelpRow[] = [];
  for (let i = 0; i < parms.length; i++) {
    const parm = parms[i] as ParmDeclaration;
    const tuple = parm.tuple;
    if (tuple === undefined) {
      rows.push({ label: parm.label, name: parm.name, kind: parm.kind, default: defaultText(parm), help: parm.help });
      continue;
    }
    const components = [parm];
    while (parms[i + 1]?.tuple?.name === tuple.name) components.push(parms[++i] as ParmDeclaration);
    rows.push({
      label: tuple.label,
      name: tuple.name,
      kind: `${parm.kind}×${components.length}`,
      default: components.map(defaultText).join(", "),
      help: parm.help,
    });
  }
  return rows;
}

function defaultText(parm: ParmDeclaration): string {
  const value = parm.default;
  if (parm.kind === "menu") return parm.menu?.find((item) => item.token === value)?.label ?? String(value);
  if (parm.kind === "toggle") return value === true ? "on" : "off";
  if (value === "") return "(empty)";
  return String(value);
}

function firstSentence(text: string): string {
  const end = text.search(/\.(\s|$)/);
  return end < 0 ? text : text.slice(0, end + 1);
}
