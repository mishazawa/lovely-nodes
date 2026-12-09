// New, Open and Save in the page, and the autosave to localStorage (ADR 0012);
// Export of the display geometry as OBJ or glTF (#30, exportFile.ts); Examples opens
// one of the example scenes (examples.ts).
// Edge code: the decisions (what a scene file holds, how one is read) are in
// sceneFile.ts. Ctrl/Cmd+S saves and Ctrl/Cmd+O opens.
import { emptyGraph } from "@lovely-nodes/core";
import { EMPTY_EDITOR_DATA, type EditorStore } from "@lovely-nodes/editor";
import type { Geometry } from "../geometry/index.js";
import { EXAMPLES, exampleFileName, exampleScene, type Example } from "./examples.js";
import { exportBlob, exportFileName, type ExportFormat } from "./exportFile.js";
import { openScene, sceneFileName, sceneText, type SceneNotice } from "./sceneFile.js";

const AUTOSAVE_KEY = "123dini.scene";
const NAME_KEY = "123dini.sceneName";
/** Set while the autosaved scene has changes not saved to a file. */
const EDITED_KEY = "123dini.sceneEdited";
/** How long the scene must stay unchanged before it is autosaved. */
const AUTOSAVE_DELAY_MS = 400;

export type Autosave = {
  /** The scene text, or null when there is none or storage is blocked. */
  readonly text: string | null;
  /** The file name it was saved or opened under. */
  readonly name: string | null;
  /** Whether it has changes not saved to a file. */
  readonly edited: boolean;
};

export function readAutosave(): Autosave {
  try {
    return { text: localStorage.getItem(AUTOSAVE_KEY), name: localStorage.getItem(NAME_KEY), edited: localStorage.getItem(EDITED_KEY) !== null };
  } catch {
    return { text: null, name: null, edited: false };
  }
}

export type SceneMenuOptions = {
  readonly menu: HTMLElement;
  readonly editorStore: EditorStore;
  /** The name the scene was saved or opened under, if any. */
  readonly name: string | null;
  /** Whether the starting scene already has changes not saved to a file. */
  readonly edited: boolean;
  /** Called with what to tell the user after New, Open or a failed save. */
  readonly onNotices: (notices: readonly SceneNotice[]) => void;
  /** Called when New, Open or an example replaced the scene, before it is cooked and before the scene counts as unedited. */
  readonly onReplaced?: (how: "new" | "open" | "example") => void;
  /** Help in the menu bar (and F1): the selected node's help, or the index. */
  readonly onHelp?: () => void;
  /** The geometry Export writes: the display node's of the current network, if there is one. */
  readonly exportGeometry?: () => Geometry | undefined;
};

export function mountSceneMenu({ menu, editorStore, name: startName, edited: startEdited, onNotices, onReplaced = () => {}, onHelp = () => {}, exportGeometry = () => undefined }: SceneMenuOptions): void {
  let name: string | undefined = startName ?? undefined;
  /** The scene text when it was last saved to a file or opened; differs once edited. */
  let fileText = startEdited ? "" : currentText();
  let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
  let autosaveFailed = false;

  const title = document.createElement("span");
  title.className = "menu-title";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.hidden = true;
  menu.replaceChildren(
    button("New", "A new, empty scene", newScene),
    button("Open…", "Open a scene file (Ctrl/Cmd+O)", () => fileInput.click()),
    button("Save", "Save the scene to a file (Ctrl/Cmd+S)", save),
    examplesMenu(openExample),
    button("Export OBJ", "Export the display node's geometry as a Wavefront OBJ file", () => exportAs("obj")),
    button("Export glTF", "Export the display node's geometry as a binary glTF file (.glb)", () => exportAs("glb")),
    button("Help", "The selected node's help, or every node's (F1)", onHelp),
    title,
    fileInput,
  );

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file !== undefined) void openFile(file);
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "F1") {
      event.preventDefault();
      onHelp();
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key === "s") {
      event.preventDefault();
      save();
    } else if (key === "o") {
      event.preventDefault();
      fileInput.click();
    }
  });
  editorStore.subscribe(() => {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(autosave, AUTOSAVE_DELAY_MS);
    showTitle();
  });
  // A reload or a closed tab must not lose the last edit still waiting for its timer.
  window.addEventListener("pagehide", autosave);
  window.addEventListener("beforeunload", autosave);
  showTitle();

  function currentText(): string {
    return sceneText(editorStore.getGraph(), editorStore.getData());
  }

  function edited(): boolean {
    return currentText() !== fileText;
  }

  function showTitle(): void {
    const label = sceneFileName(name);
    const mark = edited() ? " •" : "";
    title.textContent = `${label}${mark}`;
    document.title = `${label}${mark} — 123dini`;
  }

  function mayDiscard(): boolean {
    return !edited() || window.confirm("The scene has changes not saved to a file. Discard them?");
  }

  function newScene(): void {
    if (!mayDiscard()) return;
    editorStore.replace(emptyGraph(), EMPTY_EDITOR_DATA);
    onReplaced("new");
    name = undefined;
    fileText = currentText();
    autosave();
    showTitle();
    onNotices([]);
  }

  async function openFile(file: File): Promise<void> {
    if (!mayDiscard()) return;
    const opened = openScene(await file.text(), editorStore.types);
    onNotices(opened.notices);
    if (!opened.ok) return;
    editorStore.replace(opened.graph, opened.editor);
    onReplaced("open");
    name = file.name;
    fileText = currentText();
    autosave();
    showTitle();
  }

  function save(): void {
    const text = currentText();
    name = sceneFileName(name);
    download(new Blob([text], { type: "application/json" }), name);
    fileText = text;
    autosave();
    showTitle();
  }

  function openExample(example: Example): void {
    if (!mayDiscard()) return;
    const scene = exampleScene(example, editorStore.types);
    editorStore.replace(scene.graph, scene.editor);
    onReplaced("example");
    name = exampleFileName(example);
    fileText = currentText();
    autosave();
    showTitle();
    onNotices([]);
  }

  function exportAs(format: ExportFormat): void {
    const geometry = exportGeometry();
    if (geometry === undefined) {
      onNotices([{ severity: "warning", text: "Nothing to export: the network has no display node." }]);
      return;
    }
    download(exportBlob(geometry, format), exportFileName(name, format));
  }

  function autosave(): void {
    clearTimeout(autosaveTimer);
    try {
      localStorage.setItem(AUTOSAVE_KEY, currentText());
      if (name === undefined) localStorage.removeItem(NAME_KEY);
      else localStorage.setItem(NAME_KEY, name);
      if (edited()) localStorage.setItem(EDITED_KEY, "1");
      else localStorage.removeItem(EDITED_KEY);
      autosaveFailed = false;
    } catch {
      // Storage full or blocked: say so once, keep working in memory.
      if (!autosaveFailed) onNotices([{ severity: "warning", text: "The scene could not be autosaved: browser storage is full or blocked. Save it to a file." }]);
      autosaveFailed = true;
    }
  }
}

/** The Examples button and the list it opens below it; a pick or a click elsewhere closes it. */
function examplesMenu(onPick: (example: Example) => void): HTMLElement {
  const holder = document.createElement("div");
  holder.className = "menu-examples";
  const list = document.createElement("div");
  list.className = "menu-list";
  list.hidden = true;
  for (const example of EXAMPLES) {
    list.append(
      button(example.title, example.description, () => {
        list.hidden = true;
        onPick(example);
      }),
    );
  }
  const toggle = button("Examples ▾", "Open an example scene", () => {
    list.hidden = !list.hidden;
  });
  document.addEventListener("pointerdown", (event) => {
    if (!holder.contains(event.target as Node)) list.hidden = true;
  });
  holder.append(toggle, list);
  return holder;
}

function download(blob: Blob, fileName: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(link.href);
}

function button(label: string, help: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.title = help;
  element.addEventListener("click", onClick);
  return element;
}
