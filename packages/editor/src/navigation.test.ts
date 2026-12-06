import { validate, type StoreEvent } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { NODE_HEIGHT, NODE_WIDTH } from "./geometry.js";
import {
  START_NAVIGATION,
  enterSubnet,
  followNavigation,
  goUp,
  jumpTo,
  nearestNetwork,
  pathBarItems,
  rememberView,
  subnetUnder,
  switchView,
  typesOfferedIn,
} from "./navigation.js";
import { EMPTY_SELECTION, scene } from "./scene.js";
import { selectNode } from "./selection.js";
import { graphOf, node, subnet, subnetInput, subnetOutput, subnetTypes, wire } from "./test/fixtures.js";
import { initialView } from "./view.js";

/** `/ › grade › flips`: a subnet inside a subnet, fed from the root. */
const nested = graphOf(
  {
    "/src": node("source", { display: true }),
    "/grade": subnet(),
    "/grade/subnet_input1": subnetInput(1),
    "/grade/flips": subnet(),
    "/grade/subnet_output1": subnetOutput(),
    "/grade/flips/f": node("filter", { display: true }),
  },
  [wire("/src", "/grade"), wire("/grade/subnet_input1", "/grade/flips"), wire("/grade/flips", "/grade/subnet_output1")],
);

describe("entering and leaving subnets", () => {
  it("enters a subnet with nothing selected", () => {
    expect(enterSubnet(nested, "/grade")).toEqual({ network: "/grade", selection: EMPTY_SELECTION });
    expect(enterSubnet(nested, "/grade/flips")).toEqual({ network: "/grade/flips", selection: EMPTY_SELECTION });
  });

  it("does not enter a node that is not a subnet", () => {
    expect(enterSubnet(nested, "/src")).toBeNull();
    expect(enterSubnet(nested, "/missing")).toBeNull();
  });

  it("goes up to the parent and selects the subnet just left", () => {
    expect(goUp(nested, "/grade/flips")).toEqual({ network: "/grade", selection: selectNode("/grade/flips") });
    expect(goUp(nested, "/grade")).toEqual({ network: "/", selection: selectNode("/grade") });
  });

  it("does not go up from the root", () => {
    expect(goUp(nested, "/")).toBeNull();
  });
});

describe("jumpTo", () => {
  it("jumps to an ancestor and selects the subnet on the way back down", () => {
    expect(jumpTo(nested, "/grade/flips", "/")).toEqual({ network: "/", selection: selectNode("/grade") });
    expect(jumpTo(nested, "/grade/flips", "/grade")).toEqual({ network: "/grade", selection: selectNode("/grade/flips") });
  });

  it("jumps elsewhere with nothing selected", () => {
    expect(jumpTo(nested, "/", "/grade/flips")).toEqual({ network: "/grade/flips", selection: EMPTY_SELECTION });
  });

  it("refuses the current network and anything that is not a network", () => {
    expect(jumpTo(nested, "/grade", "/grade")).toBeNull();
    expect(jumpTo(nested, "/grade", "/src")).toBeNull();
    expect(jumpTo(nested, "/grade", "/nowhere")).toBeNull();
  });
});

describe("views per network", () => {
  it("frames a network seen for the first time and restores one seen before", () => {
    const rootView = { network: "/", x: 30, y: -20, scale: 1.5 };
    const into = switchView(rootView, {}, "/grade");
    expect(into.view).toBeNull();
    expect(into.views).toEqual({ "/": { x: 30, y: -20, scale: 1.5 } });

    // Framed and panned inside, then back up: the root comes back as it was.
    const gradeView = { network: "/grade", x: 5, y: 6, scale: 0.5 };
    const back = switchView(gradeView, into.views, "/");
    expect(back.view).toEqual(rootView);
    expect(back.views["/grade"]).toEqual({ x: 5, y: 6, scale: 0.5 });

    // And into the subnet again: its own view, not a fresh frame.
    expect(switchView(rootView, back.views, "/grade").view).toEqual(gradeView);
  });

  it("remembers a view under its network, keeping the same object when nothing changed", () => {
    const views = rememberView({}, { network: "/grade", x: 1, y: 2, scale: 3 });
    expect(views).toEqual({ "/grade": { x: 1, y: 2, scale: 3 } });
    expect(rememberView(views, { network: "/grade", x: 1, y: 2, scale: 3 })).toBe(views);
  });
});

describe("followNavigation", () => {
  const navigation = { network: "/grade/flips", views: { "/": { x: 0, y: 0, scale: 1 }, "/grade/flips": { x: 9, y: 9, scale: 2 } } };

  it("follows a rename of the current network or an ancestor, views included", () => {
    const renamed = graphOf({ "/look": subnet(), "/look/flips": subnet() });
    const events: StoreEvent[] = [
      {
        type: "node:renamed",
        renames: [
          { from: "/grade", to: "/look" },
          { from: "/grade/flips", to: "/look/flips" },
        ],
      },
    ];
    expect(followNavigation(navigation, events, renamed)).toEqual({
      network: "/look/flips",
      views: { "/": { x: 0, y: 0, scale: 1 }, "/look/flips": { x: 9, y: 9, scale: 2 } },
    });
  });

  it("goes up to the nearest network that still exists, keeping the views", () => {
    const withoutFlips = graphOf({ "/grade": subnet() });
    const followed = followNavigation(navigation, [{ type: "node:deleted", path: "/grade/flips" }], withoutFlips);
    expect(followed).toEqual({ network: "/grade", views: navigation.views });
    expect(followNavigation(navigation, [{ type: "graph:replaced" }], graphOf({})).network).toBe("/");
  });

  it("returns the same navigation when nothing it holds changed", () => {
    expect(followNavigation(navigation, [{ type: "node:deleted", path: "/src" }], nested)).toBe(navigation);
    expect(followNavigation(START_NAVIGATION, [], nested)).toBe(START_NAVIGATION);
  });

  it("finds the nearest existing network", () => {
    expect(nearestNetwork(nested, "/grade/flips")).toBe("/grade/flips");
    expect(nearestNetwork(nested, "/grade/gone/deeper")).toBe("/grade");
    expect(nearestNetwork(nested, "/src")).toBe("/");
  });
});

describe("pathBarItems", () => {
  it("lists the root and each subnet down to the current network", () => {
    expect(pathBarItems("/grade/flips")).toEqual([
      { network: "/", label: "/", current: false },
      { network: "/grade", label: "grade", current: false },
      { network: "/grade/flips", label: "flips", current: true },
    ]);
    expect(pathBarItems("/")).toEqual([{ network: "/", label: "/", current: true }]);
  });
});

describe("subnetUnder", () => {
  it("finds the subnet whose body is under the point, for double-click", () => {
    const layout = { "/src": { x: 0, y: 0 }, "/grade": { x: 0, y: 100 } };
    const drawn = scene({
      graph: nested,
      types: subnetTypes,
      layout,
      view: initialView(),
      selection: EMPTY_SELECTION,
      problems: validate(nested, subnetTypes),
    });
    expect(subnetUnder(nested, drawn, { x: NODE_WIDTH / 2, y: 100 + NODE_HEIGHT / 2 })).toBe("/grade");
    expect(subnetUnder(nested, drawn, { x: NODE_WIDTH / 2, y: NODE_HEIGHT / 2 })).toBeNull();
    expect(subnetUnder(nested, drawn, { x: 500, y: 500 })).toBeNull();
  });
});

describe("typesOfferedIn", () => {
  it("offers subnet_input and subnet_output only inside a subnet", () => {
    const atRoot = Object.keys(typesOfferedIn(subnetTypes, nested, "/"));
    expect(atRoot).toContain("core::subnet::v1");
    expect(atRoot).not.toContain("core::subnet_input::v1");
    expect(atRoot).not.toContain("core::subnet_output::v1");
    expect(typesOfferedIn(subnetTypes, nested, "/grade")).toBe(subnetTypes);
  });
});
