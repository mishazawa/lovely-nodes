import { isExpression, type ParmValue } from "./graph.js";
import { baseNameOfType } from "./naming.js";
import { isTuple, tupleSuffixes } from "./declared-parms.js";
import { defaultRampKeys, rampBlock } from "./ramp.js";
import { holdsValue, type InputPort, type NodeType, type ParmTemplate, type UnfoldedParmTemplate } from "./node-type.js";

export type NodeReferenceOptions = {
  /** The page's heading, e.g. `ffmpeg nodes`. */
  readonly title: string;
  /** A paragraph under the heading. */
  readonly intro?: string;
};

/**
 * A Markdown reference page for `nodeTypes`, in the order given: an index
 * table, then one section per type with its description, inputs, outputs and
 * parms. Built from the types' `label`, `description`, `aliases` and the
 * `help` of parms and ports, so an adapter's reference cannot drift from its code.
 */
export function nodeReferenceMarkdown(nodeTypes: readonly NodeType[], options: NodeReferenceOptions): string {
  const lines: string[] = [`# ${options.title}`, ""];
  if (options.intro !== undefined) lines.push(options.intro, "");

  lines.push("| Node | Name | Tab | What it does |", "|---|---|---|---|");
  for (const nodeType of nodeTypes) {
    const label = labelOf(nodeType);
    const anchor = anchorOf(label);
    lines.push(`| [${label}](#${anchor}) | \`${baseNameOfType(nodeType.type)}\` | ${tabCell(label)} | ${cell(firstSentence(nodeType.description ?? ""))} |`);
  }
  lines.push("");

  for (const nodeType of nodeTypes) lines.push(...typeSection(nodeType));
  return lines.join("\n");
}

/** The initials of a label's words, lower case: `Copy to Points` → `ctp`. */
export function labelInitials(label: string): string {
  return initialsOf(label);
}

function typeSection(nodeType: NodeType): string[] {
  const label = labelOf(nodeType);
  const name = baseNameOfType(nodeType.type);
  const lines = [`## ${label}`, ""];
  const finds: string[] = [];
  for (const text of [tabInitials(label), name, ...(nodeType.aliases ?? [])]) {
    if (text !== "" && !finds.includes(text)) finds.push(text);
  }
  const findsText = finds.map((text) => `\`${text}\``).join(", ");
  lines.push(`\`${nodeType.type}\` · new nodes are named \`${name}1\`, \`${name}2\`, … · Tab finds it by ${findsText}`, "");
  if (nodeType.description !== undefined) lines.push(nodeType.description, "");

  lines.push(...inputLines(nodeType));
  if (nodeType.outputs.length === 0) {
    lines.push("**Outputs:** none.", "");
  } else {
    lines.push("**Outputs:**", "");
    nodeType.outputs.forEach((port, index) => {
      lines.push(`- ${index}: ${port.label === undefined ? "" : `${port.label}, `}${port.type}${helpText(port.help)}`);
    });
    lines.push("");
  }

  if (nodeType.parms.length === 0) {
    lines.push("**Parms:** none.", "");
  } else {
    lines.push("**Parms:**", "", "| Parm | Name | Kind | Default | What it does |", "|---|---|---|---|---|");
    lines.push(...parmRows(nodeType.parms, ""));
    lines.push("");
  }
  return lines;
}

function inputLines(nodeType: NodeType): string[] {
  const required = nodeType.minInputs ?? nodeType.inputs.length;
  const lines: string[] = [];
  nodeType.inputs.forEach((port, index) => {
    const name = port.label === undefined ? "" : `${port.label}, `;
    lines.push(`- ${index}: ${name}${acceptsText(port)}${index < required ? ", required" : ", optional"}${helpText(port.help)}`);
  });
  const multi = nodeType.multiInput;
  if (multi !== undefined) {
    const min = multi.min ?? 0;
    const name = multi.label === undefined ? "" : `${multi.label}, `;
    const count = min > 0 ? `at least ${String(min)}` : "any number";
    lines.push(`- ${String(nodeType.inputs.length)} on: multi-input, ${name}${count} of ${acceptsText(multi)}, in wire order${helpText(multi.help)}`);
  }
  if (lines.length === 0) return ["**Inputs:** none.", ""];
  return ["**Inputs:**", "", ...lines, ""];
}

/** A port's help after its description, on the same list line. */
function helpText(help: string | undefined): string {
  return help === undefined ? "" : ` — ${cell(help)}`;
}

function acceptsText(port: InputPort): string {
  return port.accepts.includes("*") ? "anything" : port.accepts.join(" or ");
}

/**
 * The table rows of `parms`, folders opened (ADR 0040): each parm's label carries
 * the labels of the folders holding it (`Noise ▸ Height`), and a multiparm's block
 * follows it, one row per child (ADR 0029).
 */
function parmRows(parms: readonly ParmTemplate[], folders: string): string[] {
  const lines: string[] = [];
  for (const parm of parms) {
    if (parm.type === "folder") {
      lines.push(...parmRows(parm.parms, `${folders}${parm.label} ▸ `));
      continue;
    }
    lines.push(parmRow(parm, folders));
    if (parm.type === "multi") for (const child of parm.parms) lines.push(parmRow(child, folders));
    // A ramp's generated block (ADR 0042) follows it the same way.
    if (parm.type === "ramp") for (const child of rampBlock(parm).parms) lines.push(parmRow(child, folders));
  }
  return lines;
}

/** One parm's table row: label (after its folders), stored name, kind (a tuple with its size), default, help. */
function parmRow(parm: UnfoldedParmTemplate, folders: string): string {
  let kind: string = holdsValue(parm) && isTuple(parm) ? `${parm.type}×${String(tupleSuffixes(parm).length)}` : parm.type;
  if (parm.type === "ramp") kind = `ramp (${parm.ramp})`;
  let fallback = "none";
  if (holdsValue(parm)) fallback = parm.defaults === undefined ? defaultText(parm.default) : parm.defaults.map((value) => defaultText(value)).join(", ");
  if (parm.type === "multi") fallback = String(parm.default ?? 0);
  if (parm.type === "ramp") fallback = `${String(defaultRampKeys(parm).length)} keys`;
  return `| ${cell(folders + (parm.label ?? parm.name))} | \`${parm.name}\` | ${kind} | ${fallback} | ${cell(parmHelp(parm))} |`;
}

/** The parm's help, followed by its menu choices when it is a menu. */
function parmHelp(parm: ParmTemplate): string {
  const parts: string[] = [];
  if (parm.help !== undefined) parts.push(parm.help);
  if (parm.type === "button") parts.push("A button: pressing it tells the host, which does the work.");
  if (parm.type === "ramp") parts.push("A ramp: its number of keys, then the block below once per key, `#` standing for the key number from 1.");
  if (parm.type === "multi") parts.push("A multiparm: its count, then the block below once per instance, `#` standing for the instance number from 1.");
  if (holdsValue(parm) && parm.type === "color") {
    parts.push(`A colour, stored as ${tupleSuffixes(parm).map((suffix) => `\`${parm.name}${suffix}\``).join(", ")}.`);
  } else if (holdsValue(parm) && parm.size !== undefined) {
    parts.push(`A tuple, stored as \`${parm.name}x\`, \`${parm.name}y\`… .`);
  }
  if (parm.type === "menu" && parm.menuItems !== undefined) {
    const choices = parm.menuItems.map((token, index) => {
      const label = parm.menuLabels?.[index];
      return label === undefined || label === token ? `\`${token}\`` : `\`${token}\` (${label})`;
    });
    parts.push(`One of ${choices.join(", ")}.`);
  }
  // Disable When / Hide When as written (ADR 0041).
  if (parm.disableWhen !== undefined) parts.push(`Disabled when \`${parm.disableWhen}\`.`);
  if (parm.hideWhen !== undefined) parts.push(`Hidden when \`${parm.hideWhen}\`.`);
  return parts.join(" ");
}

function defaultText(value: ParmValue): string {
  if (isExpression(value)) return `expression \`${cell(value.expr)}\``;
  if (typeof value === "string") return value === "" ? "(empty)" : `\`${cell(value)}\``;
  return `\`${String(value)}\``;
}

/** The initials worth typing in the Tab menu: only for a label of two or more words. */
function tabInitials(label: string): string {
  const initials = initialsOf(label);
  return initials.length >= 2 ? initials : "";
}

function tabCell(label: string): string {
  const initials = tabInitials(label);
  return initials === "" ? "" : `\`${initials}\``;
}

function labelOf(nodeType: NodeType): string {
  return nodeType.label ?? baseNameOfType(nodeType.type);
}

function initialsOf(label: string): string {
  let initials = "";
  for (const word of label.toLowerCase().split(/[^a-z0-9]+/)) {
    if (word !== "") initials += word[0];
  }
  return initials;
}

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to dashes. */
function anchorOf(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9 _-]/g, "")
    .replace(/ /g, "-");
}

function firstSentence(text: string): string {
  const end = text.search(/\.(\s|$)/);
  return end === -1 ? text : text.slice(0, end + 1);
}

/** Keeps a table cell on one row: pipes escaped, line breaks as spaces. */
function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
}
