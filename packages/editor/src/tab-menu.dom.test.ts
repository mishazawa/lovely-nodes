import { createRegistry, type NodeType, type NodeTypeRef, type NodeTypeRegistry, type PortType } from "@lovely-nodes/core";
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
function open(
  options: {
    outputType?: PortType;
    through?: boolean;
    types?: NodeTypeRegistry;
    nodeIcon?: NodeIcon;
    at?: { x: number; y: number };
    width?: number;
  } = {},
) {
  installNetworkViewStyles(document);
  const container = document.createElement("div");
  container.style.cssText = `position: fixed; left: 0; top: 0; width: ${options.width ?? 600}px; height: 400px;`;
  const elsewhere = document.createElement("button");
  elsewhere.textContent = "elsewhere";
  elsewhere.style.cssText = "position: fixed; left: 620px; top: 20px;";
  document.body.append(container, elsewhere);
  const picked: NodeTypeRef[] = [];
  const calls: string[] = [];
  const menu = openTabMenu({
    container,
    ...options,
    at: options.at ?? { x: 40, y: 40 },
    types: options.types ?? types,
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
    /** The submenu panels open beside the menu, outermost first. */
    panels: () => Array.from(container.querySelectorAll<HTMLElement>(".ln-tab-panel")),
    /** The text of each row of the top level (the menu's own list). */
    topTexts: () => Array.from(container.querySelectorAll<HTMLElement>(".ln-tab-menu > .ln-tab-list > .ln-tab-item")).map((row) => row.textContent ?? ""),
    /** The text of each row of a submenu panel. */
    panelTexts: (panel: HTMLElement) => Array.from(panel.querySelectorAll<HTMLElement>(".ln-tab-item")).map((row) => row.textContent ?? ""),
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

/** The fixture's types with Tab submenu paths: Generate holds source, Video filter and overlay (in Transform), the rest none. */
function withCategories(): NodeTypeRegistry {
  const filed = (ref: string, category: string): NodeType => {
    const nodeType = types[ref];
    if (nodeType === undefined) throw new Error(`no fixture type ${ref}`);
    return { ...nodeType, category };
  };
  return {
    ...types,
    "test::source::v1": filed("test::source::v1", "Generate"),
    "test::filter::v1": filed("test::filter::v1", "Video/Transform"),
    "test::overlay::v1": filed("test::overlay::v1", "Video"),
  };
}

describe("Tab menu: submenus", () => {
  it("shows submenus, then the types with no category, while nothing is typed; typing searches them all, flat", async () => {
    const menu = open({ types: withCategories() });
    expect(menu.topTexts()).toEqual(["Generate▸", "Video▸", "audioaudio", "mergemerge", "mixmix"]);
    await userEvent.keyboard("filt");
    expect(menu.topTexts()).toEqual(["filterfilter"]);
    await userEvent.keyboard("{Backspace>4/}");
    expect(menu.topTexts()[0]).toBe("Generate▸");
  });

  it("opens a submenu beside the menu with the right arrow or Enter, picks in it, and closes it with the left arrow", async () => {
    const menu = open({ types: withCategories() });
    // The pointer rests away from the menu, so panels opening under it do not take the highlight;
    // the arrows start from the top row, whichever row the pointer lit as the menu opened under it.
    await userEvent.hover(menu.elsewhere);
    await userEvent.keyboard("{ArrowUp>5/}{ArrowDown}{ArrowRight}");
    const [video] = menu.panels();
    if (video === undefined) throw new Error("no submenu panel");
    expect(menu.panelTexts(video)).toEqual(["Transform▸", "overlayoverlay"]);
    const menuBox = menu.container.querySelector(".ln-tab-menu")?.getBoundingClientRect();
    const panelBox = video.getBoundingClientRect();
    expect(panelBox.left).toBeGreaterThan((menuBox?.right ?? 0) - 10);
    expect(video.querySelector(".ln-highlight")?.textContent).toBe("Transform▸");
    await userEvent.keyboard("{Enter}");
    expect(menu.panels()).toHaveLength(2);
    await userEvent.keyboard("{ArrowLeft}");
    expect(menu.panels()).toHaveLength(1);
    expect(menu.search).toBe(document.activeElement);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(menu.picked).toEqual(["test::overlay::v1"]);
    expect(menu.calls).toEqual(["pick", "close"]);
  });

  it("opens a submenu when the pointer rests on its row, and picks the row clicked in it", async () => {
    const menu = open({ types: withCategories() });
    const video = menu.rows().find((row) => row.textContent === "Video▸");
    if (video === undefined) throw new Error("no Video row");
    await userEvent.hover(video);
    await expect.poll(() => menu.panels().length).toBe(1);
    const transform = menu.rows().find((row) => row.textContent === "Transform▸");
    if (transform === undefined) throw new Error("no Transform row");
    await userEvent.click(transform);
    expect(menu.panels()).toHaveLength(2);
    expect(menu.isOpen()).toBe(true);
    const filter = menu.rows().find((row) => row.textContent === "filterfilter");
    if (filter === undefined) throw new Error("no filter row");
    await userEvent.click(filter);
    expect(menu.picked).toEqual(["test::filter::v1"]);
    expect(menu.isOpen()).toBe(false);
  });

  it("keeps the open submenu while the pointer crosses another row on its way into it", async () => {
    const menu = open({ types: withCategories() });
    const row = (text: string): HTMLElement => {
      const found = menu.rows().find((each) => each.textContent === text);
      if (found === undefined) throw new Error(`no row ${text}`);
      return found;
    };
    await userEvent.hover(row("Video▸"));
    await expect.poll(() => menu.panels().length).toBe(1);
    // Across Generate and straight on into the Video panel, quicker than the rest
    // that would switch: the events are sent in one go, as a fast move sends them.
    row("Generate▸").dispatchEvent(new PointerEvent("pointerenter"));
    const [entered] = menu.panels();
    entered?.dispatchEvent(new PointerEvent("pointerenter"));
    row("overlayoverlay").dispatchEvent(new PointerEvent("pointerenter"));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const [panel] = menu.panels();
    expect(panel === undefined ? [] : menu.panelTexts(panel)).toEqual(["Transform▸", "overlayoverlay"]);
    expect(row("Video▸").classList.contains("ln-open")).toBe(true);
  });

  it("gives submenu rows an empty icon slot with the host's nodeIcon, so all labels line up", () => {
    const image = document.createElement("canvas");
    const menu = open({ types: withCategories(), nodeIcon: () => image });
    const submenu = menu.rows().find((row) => row.textContent === "Video▸");
    expect(submenu?.querySelector(".ln-tab-icon")?.children).toHaveLength(0);
    const labels = menu.rows().map((row) => row.querySelector(".ln-tab-icon + span")?.getBoundingClientRect().left);
    expect(new Set(labels).size).toBe(1);
  });

  it("opens to the left where the view has no room on the right", async () => {
    const menu = open({ types: withCategories(), at: { x: 400, y: 40 } });
    await userEvent.hover(menu.elsewhere);
    await userEvent.keyboard("{ArrowUp>5/}{ArrowDown}{ArrowRight}");
    const [panel] = menu.panels();
    const menuBox = menu.container.querySelector(".ln-tab-menu")?.getBoundingClientRect();
    expect(panel?.getBoundingClientRect().right ?? Infinity).toBeLessThan((menuBox?.left ?? 0) + 10);
    expect(panel?.getBoundingClientRect().left ?? -1).toBeGreaterThanOrEqual(0);
  });

  it("closes the submenus with the menu on a press elsewhere but not inside a panel", async () => {
    const menu = open({ types: withCategories() });
    await userEvent.hover(menu.elsewhere);
    await userEvent.keyboard("{ArrowUp>5/}{ArrowDown}{ArrowRight}");
    const [panel] = menu.panels();
    if (panel === undefined) throw new Error("no panel");
    // On its padding, between no rows.
    await userEvent.click(panel, { position: { x: 2, y: 2 } });
    expect(menu.isOpen()).toBe(true);
    await userEvent.click(menu.elsewhere);
    expect(menu.isOpen()).toBe(false);
    expect(menu.panels()).toHaveLength(0);
  });
});
