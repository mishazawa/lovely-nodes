// The four tables of a geometry, named as in Houdini.

/** Which table an element belongs to. */
export type ElementClass = "point" | "vertex" | "primitive" | "detail";

/** The element classes that can hold groups (detail cannot). */
export type GroupClass = Exclude<ElementClass, "detail">;

/** All element classes, in Houdini's order. */
export const ELEMENT_CLASSES: readonly ElementClass[] = ["point", "vertex", "primitive", "detail"];
