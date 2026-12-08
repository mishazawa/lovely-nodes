// The help window (#30): a node's page or the index of every node, drawn from
// nodeHelp.ts over the page. Edge code: only DOM. Esc, the close button or a click
// outside closes it; an index entry opens its page, "All nodes" goes back.
import { OPERATIONS, type OperationDeclaration } from "../operations/index.js";
import { nodeHelpIndex, nodeHelpPage, type HelpRow } from "./nodeHelp.js";

export type HelpDialog = {
  /** Open on a node type's page, or on the index when `declaration` is undefined. */
  show(declaration: OperationDeclaration | undefined): void;
  close(): void;
};

export function mountHelpDialog(): HelpDialog {
  const backdrop = make("div", "help-backdrop");
  const dialog = make("div", "help-dialog");
  dialog.setAttribute("role", "dialog");
  backdrop.append(dialog);
  backdrop.hidden = true;
  document.body.append(backdrop);
  backdrop.addEventListener("pointerdown", (event) => {
    if (event.target === backdrop) close();
  });
  window.addEventListener("keydown", (event) => {
    if (!backdrop.hidden && event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });

  function close(): void {
    backdrop.hidden = true;
  }

  function header(title: string, back: boolean): HTMLElement {
    const bar = make("div", "help-bar");
    if (back) bar.append(button("‹ All nodes", () => show(undefined)));
    bar.append(make("h2", undefined, title), button("✕", close, "Close (Esc)"));
    return bar;
  }

  function showIndex(): void {
    const list = make("div", "help-index");
    for (const entry of nodeHelpIndex(OPERATIONS.map((operation) => operation.declaration))) {
      const item = button("", () => show(OPERATIONS.find((operation) => operation.declaration.name === entry.name)?.declaration));
      item.className = "help-entry";
      item.append(make("strong", undefined, entry.title), withCode(make("span"), entry.summary));
      list.append(item);
    }
    dialog.replaceChildren(header("Nodes", false), list);
  }

  function showPage(declaration: OperationDeclaration): void {
    const page = nodeHelpPage(declaration);
    const body = make("div", "help-body");
    body.append(make("div", "help-type", `sop::${page.name}::v1`), withCode(make("p"), page.description));
    body.append(make("h3", undefined, "Inputs"));
    if (page.inputs.length === 0) body.append(make("p", "help-dim", "None."));
    else {
      const list = make("ol");
      for (const input of page.inputs) list.append(withCode(make("li"), `${input.label}${input.required ? "" : " (optional)"}${input.help === "" ? "" : ": " + input.help}`));
      body.append(list);
    }
    if (page.parms.length > 0) body.append(make("h3", undefined, "Parameters"), table(page.parms));
    for (const multiparm of page.multiparms) body.append(make("h3", undefined, multiparm.count.label), withCode(make("p"), multiparm.count.help), table(multiparm.parms));
    if (page.buttons.length > 0) {
      body.append(make("h3", undefined, "Buttons"));
      const list = make("ul");
      for (const entry of page.buttons) list.append(withCode(make("li"), `${entry.label}: ${entry.help}`));
      body.append(list);
    }
    dialog.replaceChildren(header(page.title, true), body);
  }

  function show(declaration: OperationDeclaration | undefined): void {
    if (declaration === undefined) showIndex();
    else showPage(declaration);
    backdrop.hidden = false;
    dialog.scrollTop = 0;
  }

  return { show, close };
}

function table(rows: readonly HelpRow[]): HTMLElement {
  const element = make("table", "help-parms");
  for (const row of rows) {
    const tr = make("tr");
    const name = make("td");
    name.append(make("div", undefined, row.label), make("code", undefined, row.name));
    const detail = make("td");
    detail.append(withCode(make("div"), row.help), make("div", "help-dim", `${row.kind}, default ${row.default}`));
    tr.append(name, detail);
    element.append(tr);
  }
  return element;
}

/** `text` into `element`, with `backticked` spans as code. */
function withCode<E extends HTMLElement>(element: E, text: string): E {
  text.split("`").forEach((part, i) => element.append(i % 2 === 1 ? make("code", undefined, part) : document.createTextNode(part)));
  return element;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== undefined) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(text: string, onClick: () => void, title?: string): HTMLButtonElement {
  const element = make("button", undefined, text);
  element.type = "button";
  if (title !== undefined) element.title = title;
  element.addEventListener("click", onClick);
  return element;
}
