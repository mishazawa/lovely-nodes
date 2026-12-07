import type { NodeTypeRegistry, Store } from "@lovely-nodes/core";
import type { EditorHistory } from "../editor-history.js";
import { createEditorStore } from "../editor-store.js";

/** The transitional history of a new editor store over `store`, as the gestures and the slider use it. */
export function historyOver(store: Store, types: NodeTypeRegistry): EditorHistory {
  return createEditorStore({ store, types }).history;
}
