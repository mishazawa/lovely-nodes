import { declaredParms } from "./declared-parms.js";
import { isDot } from "./dot.js";
import { isFlagName, normalizeFlags } from "./flags.js";
import type { FlagName, Flags, Graph, GraphNode, ParmValue, Wire } from "./graph.js";
import { FORMAT_MARKER, FORMAT_VERSION } from "./json-format.js";
import type { LoadError } from "./load-error.js";
import { migrateToLatest } from "./migrations.js";
import { getNodeType, holdsValue, type NodeTypeRegistry } from "./node-type.js";
import { isValidName, parentOf, ROOT, type Path } from "./path.js";
import { portsOf } from "./ports.js";
import { compareWires } from "./wires.js";

export type LoadResult = { ok: true; graph: Graph } | { ok: false; errors: readonly LoadError[] };

/**
 * Reads a saved document: the parsed JSON value, or its text. Migrates older format
 * versions, then rejects only broken structure (see ARCHITECTURE.md, Serialization).
 * Unknown node types and undeclared parms are kept as they are; parms missing from
 * the file get their type's defaults; missing flags are off. A dot's flags are dropped,
 * since a dot never carries one (ADR 0015).
 */
export function loadGraph(json: unknown, types: NodeTypeRegistry): LoadResult {
  const parsed = typeof json === "string" ? parseJson(json) : { ok: true as const, value: json };
  if (!parsed.ok || !isRecord(parsed.value)) return fail({ type: "not-json" });
  const document = parsed.value;

  if (document["format"] !== FORMAT_MARKER) return fail({ type: "wrong-format" });
  const version = document["version"];
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return fail({ type: "unknown-version" });
  }
  if (version > FORMAT_VERSION) return fail({ type: "newer-version", version });

  const latest = migrateToLatest(document, version);
  if (!isRecord(latest)) return fail({ type: "malformed", at: "", expected: "object" });

  const errors: LoadError[] = [];
  const nodes = readNodes(latest["nodes"], types, errors);
  const wires = readWires(latest["wires"], errors);
  if (errors.length > 0) return { ok: false, errors };

  checkParents(nodes, errors);
  checkWires(nodes, wires, errors);
  if (errors.length > 0) return { ok: false, errors };
  checkMultiInputs(nodes, wires, types, errors);
  if (errors.length > 0) return { ok: false, errors };

  wires.sort(compareWires);
  return { ok: true, graph: { nodes, wires } };
}

function fail(error: LoadError): LoadResult {
  return { ok: false, errors: [error] };
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    const value: unknown = JSON.parse(text);
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One more reference token appended to a JSON Pointer. */
function pointer(base: string, token: string | number): string {
  return `${base}/${String(token).replaceAll("~", "~0").replaceAll("/", "~1")}`;
}

/** An absolute path below the root whose every segment is a valid name. */
function isValidPath(path: string): boolean {
  if (!path.startsWith("/")) return false;
  return path.slice(1).split("/").every(isValidName);
}

function readNodes(value: unknown, types: NodeTypeRegistry, errors: LoadError[]): Record<Path, GraphNode> {
  const nodes: Record<Path, GraphNode> = {};
  if (!isRecord(value)) {
    errors.push({ type: "malformed", at: "/nodes", expected: "object" });
    return nodes;
  }
  for (const [path, raw] of Object.entries(value)) {
    if (!isValidPath(path)) errors.push({ type: "bad-path", path });
    const node = readNode(raw, pointer("/nodes", path), types, errors);
    if (node !== undefined) nodes[path] = node;
  }
  return nodes;
}

function readNode(value: unknown, at: string, types: NodeTypeRegistry, errors: LoadError[]): GraphNode | undefined {
  if (!isRecord(value)) {
    errors.push({ type: "malformed", at, expected: "object" });
    return undefined;
  }
  const type = value["type"];
  if (typeof type !== "string") {
    errors.push({ type: "malformed", at: pointer(at, "type"), expected: "string" });
    return undefined;
  }
  const fileParms = readParms(value["parms"], pointer(at, "parms"), errors);
  const flags = readFlags(value["flags"], pointer(at, "flags"), errors);
  if (fileParms === undefined || flags === undefined) return undefined;

  return { type, parms: withDefaults(fileParms, type, types), flags: isDot({ type }) ? {} : flags };
}

function readParms(value: unknown, at: string, errors: LoadError[]): Record<string, ParmValue> | undefined {
  if (value === undefined) return {};
  if (!isRecord(value)) {
    errors.push({ type: "malformed", at, expected: "object" });
    return undefined;
  }
  const parms: Record<string, ParmValue> = {};
  let valid = true;
  for (const [name, raw] of Object.entries(value)) {
    if (isParmValue(raw)) {
      parms[name] = raw;
    } else {
      errors.push({ type: "malformed", at: pointer(at, name), expected: "number, string, boolean or { expr: string }" });
      valid = false;
    }
  }
  return valid ? parms : undefined;
}

function isParmValue(value: unknown): value is ParmValue {
  if (typeof value === "number") return Number.isFinite(value);
  if (isRecord(value)) return isExpressionObject(value);
  return typeof value === "string" || typeof value === "boolean";
}

/** Exactly one key, `expr`, holding a string; extra keys are rejected, never dropped (ADR 0023). */
function isExpressionObject(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === "expr" && typeof value["expr"] === "string";
}

/**
 * The type's defaults under the parms from the file; an unknown type keeps the
 * file's parms only. A button holds nothing (ADR 0026): a value the file has
 * for one is dropped.
 */
function withDefaults(
  fileParms: Record<string, ParmValue>,
  type: string,
  types: NodeTypeRegistry,
): Record<string, ParmValue> {
  const nodeType = getNodeType(types, type);
  if (nodeType === undefined) return fileParms;
  const parms: Record<string, ParmValue> = {};
  const buttons = new Set<string>();
  // The file's counts decide how many multiparm instances get defaults (ADR 0029).
  for (const { template } of declaredParms(nodeType, fileParms)) {
    if (holdsValue(template)) parms[template.name] = template.default;
    else buttons.add(template.name);
  }
  for (const [name, value] of Object.entries(fileParms)) {
    if (!buttons.has(name)) parms[name] = value;
  }
  return parms;
}

function readFlags(value: unknown, at: string, errors: LoadError[]): Flags | undefined {
  if (value === undefined) return {};
  if (!isRecord(value)) {
    errors.push({ type: "malformed", at, expected: "object" });
    return undefined;
  }
  const flags: { -readonly [name in FlagName]?: true } = {};
  let valid = true;
  for (const [name, raw] of Object.entries(value)) {
    if (!isFlagName(name)) {
      errors.push({ type: "malformed", at: pointer(at, name), expected: "a known flag" });
      valid = false;
    } else if (typeof raw !== "boolean") {
      errors.push({ type: "malformed", at: pointer(at, name), expected: "boolean" });
      valid = false;
    } else if (raw) {
      flags[name] = true;
    }
  }
  return valid ? normalizeFlags(flags) : undefined;
}

function readWires(value: unknown, errors: LoadError[]): Wire[] {
  const wires: Wire[] = [];
  if (value === undefined) return wires;
  if (!Array.isArray(value)) {
    errors.push({ type: "malformed", at: "/wires", expected: "array" });
    return wires;
  }
  const list: readonly unknown[] = value;
  for (let index = 0; index < list.length; index++) {
    const wire = readWire(list[index], pointer("/wires", index), errors);
    if (wire !== undefined) wires.push(wire);
  }
  return wires;
}

function readWire(value: unknown, at: string, errors: LoadError[]): Wire | undefined {
  if (!isRecord(value)) {
    errors.push({ type: "malformed", at, expected: "object" });
    return undefined;
  }
  const from = readEnd(value["from"], pointer(at, "from"), "output", errors);
  const to = readEnd(value["to"], pointer(at, "to"), "input", errors);
  if (from === undefined || to === undefined) return undefined;
  return { from: { node: from.node, output: from.index }, to: { node: to.node, input: to.index } };
}

function readEnd(
  value: unknown,
  at: string,
  portKey: "output" | "input",
  errors: LoadError[],
): { node: Path; index: number } | undefined {
  if (!isRecord(value)) {
    errors.push({ type: "malformed", at, expected: "object" });
    return undefined;
  }
  const node = value["node"];
  const index = value[portKey];
  let valid = true;
  if (typeof node !== "string") {
    errors.push({ type: "malformed", at: pointer(at, "node"), expected: "string" });
    valid = false;
  }
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) {
    errors.push({ type: "malformed", at: pointer(at, portKey), expected: "non-negative integer" });
    valid = false;
  }
  if (!valid || typeof node !== "string" || typeof index !== "number") return undefined;
  return { node, index };
}

function checkParents(nodes: Record<Path, GraphNode>, errors: LoadError[]): void {
  for (const path of Object.keys(nodes)) {
    const parent = parentOf(path);
    if (parent !== ROOT && !Object.hasOwn(nodes, parent)) {
      errors.push({ type: "missing-parent", path, parent });
    }
  }
}

function checkWires(nodes: Record<Path, GraphNode>, wires: readonly Wire[], errors: LoadError[]): void {
  const takenInputs = new Set<string>();
  for (const wire of wires) {
    if (!Object.hasOwn(nodes, wire.from.node)) {
      errors.push({ type: "missing-wire-node", end: "from", node: wire.from.node });
    }
    if (!Object.hasOwn(nodes, wire.to.node)) {
      errors.push({ type: "missing-wire-node", end: "to", node: wire.to.node });
    }
    const inputKey = `${wire.to.input}:${wire.to.node}`;
    if (takenInputs.has(inputKey)) {
      errors.push({ type: "duplicate-input-wire", to: { node: wire.to.node, input: wire.to.input } });
    }
    takenInputs.add(inputKey);
  }
}

/** Wires into a multi-input must fill its positions from the first one on, with no gap. */
function checkMultiInputs(
  nodes: Record<Path, GraphNode>,
  wires: readonly Wire[],
  types: NodeTypeRegistry,
  errors: LoadError[],
): void {
  for (const [path, node] of Object.entries(nodes)) {
    const ports = portsOf(node, types);
    if (ports?.multiInput === undefined) continue;
    const first = ports.inputs.length;
    const taken = new Set<number>();
    let highest = first - 1;
    for (const wire of wires) {
      if (wire.to.node !== path || wire.to.input < first) continue;
      taken.add(wire.to.input);
      highest = Math.max(highest, wire.to.input);
    }
    for (let input = first; input <= highest; input++) {
      if (!taken.has(input)) {
        errors.push({ type: "multi-input-gap", node: path, input });
        break;
      }
    }
  }
}
