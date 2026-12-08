import { describe, expect, it } from "vitest";
import type { Point } from "./geometry.js";
import { NODE_SHAPES, SHAPE_LABELS, isNodeShape, outlineSvgPath, shapeOutline } from "./node-shape.js";

const BOX = { x: 10, y: 20, width: 150, height: 30 };

function bounds(points: readonly Point[]) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

describe("node shapes (ADR 0034)", () => {
  it("lists five shapes, rectangle first, each with a label; isNodeShape knows only those", () => {
    expect(NODE_SHAPES).toEqual(["rectangle", "pill", "hexagon", "funnel-down", "arrow-down"]);
    for (const shape of NODE_SHAPES) expect(SHAPE_LABELS[shape]).not.toBe("");
    expect(isNodeShape("hexagon")).toBe(true);
    expect(isNodeShape("star")).toBe(false);
    expect(isNodeShape(3)).toBe(false);
  });

  it("a rectangle and a pill are the box with rounded corners, the pill's as round as the box is high", () => {
    expect(shapeOutline("rectangle", BOX)).toEqual({ kind: "round-rect", rect: BOX, radius: 4 });
    expect(shapeOutline("pill", BOX)).toEqual({ kind: "round-rect", rect: BOX, radius: 15 });
  });

  it("every polygon fits the box exactly and touches the middle of its top and bottom edges, where the ports are", () => {
    for (const shape of ["hexagon", "funnel-down", "arrow-down"] as const) {
      const outline = shapeOutline(shape, BOX);
      if (outline.kind !== "polygon") throw new Error(`${shape} is not a polygon`);
      expect(bounds(outline.points)).toEqual(BOX);
      const middle = BOX.x + BOX.width / 2;
      const top = outline.points.filter((point) => point.y === BOX.y);
      const bottom = outline.points.filter((point) => point.y === BOX.y + BOX.height);
      expect(Math.min(...top.map((point) => point.x))).toBeLessThanOrEqual(middle);
      expect(Math.max(...top.map((point) => point.x))).toBeGreaterThanOrEqual(middle);
      expect(Math.min(...bottom.map((point) => point.x))).toBeLessThanOrEqual(middle);
      expect(Math.max(...bottom.map((point) => point.x))).toBeGreaterThanOrEqual(middle);
    }
  });

  it("a hexagon points at both ends, a funnel narrows downwards, an arrow points down at the middle", () => {
    expect(shapeOutline("hexagon", BOX)).toEqual({
      kind: "polygon",
      points: [
        { x: 20, y: 20 },
        { x: 150, y: 20 },
        { x: 160, y: 35 },
        { x: 150, y: 50 },
        { x: 20, y: 50 },
        { x: 10, y: 35 },
      ],
    });
    expect(shapeOutline("funnel-down", BOX)).toMatchObject({ points: [{ x: 10, y: 20 }, { x: 160, y: 20 }, { x: 148, y: 50 }, { x: 22, y: 50 }] });
    expect(shapeOutline("arrow-down", BOX)).toMatchObject({ points: [{ x: 10, y: 20 }, { x: 160, y: 20 }, { x: 160, y: 42 }, { x: 85, y: 50 }, { x: 10, y: 42 }] });
  });

  it("keeps the points inside a small box (the palette's previews)", () => {
    const small = { x: 0, y: 0, width: 20, height: 8 };
    for (const shape of NODE_SHAPES) {
      const outline = shapeOutline(shape, small);
      if (outline.kind === "polygon") expect(bounds(outline.points)).toEqual(small);
      else expect(outline.radius).toBeLessThanOrEqual(4);
    }
  });

  it("outlineSvgPath draws a polygon as straight edges and a rounded rectangle with arcs", () => {
    expect(outlineSvgPath({ kind: "polygon", points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 3 }] })).toBe("M0 0 L4 0 L2 3 Z");
    expect(outlineSvgPath({ kind: "round-rect", rect: { x: 0, y: 0, width: 10, height: 4 }, radius: 2 })).toBe(
      "M2 0 H8 A2 2 0 0 1 10 2 V2 A2 2 0 0 1 8 4 H2 A2 2 0 0 1 0 2 V2 A2 2 0 0 1 2 0 Z",
    );
  });
});
