import type { Rect } from "./geometry.js";

export type ItemTextEditorOptions = {
  /** The element the editor is placed in (positioned), e.g. the network view's element. */
  readonly container: HTMLElement;
  /** Where the editor goes, in the container's pixels. */
  readonly rect: Rect;
  /** A note's text (a textarea) rather than a box title (one line). */
  readonly multiline: boolean;
  readonly value: string;
  /** Rewrites the text as it is typed (a node name: spaces become `_`), keeping the caret. */
  readonly filter?: (text: string) => string;
  /** Called once with the edited text when the edit is kept. */
  readonly onCommit: (text: string) => void;
  /** Called once when the editor closes, kept or not. */
  readonly onClose: () => void;
};

export type ItemTextEditor = {
  /** Closes the editor, keeping the edit. */
  readonly close: () => void;
  /** Closes the editor and drops the edit (what it edits closed or went away). */
  readonly dismiss: () => void;
};

/**
 * An in-place editor for a box title or a note's text. Enter (Cmd+Enter in a
 * note) or leaving the field keeps the edit; Escape drops it.
 */
export function openItemTextEditor(options: ItemTextEditorOptions): ItemTextEditor {
  const document = options.container.ownerDocument;
  const field = options.multiline ? document.createElement("textarea") : document.createElement("input");
  field.className = "ln-item-editor";
  field.value = options.value;
  field.style.left = `${options.rect.x}px`;
  field.style.top = `${options.rect.y}px`;
  field.style.width = `${options.rect.width}px`;
  field.style.height = `${options.rect.height}px`;
  let open = true;

  function finish(keep: boolean): void {
    if (!open) return;
    open = false;
    field.remove();
    if (keep) options.onCommit(field.value);
    options.onClose();
  }

  const target: HTMLElement = field;
  target.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      finish(false);
    } else if (event.key === "Enter" && (!options.multiline || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      finish(true);
    }
  });
  const filter = options.filter;
  if (filter !== undefined) {
    field.addEventListener("input", () => {
      const next = filter(field.value);
      if (next === field.value) return;
      const caret = field.selectionStart;
      field.value = next;
      if (caret !== null) field.setSelectionRange(caret, caret);
    });
  }
  field.addEventListener("blur", () => finish(true));
  field.addEventListener("pointerdown", (event) => event.stopPropagation());

  options.container.append(field);
  field.focus();
  field.select();
  return { close: () => finish(true), dismiss: () => finish(false) };
}
