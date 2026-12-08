import type { NodeType } from "@lovely-nodes/core";

/**
 * Demo node types (namespace `demo`): no adapter compiles them. They exist so the
 * playground shows every kind of parm and every look a node type can declare on
 * nodes shaped like Houdini's SOPs: folders, Disable / Hide When, locked ranges,
 * tuples, colours, files, node paths with a picker, multiparms, buttons, port
 * labels and help, categories, icons, colours and shapes. Displaying one makes
 * the command panel say it can't compile; that is expected.
 */

const GEOMETRY_IN = { accepts: ["geometry"] };
const GEOMETRY_OUT = { type: "geometry" };

/** A geometry file reader: a file parm with the host's chooser, a menu that disables a parm, a button. */
export const demoFile: NodeType = {
  type: "demo::file::v1",
  label: "Geo File",
  description: "Reads geometry from a file. A demo node: shows a file parm with a browse button and a Reload button.",
  aliases: ["read", "load", "import"],
  category: "Demo/Inputs",
  icon: "file",
  colour: "#3d5a80",
  shape: "pill",
  inputs: [],
  outputs: [{ type: "geometry", label: "Geometry", help: "Whatever the file holds." }],
  minInputs: 0,
  parms: [
    { name: "file", label: "Geometry File", type: "string", default: "$HIP/geo/rock.bgeo", file: true, help: "Path of the file to read. The button beside the field asks the host for a file." },
    {
      name: "missing",
      label: "Missing Frame",
      type: "menu",
      default: "error",
      menuItems: ["error", "empty", "last"],
      menuLabels: ["Report Error", "No Geometry", "Use Last Frame"],
      help: "What to do when the file is not there.",
    },
    { name: "frame", label: "Last Frame", type: "int", default: 1, range: [1, 240], lockMin: true, disableWhen: "{ missing != last }", help: "The frame to fall back to. Only used with Use Last Frame." },
    { name: "reload", label: "Reload Geometry", type: "button", help: "Reads the file again." },
  ],
};

/**
 * Mountain-like noise: a row of tabs with a collapsible folder inside, locked and
 * soft ranges, a tuple, colours, and parms that grey out or hide by other parms.
 */
export const demoMountain: NodeType = {
  type: "demo::mountain::v1",
  label: "Noise Displace",
  description: "Pushes points along their normals by noise. A demo node: shows tabs, a collapsible folder, Disable / Hide When, locked ranges, a tuple and colours.",
  aliases: ["mountain", "noise", "displace"],
  category: "Demo/Deform",
  icon: "wave",
  inputs: [{ accepts: ["geometry"], label: "Geometry", help: "The points to displace." }],
  outputs: [{ type: "geometry", label: "Displaced", help: "The input with its points moved." }],
  parms: [
    {
      name: "noise_folder",
      label: "Noise",
      type: "folder",
      help: "The noise function and how strong it is.",
      style: "tabs",
      parms: [
        {
          name: "noise_type",
          label: "Noise Type",
          type: "menu",
          default: "perlin",
          menuItems: ["perlin", "simplex", "worley"],
          menuLabels: ["Perlin", "Simplex", "Worley (cells)"],
          help: "The noise function.",
        },
        { name: "height", label: "Height", type: "float", default: 1, range: [0, 10], lockMin: true, help: "How far points move. Never negative (the low end is locked); above 10 is allowed (soft)." },
        { name: "element_size", label: "Element Size", type: "float", default: 1, range: [0.01, 10], lockMin: true, help: "Size of the noise features." },
        { name: "octaves", label: "Octaves", type: "int", default: 3, range: [1, 8], lockMin: true, lockMax: true, disableWhen: "{ noise_type == worley }", help: "Layers of detail, 1 to 8 (both ends locked). Greyed for Worley noise." },
        { name: "roughness", label: "Roughness", type: "float", default: 0.5, range: [0, 1], lockMin: true, lockMax: true, hideWhen: "{ octaves == 1 } { noise_type == worley }", help: "How strong each finer layer is. Hidden with one octave or Worley noise." },
        {
          name: "cell_folder",
          label: "Cells",
          type: "folder",
          style: "collapsible",
          hideWhen: "{ noise_type != worley }",
          help: "Only for Worley noise.",
          parms: [
            { name: "jitter", label: "Jitter", type: "float", default: 0.9, range: [0, 1], lockMin: true, lockMax: true, help: "How far cell centres wander from a grid." },
            {
              name: "distance",
              label: "Distance",
              type: "menu",
              default: "euclidean",
              menuItems: ["euclidean", "manhattan", "chebyshev"],
              menuLabels: ["Euclidean", "Manhattan", "Chebyshev"],
              help: "How the distance to a cell centre is measured.",
            },
          ],
        },
      ],
    },
    {
      name: "movement_folder",
      label: "Movement",
      type: "folder",
      help: "Where the noise sits and how it moves.",
      style: "tabs",
      parms: [
        { name: "offset", label: "Offset", type: "float", size: 3, default: 0, help: "Moves the noise in space." },
        { name: "animate", label: "Animate", type: "toggle", default: false, help: "Moves the noise over time." },
        { name: "speed", label: "Speed", type: "float", size: 3, default: 0, defaults: [0, 0.5, 0], disableWhen: "{ animate == 0 }", help: "Units per second along each axis. Greyed unless Animate is on." },
      ],
    },
    {
      name: "look_folder",
      label: "Look",
      type: "folder",
      help: "The colour written from the height.",
      style: "tabs",
      parms: [
        { name: "colorize", label: "Colorize", type: "toggle", default: true, help: "Writes a colour attribute from the height." },
        { name: "low", label: "Low Colour", type: "color", size: 3, default: 0, defaults: [0.1, 0.2, 0.5], disableWhen: "{ colorize == 0 }", help: "Colour of points that did not move." },
        { name: "high", label: "High Colour", type: "color", size: 4, default: 1, defaults: [0.95, 0.9, 0.8, 1], disableWhen: "{ colorize == 0 }", help: "Colour (with alpha) of points that moved the most." },
      ],
    },
    {
      name: "advanced_folder",
      label: "Advanced",
      type: "folder",
      help: "Rarely changed settings; starts closed.",
      style: "collapsible",
      collapsed: true,
      parms: [
        { name: "seed", label: "Seed", type: "int", default: 0, help: "Another seed gives another noise of the same kind." },
        { name: "reseed", label: "New Seed", type: "button", help: "Asks the host for a new seed." },
        { name: "attribute", label: "Attribute", type: "string", default: "P", help: "The point attribute to displace." },
      ],
    },
  ],
};

/** Merges geometry read by node path: a multiparm of node parms limited to Geo File nodes, with a per-entry toggle. */
export const demoObjectMerge: NodeType = {
  type: "demo::object_merge::v1",
  label: "Object Merge",
  description: "Brings in geometry from other nodes by path. A demo node: shows a multiparm whose entries hold node paths with a picker.",
  aliases: ["fetch", "reference"],
  category: "Demo/Inputs",
  icon: "layers",
  inputs: [],
  outputs: [GEOMETRY_OUT],
  minInputs: 0,
  parms: [
    {
      name: "numobj",
      label: "Number of Objects",
      type: "multi",
      default: 1,
      help: "One entry per node to merge.",
      parms: [
        { name: "enable#", label: "Enable Merge #", type: "toggle", default: true, help: "Off leaves this entry out." },
        { name: "objpath#", label: "Object #", type: "node", default: "", nodeTypes: ["demo::file"], disableWhen: "{ enable# == 0 }", help: "A Geo File node to merge. The picker offers only Geo File nodes." },
        { name: "xform#", label: "Transform #", type: "float", size: 3, default: 0, disableWhen: "{ enable# == 0 }", help: "Moves this entry's geometry." },
      ],
    },
  ],
};

/** Copies geometry onto points: two labelled inputs with help, for the network view's port tooltips. */
export const demoCopyToPoints: NodeType = {
  type: "demo::copytopoints::v1",
  label: "Copy to Points",
  description: "Puts a copy of the first input on every point of the second. A demo node: hover its inputs for their names and help.",
  aliases: ["instance", "scatter copies"],
  category: "Demo/Copy",
  icon: "layers",
  colour: "#6a4c93",
  shape: "hexagon",
  inputs: [
    { accepts: ["geometry"], label: "Geometry to Copy", help: "What is copied onto each point." },
    { accepts: ["geometry"], label: "Target Points", help: "Each point gets one copy, oriented by its normal." },
  ],
  outputs: [{ type: "geometry", label: "Copies", help: "All the copies, merged." }],
  parms: [
    { name: "pack", label: "Pack and Instance", type: "toggle", default: false, help: "Copies as packed primitives instead of real geometry." },
    { name: "scale", label: "Uniform Scale", type: "float", default: 1, range: [0, 5], lockMin: true, help: "Size of every copy." },
  ],
};

/** Merges any number of inputs: a multi-input with a label and help. */
export const demoMerge: NodeType = {
  type: "demo::merge::v1",
  label: "Merge",
  description: "Combines every geometry wired into it. A demo node: a multi-input with a label and help.",
  aliases: ["combine"],
  category: "Demo/Utility",
  icon: "layers",
  inputs: [],
  multiInput: { accepts: ["geometry"], label: "Geometry", help: "Every stream wired here is merged, in wire order.", min: 1 },
  outputs: [GEOMETRY_OUT],
  parms: [],
};

/** The end of a chain: an output node with a funnel shape and a colour of its own. */
export const demoOutput: NodeType = {
  type: "demo::output::v1",
  label: "Output",
  description: "Marks the result of the network. A demo node: a funnel shape and a colour of its own.",
  aliases: ["out", "result"],
  category: "Demo/Utility",
  colour: "#9c2f2f",
  shape: "funnel-down",
  inputs: [GEOMETRY_IN],
  outputs: [],
  parms: [{ name: "index", label: "Output Index", type: "int", default: 0, range: [0, 9], lockMin: true, help: "Which output of the enclosing network this is." }],
};

/** Remaps an attribute through a curve, or colours points through a gradient: a float ramp and a colour ramp chosen by a menu. */
export const demoRemap: NodeType = {
  type: "demo::attribremap::v1",
  label: "Attribute Remap",
  description: "Reshapes a point attribute through a curve, or turns it into colour through a gradient. A demo node: shows a float ramp and a colour ramp, one hidden by a menu.",
  aliases: ["remap", "ramp", "fit", "colour map", "color map"],
  category: "Demo/Attributes",
  icon: "wave",
  colour: "#b5651d",
  inputs: [{ accepts: ["geometry"], label: "Geometry", help: "The points whose attribute is remapped." }],
  outputs: [{ type: "geometry", label: "Remapped", help: "The input with the attribute rewritten." }],
  parms: [
    { name: "attribute", label: "Attribute", type: "string", default: "height", help: "The float point attribute to read." },
    {
      name: "mode",
      label: "Output",
      type: "menu",
      default: "curve",
      menuItems: ["curve", "color"],
      menuLabels: ["Remap Through Curve", "Colour Through Gradient"],
      help: "Rewrite the attribute through the curve, or write a colour from the gradient.",
    },
    {
      name: "remap",
      label: "Remap",
      type: "ramp",
      ramp: "float",
      hideWhen: "{ mode != curve }",
      default: [
        { pos: 0, value: 0, interp: "monotonecubic" },
        { pos: 0.4, value: 0.15, interp: "monotonecubic" },
        { pos: 1, value: 1, interp: "monotonecubic" },
      ],
      help: "The curve from the attribute (left, 0 to 1) to its new value (up). Drag a key, click to add one.",
    },
    {
      name: "colormap",
      label: "Gradient",
      type: "ramp",
      ramp: "color",
      hideWhen: "{ mode != color }",
      default: [
        { pos: 0, value: [0.05, 0.1, 0.35] },
        { pos: 0.5, value: [0.2, 0.6, 0.3], interp: "catmull-rom" },
        { pos: 0.8, value: [0.55, 0.45, 0.3], interp: "constant" },
        { pos: 1, value: [1, 1, 1] },
      ],
      help: "The colour for each attribute value, low on the left.",
    },
    { name: "clamp", label: "Clamp to 0–1", type: "toggle", default: true, help: "Clamps the attribute to 0–1 before the lookup." },
  ],
};

export const demoNodeTypes: readonly NodeType[] = [demoFile, demoMountain, demoRemap, demoObjectMerge, demoCopyToPoints, demoMerge, demoOutput];
