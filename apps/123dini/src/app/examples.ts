// Example scenes to open from the page (#30): each is built with core's commands from
// the node types we have now, so it always opens and cooks (examples.test.ts checks
// both). Positions are given per node, column and row, so the network reads top down.
import { applyTransaction, emptyGraph, type Command, type Graph, type NodeTypeRegistry, type ParmValue, type Path } from "@lovely-nodes/core";
import { EMPTY_EDITOR_DATA, type EditorData } from "@lovely-nodes/editor";
import { nodeTypeRefOf } from "../adapter/index.js";

export type Example = {
  readonly id: string;
  readonly title: string;
  /** What it shows, one line, for the menu's tooltip. */
  readonly description: string;
  readonly nodes: readonly ExampleNode[];
  /** Wires as `[from, to]` or `[from, to, input]`, by node name. */
  readonly wires: readonly (readonly [string, string] | readonly [string, string, number])[];
  /** The node with the display flag. */
  readonly display: string;
};

type ExampleNode = {
  readonly name: string;
  readonly type: string;
  readonly parms?: Readonly<Record<string, ParmValue>>;
  /** Where it sits: column and row of the network. */
  readonly at: readonly [number, number];
};

const COLUMN = 200;
const ROW = 60;

export const EXAMPLES: readonly Example[] = [
  {
    id: "house",
    title: "House",
    description: "A box with its top extruded into a roof, the ridge pinched, cut in half and mirrored back: groups, PolyExtrude, Transform on a group, Clip, Mirror, Fuse.",
    nodes: [
      { name: "box1", type: "box", at: [0, 0] },
      { name: "group1", type: "groupcreate", parms: { groupname: "group1", grouptype: "prims", groupbase: true, basegroup: "5" }, at: [0, 1] },
      { name: "polyextrude1", type: "polyextrude", parms: { group: "group1", dist: 1, inset: 0.1 }, at: [0, 2] },
      { name: "group2", type: "groupcreate", parms: { groupname: "group2", grouptype: "points", groupbase: true, basegroup: "8 9" }, at: [0, 3] },
      { name: "xform1", type: "xform", parms: { group: "group2", sx: 0 }, at: [0, 4] },
      { name: "clip1", type: "clip", at: [0, 5] },
      { name: "mirror1", type: "mirror", at: [0, 6] },
      { name: "fuse1", type: "fuse", parms: { dist: 0.1 }, at: [0, 7] },
    ],
    wires: [
      ["box1", "group1"],
      ["group1", "polyextrude1"],
      ["polyextrude1", "group2"],
      ["group2", "xform1"],
      ["xform1", "clip1"],
      ["clip1", "mirror1"],
      ["mirror1", "fuse1"],
    ],
    display: "fuse1",
  },
  {
    id: "pebbles",
    title: "Pebbles",
    description: "Spheres of random sizes scattered over a grid: Scatter, a wrangle setting @pscale, Copy to Points, Merge.",
    nodes: [
      { name: "grid1", type: "grid", parms: { sizex: 6, sizey: 6, rows: 4, cols: 4 }, at: [0, 0] },
      { name: "scatter1", type: "scatter", parms: { npts: 80, seed: 3 }, at: [0, 1] },
      { name: "attribwrangle1", type: "attribwrangle", parms: { snippet: "float r = rand(@ptnum + 0.5);\n@pscale = fit01(r, 0.05, 0.25);" }, at: [0, 2] },
      { name: "sphere1", type: "sphere", parms: { rows: 8, cols: 12 }, at: [1, 2] },
      { name: "copytopoints1", type: "copytopoints", at: [1, 3] },
      { name: "merge1", type: "merge", at: [0, 4] },
    ],
    wires: [
      ["grid1", "scatter1"],
      ["scatter1", "attribwrangle1"],
      ["sphere1", "copytopoints1", 0],
      ["attribwrangle1", "copytopoints1", 1],
      ["grid1", "merge1", 0],
      ["copytopoints1", "merge1", 1],
    ],
    display: "merge1",
  },
  {
    id: "blocks",
    title: "City Blocks",
    description: "Every face of a grid extruded to its own height in a For-Each loop; the height reads the iteration with detail() in a parm expression.",
    nodes: [
      { name: "grid1", type: "grid", parms: { sizex: 8, sizey: 8, rows: 7, cols: 7 }, at: [0, 0] },
      { name: "foreach_begin1", type: "block_begin", parms: { blockpath: "../foreach_end1", method: "piece" }, at: [0, 1] },
      { name: "foreach_count1", type: "block_meta", parms: { blockpath: "../foreach_end1" }, at: [1, 1] },
      {
        name: "polyextrude1",
        type: "polyextrude",
        parms: { dist: { expr: 'abs(sin(detail("../foreach_count1", "iteration", 0) * 12.9898)) * 2 + 0.2' }, inset: 0.12 },
        at: [0, 2],
      },
      { name: "foreach_end1", type: "block_end", parms: { itermethod: "pieces", method: "merge", class: "primitive" }, at: [0, 3] },
    ],
    wires: [
      ["grid1", "foreach_begin1"],
      ["foreach_begin1", "polyextrude1"],
      ["polyextrude1", "foreach_end1"],
    ],
    display: "foreach_end1",
  },
  {
    id: "ring",
    title: "Twisted Ring",
    description: "A square section swept along a circle, turned once around it: Circle, Sweep with Twist.",
    nodes: [
      { name: "circle1", type: "circle", parms: { orient: "zx", radx: 2, rady: 2, divs: 64 }, at: [0, 0] },
      { name: "sweep1", type: "sweep", parms: { surfaceshape: "square", width: 0.5, twist: 360 }, at: [0, 1] },
    ],
    wires: [["circle1", "sweep1"]],
    display: "sweep1",
  },
  {
    id: "rounded-box",
    title: "Rounded Box",
    description: "A box with every edge bevelled round, then subdivided once: PolyBevel, Subdivide.",
    nodes: [
      { name: "box1", type: "box", at: [0, 0] },
      { name: "polybevel1", type: "polybevel", parms: { offset: 0.15, divisions: 3 }, at: [0, 1] },
      { name: "subdivide1", type: "subdivide", at: [0, 2] },
    ],
    wires: [
      ["box1", "polybevel1"],
      ["polybevel1", "subdivide1"],
    ],
    display: "subdivide1",
  },
];

/** The example's graph and editor data, ready for `editorStore.replace`. */
export function exampleScene(example: Example, types: NodeTypeRegistry): { readonly graph: Graph; readonly editor: EditorData } {
  const path = (name: string): Path => `/${name}`;
  const commands: Command[] = [
    ...example.nodes.map(
      (node): Command => ({
        type: "node/create",
        nodeType: nodeTypeRefOf(node.type),
        parent: "/",
        name: node.name,
        ...(node.parms === undefined ? {} : { parms: node.parms }),
        ...(node.name === example.display ? { flags: { display: true } } : {}),
      }),
    ),
    ...example.wires.map(([from, to, input]): Command => ({ type: "wire/connect", from: { node: path(from), output: 0 }, to: { node: path(to), input: input ?? 0 } })),
  ];
  const result = applyTransaction(emptyGraph(), commands, types);
  // The examples are ours: a refusal is a programming error, caught by the tests.
  if (!result.ok) throw new Error(`example ${example.id}: ${JSON.stringify(result.error)}`);
  const layout = Object.fromEntries(example.nodes.map((node) => [path(node.name), { x: node.at[0] * COLUMN, y: node.at[1] * ROW }]));
  return { graph: result.graph, editor: { ...EMPTY_EDITOR_DATA, layout } };
}

/** The file name an opened example goes under. */
export function exampleFileName(example: Example): string {
  return `${example.id}.123dini.json`;
}
