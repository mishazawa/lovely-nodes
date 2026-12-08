/**
 * A node name as it is typed into the name editor: spaces (and any other
 * whitespace) become `_`, as in Houdini, since a name cannot hold them.
 */
export function nodeNameInput(text: string): string {
  return text.replace(/\s/g, "_");
}
