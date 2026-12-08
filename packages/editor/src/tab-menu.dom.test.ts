import { createRegistry, type NodeTypeRef, type NodeTypeRegistry, type PortType } from "@lovely-nodes/core";
import type { NodeIcon } from "./node-icon.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { installNetworkViewStyles } from "./styles.js";
import { openTabMenu } from "./tab-menu.js";
import { types } from "./test/fixtures.js";

const cleanups: (() => void)[] = [];

beforeAll(async () => {
  await page.viewport(1000, 700);
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/**
 * The Tab menu alone, opened in a container beside a button that stands for
 * "elsewhere". `picked` and `closed` record what its callbacks were given.
 */
function open(options: { outputType?: PortType; through?: boolean; types?: NodeTypeRegistry; nodeIcon?: NodeIcon } = {}) {
  installNetworkViewStyles(document);
  const container = document.createElement("div");
  container.style.cssText = "position: fixed; left: 0; top: 0; width: 600px; height: 400px;";
  const elsewhere = document.createElement("button");
  elsewhere.textContent = "elsewhere";
  elsewhere.style.cssText = "position: fixed; left: 620px; top: 20px;";
  document.body.append(container, elsewhere);
  const picked: NodeTypeRef[] = [];
  const calls: string[] = [];
  const menu = openTabMenu({
    container,
    at: { x: 40, y: 40 },
    types,
    ...options,
    onPick: (nodeType) => {
      picked.push(nodeType);
      calls.push("pick");
    },
    onClose: () => calls.push("close"),
  });
  cleanups.push(() => {
    menu.close();
    container.remove();
    elsewhere.remove();
  });
  const element = (): HTMLElement | null => container.querySelector(".ln-tab-menu");
  const search = container.querySelector<HTMLInputElement>(".ln-tab-menu input[type=text]");
  if (search === null) throw new Error("the Tab menu has no search field");
  return {
    container,
    elsewhere,
    search,
    picked,
    calls,
    isOpen: () => element() !== null,
    rows: () => Array.from(container.querySelectorAll<HTMLElement>(".ln-tab-item")),
    /** The text of each row, top to bottom. */
    texts: () => Array.from(container.querySelectorAll<HTMLElement>(".ln-tab-item")).map((row) => row.textContent ?? ""),
    highlighted: () => container.querySelector<HTMLElement>(".ln-tab-item.ln-highlight"),
    showAll: () => container.querySelector<HTMLInputElement>(".ln-tab-filter input"),
    showAllText: () => container.querySelector<HTMLElement>(".ln-tab-filter")?.textContent ?? "",
  };
}

/** Keys the document hears: what would reach the network view's keymap. */
function keysHeardByDocument(): string[] {
  const heard: string[] = [];
  const listener = (event: KeyboardEvent): void => {
    heard.push(event.key);
  };
  document.addEventListener("keydown", listener);
  cleanups.push(() => document.removeEventListener("keydown", listener));
  return heard;
}

describe("Tab menu: search", () => {
  it("opens with the search focused, every type listed and the first row highlighted", () => {
    const menu = open();
    expect(document.activeElement).toBe(menu.search);
    expect(menu.rows()).toHaveLength(Object.keys(types).length);
    expect(menu.highlighted()).toBe(menu.rows()[0]);
  });

  it("filters the list as the user types", async () => {
    const menu = open();
    await userEvent.keyboard("filt");
    expect(menu.search.value).toBe("filt");
    expect(menu.rows()).toHaveLength(1);
    expect(menu.texts()[0]).toContain("filter");
    expect(menu.highlighted()).toBe(menu.rows()[0]);
  });

  it("says so when nothing matches, and Enter then picks nothing", async () => {
    const menu = open();
    await userEvent.keyboard("zzz");
    expect(menu.rows()).toHaveLength(0);
    expect(menu.container.querySelector(".ln-tab-none")?.textContent).toBe("No match");
    await userEvent.keyboard("{Enter}");
    expect(menu.picked).toEqual([]);
    expect(menu.isOpen()).toBe(true);
    await userEvent.keyboard("{Backspace}{Backspace}{Backspace}");
    expect(menu.rows()).toHaveLength(Object.keys(types).length);
  });
});

describe("Tab menu: icons (ADR 0032)", () => {
  it("has no icon slots without the host's nodeIcon", () => {
    const menu = open();
    expect(menu.container.querySelector(".ln-tab-icon")).toBeNull();
  });

  it("lines the labels up after the icon slots, and paints a picture that loads after the menu opened", async () => {
    const withIcon = createRegistry(Object.values(types).map((each) => ({ ...each, icon: "pic" })));
    const image = new Image();
    const menu = open({ types: withIcon, nodeIcon: () => image });
    const canvases = Array.from(menu.container.querySelectorAll<HTMLCanvasElement>(".ln-tab-icon canvas"));
    expect(canvases).toHaveLength(menu.rows().length);
    const labels = menu.rows().map((row) => row.querySelector(".ln-tab-icon + span")!.getBoundingClientRect().left);
    expect(new Set(labels).size).toBe(1);
    const first = canvases[0]!;
    const centre = () => Array.from(first.getContext("2d")!.getImageData(first.width / 2, first.height / 2, 1, 1).data);
    expect(centre()).toEqual([0, 0, 0, 0]);
    image.src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="rgb(0,0,255)"/></svg>')}`;
    await expect.poll(centre).toEqual([0, 0, 255, 255]);
  });
});

describe("Tab menu: picking", () => {
  it("moves the highlight with the arrows and picks it with Enter", async () => {
    const menu = open();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(menu.highlighted()).toBe(menu.rows()[2]);
    await userEvent.keyboard("{ArrowUp}");
    expect(menu.highlighted()).toBe(menu.rows()[1]);
    const text = menu.texts()[1] ?? "";
    await userEvent.keyboard("{Enter}");
    expect(menu.picked).toHaveLength(1);
    expect(text).toContain(String(menu.picked[0]).split("::")[1]);
    expect(menu.calls).toEqual(["pick", "close"]);
    expect(menu.isOpen()).toBe(false);
  });

  it("stops the highlight at either end of the list", async () => {
    const menu = open();
    const count = menu.rows().length;
    await userEvent.keyboard("{ArrowUp}");
    expect(menu.highlighted()).toBe(menu.rows()[0]);
    for (let presses = 0; presses < count + 1; presses++) await userEvent.keyboard("{ArrowDown}");
    expect(menu.highlighted()).toBe(menu.rows()[count - 1]);
  });

  it("picks the row the user clicks", async () => {
    const menu = open();
    const row = menu.rows().find((candidate) => (candidate.textContent ?? "").includes("overlay"));
    if (row === undefined) throw new Error("no overlay row");
    await userEvent.click(row);
    expect(menu.picked).toEqual(["test::overlay::v1"]);
    expect(menu.calls).toEqual(["pick", "close"]);
    expect(menu.isOpen()).toBe(false);
  });

  it("picks the typed match with Enter", async () => {
    const menu = open();
    await userEvent.keyboard("merge{Enter}");
    expect(menu.picked).toEqual(["test::merge::v1"]);
  });
});

describe("Tab menu: closing", () => {
  it("closes on Escape without a pick", async () => {
    const menu = open();
    await userEvent.keyboard("{Escape}");
    expect(menu.isOpen()).toBe(false);
    expect(menu.calls).toEqual(["close"]);
  });

  it("closes on Tab without moving the focus to the next control", async () => {
    const menu = open();
    await userEvent.keyboard("{Tab}");
    expect(menu.isOpen()).toBe(false);
    expect(menu.calls).toEqual(["close"]);
    expect(document.activeElement).not.toBe(menu.elsewhere);
  });

  it("closes on a press elsewhere, and stays open for a press inside", async () => {
    const menu = open();
    await userEvent.click(menu.search);
    expect(menu.isOpen()).toBe(true);
    await userEvent.click(menu.elsewhere);
    expect(menu.isOpen()).toBe(false);
    expect(menu.calls).toEqual(["close"]);
  });

  it("keeps its keys from the document, so the view's keymap does not run them", async () => {
    const heard = keysHeardByDocument();
    const menu = open();
    await userEvent.keyboard("u{Backspace}{ArrowDown}{Escape}");
    expect(heard).toEqual([]);
    expect(menu.isOpen()).toBe(false);
  });
});

describe("Tab menu: the port filter", () => {
  it("offers no checkbox when nothing narrows the list", () => {
    const menu = open();
    expect(menu.showAll()).toBeNull();
  });

  it("lists only types taking the selected output, and counts the hidden ones", () => {
    const menu = open({ outputType: "video" });
    const texts = menu.texts().join(" ");
    expect(texts).toContain("filter");
    expect(texts).not.toContain("source");
    const hidden = Object.keys(types).length - menu.rows().length;
    expect(hidden).toBeGreaterThan(0);
    expect(menu.showAllText()).toBe(`Show all types (${hidden} hidden)`);
  });

  it("lists every type once the checkbox is ticked, keeping the search and its focus", async () => {
    const menu = open({ outputType: "video" });
    await userEvent.keyboard("s");
    const narrowed = menu.rows().length;
    const checkbox = menu.showAll();
    if (checkbox === null) throw new Error("no checkbox");
    await userEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    expect(menu.isOpen()).toBe(true);
    expect(menu.showAllText()).toBe("Show all types");
    expect(menu.rows().length).toBeGreaterThan(narrowed);
    expect(menu.texts().join(" ")).toContain("source");
    expect(menu.search.value).toBe("s");
    // Typing goes on in the search after the click on the checkbox.
    await userEvent.keyboard("o");
    expect(menu.search.value).toBe("so");
    await userEvent.keyboard("{Enter}");
    expect(menu.picked).toEqual(["test::source::v1"]);
  });
});
