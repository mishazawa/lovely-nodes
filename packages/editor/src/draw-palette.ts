/**
 * The colours and font the canvas drawer uses. Each is a CSS custom property
 * on `.ln-network` (`PALETTE_VARIABLES`), read into the drawer before a frame,
 * so an application restyles the view by setting those properties; the shape
 * of a node is the drawer's and cannot be changed from CSS.
 */
export type NetworkPalette = {
  readonly node: string;
  readonly nodeHover: string;
  readonly nodeEdge: string;
  readonly nodeBypassed: string;
  readonly flag: string;
  readonly flagHover: string;
  readonly display: string;
  readonly bypass: string;
  readonly template: string;
  readonly lock: string;
  /** The current node's edge, a selected wire, the marks of a gesture. */
  readonly accent: string;
  /** The edge of a selected node that is not the current one. */
  readonly selected: string;
  readonly problem: string;
  /** A node whose problems are all warnings (ADR 0024). */
  readonly warning: string;
  readonly wire: string;
  readonly port: string;
  readonly portDimmed: string;
  readonly name: string;
  readonly dim: string;
  readonly caption: string;
  readonly subnet: string;
  readonly subnetEdge: string;
  readonly subnetInput: string;
  readonly subnetOutput: string;
  readonly visited: string;
  readonly noteText: string;
  /** The area behind a block (ADR 0030); translucent, as nested blocks overlap. */
  readonly block: string;
  /** A CSS font family list. */
  readonly font: string;
};

/** A colour of the palette, by name. */
export type PaletteColour = Exclude<keyof NetworkPalette, "font">;

/** The CSS custom property each palette entry is read from. */
export const PALETTE_VARIABLES: { readonly [key in keyof NetworkPalette]: string } = {
  node: "--ln-node",
  nodeHover: "--ln-node-hover",
  nodeEdge: "--ln-node-edge",
  nodeBypassed: "--ln-node-bypassed",
  flag: "--ln-flag",
  flagHover: "--ln-flag-hover",
  display: "--ln-display",
  bypass: "--ln-bypass",
  template: "--ln-template",
  lock: "--ln-lock",
  accent: "--ln-accent",
  selected: "--ln-selected",
  problem: "--ln-problem",
  warning: "--ln-warning",
  wire: "--ln-wire",
  port: "--ln-port",
  portDimmed: "--ln-port-dimmed",
  name: "--ln-name",
  dim: "--ln-dim",
  caption: "--ln-caption",
  subnet: "--ln-subnet",
  subnetEdge: "--ln-subnet-edge",
  subnetInput: "--ln-subnet-input",
  subnetOutput: "--ln-subnet-output",
  visited: "--ln-visited",
  noteText: "--ln-note-text",
  block: "--ln-block",
  font: "--ln-font",
};

export const DEFAULT_PALETTE: NetworkPalette = {
  node: "#4b5059",
  nodeHover: "#5a606a",
  nodeEdge: "#1a1c1f",
  nodeBypassed: "#5a5630",
  flag: "#3a3e45",
  flagHover: "#6a707a",
  display: "#3f8be0",
  bypass: "#e3cf43",
  template: "#c77dbf",
  lock: "#b5654a",
  accent: "#f0a640",
  selected: "#d4d8de",
  problem: "#e5605a",
  warning: "#e8c33c",
  wire: "#aab1bb",
  port: "#c9ced6",
  portDimmed: "#555a62",
  name: "#f1f3f5",
  dim: "#8b929c",
  caption: "#b9bec6",
  subnet: "#3f5f66",
  subnetEdge: "#9cc7cf",
  subnetInput: "#3d5c45",
  subnetOutput: "#66444d",
  visited: "#5b4a2c",
  noteText: "#22252a",
  block: "rgba(98, 160, 234, 0.13)",
  font: "system-ui, -apple-system, sans-serif",
};

/**
 * The palette from `read` (a custom property's value, e.g. from
 * `getComputedStyle(element).getPropertyValue`); an unset or empty property
 * keeps its default.
 */
export function readPalette(read: (variable: string) => string): NetworkPalette {
  const palette: Record<string, string> = {};
  for (const key of paletteKeys()) {
    const value = read(PALETTE_VARIABLES[key]).trim();
    palette[key] = value === "" ? DEFAULT_PALETTE[key] : value;
  }
  return palette as NetworkPalette;
}

/** The palette's defaults as CSS declarations, for the view's stylesheet. */
export function paletteDeclarations(): string {
  const lines: string[] = [];
  for (const key of paletteKeys()) lines.push(`${PALETTE_VARIABLES[key]}: ${DEFAULT_PALETTE[key]};`);
  return lines.join(" ");
}

function paletteKeys(): (keyof NetworkPalette)[] {
  return Object.keys(PALETTE_VARIABLES) as (keyof NetworkPalette)[];
}
