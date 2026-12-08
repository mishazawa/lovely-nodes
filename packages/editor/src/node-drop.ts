/**
 * The DOM contract between the network view and a `node` parm's field (ADR 0038):
 * an element carrying `data-node-drop` takes nodes dragged out of the view. A node
 * drag released over it is cancelled (the nodes go back) and the element gets a
 * bubbling `ln-node-drop` CustomEvent whose `detail` is `{ path }`, the dropped
 * node's absolute path.
 */
export const NODE_DROP_EVENT = "ln-node-drop";

/** The `dataset` key of a drop target (`data-node-drop`). */
export const NODE_DROP_DATA = "nodeDrop";

/** The CSS selector of a drop target. */
export const NODE_DROP_SELECTOR = "[data-node-drop]";
