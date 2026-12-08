import { isExpression, type ParmValue } from "./graph.js";
import type {
  BlockParmTemplate,
  ButtonParmTemplate,
  MultiParmTemplate,
  NodeType,
  ParmTemplate,
  ValueParmTemplate,
} from "./node-type.js";
import { unfoldedTemplates } from "./node-type.js";
import { rampBlock, rampKeyBlock } from "./ramp.js";

/**
 * One parm a node stores or presses, as the flat parm it is stored under
 * (ADR 0029): a plain template of its own, a tuple component (`tx`), a
 * multiparm's count (an `int`), or a parm of a multiparm instance (`pt2x`).
 * `template` is a one-value template (no `size`) or a button, named as stored.
 */
export type DeclaredParm = {
  readonly template: ValueParmTemplate | ButtonParmTemplate;
  /**
   * The tuple it is a component of, which (0 for `x` or `r`), and whether the tuple
   * is a colour (ADR 0036); null for a parm that is no component.
   */
  readonly tuple: { readonly name: string; readonly component: number; readonly color: boolean } | null;
  /** The multiparm whose count it is; null for any other parm. */
  readonly countOf: MultiParmTemplate | null;
  /** The multiparm instance it belongs to; null outside a multiparm. */
  readonly instance: { readonly multi: MultiParmTemplate; readonly index: number } | null;
};

/** The suffixes of a tuple's components, in order. */
export const TUPLE_COMPONENTS = ["x", "y", "z", "w"] as const;

/** The suffixes of a colour's components, in order (ADR 0036). */
export const COLOR_COMPONENTS = ["r", "g", "b", "a"] as const;

/** The suffixes of a tuple template's components, in order: `x y z w` cut to its size, or `r g b (a)` for a colour. */
export function tupleSuffixes(template: ValueParmTemplate): readonly string[] {
  if (template.type === "color") return COLOR_COMPONENTS.slice(0, template.size === 4 ? 4 : 3);
  return TUPLE_COMPONENTS.slice(0, template.size ?? 1);
}

/**
 * Every parm a node of `nodeType` holding `parms` stores or presses, in template
 * order: folders opened (ADR 0040), a tuple gives its components, a multiparm its
 * count then each instance's block in order, as many as the count `parms` holds
 * (`multiparmCount`).
 */
export function declaredParms(nodeType: NodeType, parms: Readonly<Record<string, ParmValue>>): DeclaredParm[] {
  const declared: DeclaredParm[] = [];
  for (const template of unfoldedTemplates(nodeType.parms)) declared.push(...templateParms(template, parms));
  return declared;
}

/**
 * The parms one template stores or presses on a node holding `parms`: a tuple's
 * components, a multiparm's count then its instances, a folder's parms (ADR 0040),
 * else the template itself.
 */
export function templateParms(template: ParmTemplate, parms: Readonly<Record<string, ParmValue>>): DeclaredParm[] {
  if (template.type === "folder") {
    const declared: DeclaredParm[] = [];
    for (const child of template.parms) declared.push(...templateParms(child, parms));
    return declared;
  }
  if (template.type !== "multi" && template.type !== "ramp") return expandTuple(template, null);
  // A ramp is stored as the multiparm the library generates for it (ADR 0042).
  const multi = template.type === "ramp" ? rampBlock(template) : template;
  const declared: DeclaredParm[] = [{ template: countTemplate(multi), tuple: null, countOf: multi, instance: null }];
  const count = multiparmCount(multi, parms);
  for (let index = 1; index <= count; index++) declared.push(...instanceParms(multi, index));
  return declared;
}

/** The declared parm stored as `name` on a node of `nodeType` holding `parms`; undefined when the type declares none. */
export function declaredParm(
  nodeType: NodeType,
  parms: Readonly<Record<string, ParmValue>>,
  name: string,
): DeclaredParm | undefined {
  return declaredParms(nodeType, parms).find((parm) => parm.template.name === name);
}

/** The multiparm of `nodeType` whose count is stored as `name` (a ramp's generated one too, ADR 0042); undefined for any other name. */
export function multiparmNamed(nodeType: NodeType, name: string): MultiParmTemplate | undefined {
  for (const template of unfoldedTemplates(nodeType.parms)) {
    const multi = multiparmOf(template);
    if (multi !== null && multi.name === name) return multi;
  }
  return undefined;
}

/**
 * How many instances the multiparm has on a node holding `parms`: its count when
 * that is a whole number from 0 up, else its default (0 without one).
 */
export function multiparmCount(multi: MultiParmTemplate, parms: Readonly<Record<string, ParmValue>>): number {
  const held = parms[multi.name];
  if (isValidCount(held)) return held;
  return multi.default ?? 0;
}

/** Whether `value` can be a multiparm's count: a whole number from 0 up (no expression). */
export function isValidCount(value: ParmValue | undefined): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** The multiparm a template is stored as: itself, a ramp's generated one (ADR 0042), or null for any other. */
function multiparmOf(template: ParmTemplate): MultiParmTemplate | null {
  if (template.type === "multi") return template;
  return template.type === "ramp" ? rampBlock(template) : null;
}

/**
 * The parms of instance `index` of `multi`, in block order (tuples as their
 * components). A ramp's key takes the defaults of its default key (ADR 0042).
 */
export function instanceParms(multi: MultiParmTemplate, index: number): DeclaredParm[] {
  const parms: DeclaredParm[] = [];
  for (const child of rampKeyBlock(multi, index) ?? multi.parms) {
    const named = numbered(child, index);
    parms.push(...expandTuple(named, { multi, index }));
  }
  return parms;
}

/**
 * Which instance of a multiparm of `nodeType` the parm stored as `name` belongs
 * to, read from its name alone (`pt12x` is instance 12 of the multiparm whose
 * block has `pt#` as a tuple), whatever the count; null when it fits no block.
 */
export function instanceOfName(nodeType: NodeType, name: string): { readonly multi: MultiParmTemplate; readonly index: number } | null {
  for (const template of unfoldedTemplates(nodeType.parms)) {
    const multi = multiparmOf(template);
    if (multi === null) continue;
    const index = instanceIndex(multi, name);
    if (index !== null) return { multi, index };
  }
  return null;
}

/** The instance number in `name` when it names a parm of `multi`'s block (0 included); null otherwise. */
export function instanceIndex(multi: MultiParmTemplate, name: string): number | null {
  for (const child of multi.parms) {
    const parts = nameParts(child, name);
    if (parts !== null) return parts.index;
  }
  return null;
}

/** The name `name` with its instance number set to `index` (`pt3x` → `pt5x` for 5); null when it fits no block of `multi`. */
export function renumberedName(multi: MultiParmTemplate, name: string, index: number): string | null {
  for (const child of multi.parms) {
    const parts = nameParts(child, name);
    if (parts !== null) return `${parts.before}${index}${parts.after}`;
  }
  return null;
}

/** A multiparm's count as a one-value template: an int locked at 0 (ADR 0035), its default the multiparm's. */
function countTemplate(multi: MultiParmTemplate): ValueParmTemplate {
  const template: { -readonly [K in keyof ValueParmTemplate]: ValueParmTemplate[K] } = {
    name: multi.name,
    type: "int",
    default: multi.default ?? 0,
    range: [0, 10],
    lockMin: true,
  };
  if (multi.label !== undefined) template.label = multi.label;
  if (multi.help !== undefined) template.help = multi.help;
  return template;
}

/** `child` with every `#` in its name and label replaced by `index`. */
function numbered(child: BlockParmTemplate, index: number): BlockParmTemplate {
  const number = String(index);
  const name = child.name.split("#").join(number);
  if (child.label === undefined) return { ...child, name };
  return { ...child, name, label: child.label.split("#").join(number) };
}

/** A template as the parms it stores: a tuple's components, else itself. */
function expandTuple(
  template: ValueParmTemplate | ButtonParmTemplate,
  instance: DeclaredParm["instance"],
): DeclaredParm[] {
  if (template.type === "button" || !isTuple(template)) {
    return [{ template: template.type === "button" ? template : withoutTuple(template), tuple: null, countOf: null, instance }];
  }
  const parms: DeclaredParm[] = [];
  const color = template.type === "color";
  tupleSuffixes(template).forEach((suffix, component) => {
    const base = withoutTuple(template);
    const componentTemplate: ValueParmTemplate = {
      ...base,
      // A colour's components are floats (ADR 0036).
      type: color ? "float" : template.type,
      name: template.name + suffix,
      default: template.defaults?.[component] ?? template.default,
    };
    parms.push({ template: componentTemplate, tuple: { name: template.name, component, color }, countOf: null, instance });
  });
  return parms;
}

/** Whether `template` is a tuple: an int or float with a `size`, or a colour (ADR 0036). */
export function isTuple(template: ParmTemplate): template is ValueParmTemplate {
  if (template.type === "color") return true;
  return (template.type === "int" || template.type === "float") && template.size !== undefined;
}

function withoutTuple(template: ValueParmTemplate): ValueParmTemplate {
  if (template.size === undefined && template.defaults === undefined) return template;
  const { size: _size, defaults: _defaults, ...rest } = template;
  return rest;
}

/**
 * `name` split around its instance number, when it is a parm of `child`'s
 * instances: `pt#` as a 3-tuple matches `pt12x` as `pt`, 12, `x`. The number is
 * written without leading zeros and is 0 or more (0 marks a reference to a
 * removed instance).
 */
function nameParts(child: BlockParmTemplate, name: string): { before: string; index: number; after: string } | null {
  const hash = child.name.indexOf("#");
  if (hash === -1) return null;
  const before = child.name.slice(0, hash);
  const rest = child.name.slice(hash + 1);
  if (!name.startsWith(before)) return null;
  let end = before.length;
  while (end < name.length && name.charCodeAt(end) >= 48 && name.charCodeAt(end) <= 57) end++;
  const digits = name.slice(before.length, end);
  if (digits === "" || (digits.length > 1 && digits.startsWith("0"))) return null;
  const after = name.slice(end);
  const suffixes = child.type !== "button" && isTuple(child) ? tupleSuffixes(child).map((suffix) => rest + suffix) : [rest];
  if (!suffixes.includes(after)) return null;
  return { before, index: Number(digits), after };
}
