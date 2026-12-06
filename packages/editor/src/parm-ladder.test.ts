import { describe, expect, it } from "vitest";
import {
  FLOAT_LADDER_RUNGS,
  INT_LADDER_RUNGS,
  LADDER_RUNG_HEIGHT,
  LADDER_STEP_PX,
  moveLadder,
  openLadder,
  roundToRung,
  rungAt,
  rungLabel,
} from "./parm-ladder.js";

const press = { x: 200, y: 300 };
/** The screen height of a float ladder's rung, for a ladder opened at `press`. */
function rungY(step: number): number {
  return press.y + (FLOAT_LADDER_RUNGS.indexOf(step) - FLOAT_LADDER_RUNGS.indexOf(1)) * LADDER_RUNG_HEIGHT;
}

describe("ladder rungs", () => {
  it("has the Houdini rungs, top to bottom", () => {
    expect(FLOAT_LADDER_RUNGS).toEqual([100, 10, 1, 0.1, 0.01, 0.001, 0.0001]);
    expect(INT_LADDER_RUNGS).toEqual([100, 10, 1]);
    expect(openLadder("int", 3, press).rungs).toEqual(INT_LADDER_RUNGS);
  });

  it("opens with the rung 1 under the pointer and the value unchanged", () => {
    const float = openLadder("float", 0.5, press);
    expect(float.rungs[float.rung]).toBe(1);
    expect(float.value).toBe(0.5);
    const int = openLadder("int", 3, press);
    expect(int.rungs[int.rung]).toBe(1);
  });

  it("labels rungs with their step", () => {
    expect(FLOAT_LADDER_RUNGS.map(rungLabel)).toEqual(["100", "10", "1", "0.1", "0.01", "0.001", "0.0001"]);
  });
});

describe("rungAt", () => {
  const ladder = openLadder("float", 0, press);

  it("is the rung under the pointer: up for coarser, down for finer", () => {
    expect(ladder.rungs[rungAt(ladder, press.y)]).toBe(1);
    expect(ladder.rungs[rungAt(ladder, press.y - LADDER_RUNG_HEIGHT)]).toBe(10);
    expect(ladder.rungs[rungAt(ladder, press.y - 2 * LADDER_RUNG_HEIGHT)]).toBe(100);
    expect(ladder.rungs[rungAt(ladder, press.y + LADDER_RUNG_HEIGHT)]).toBe(0.1);
    expect(ladder.rungs[rungAt(ladder, press.y + 4 * LADDER_RUNG_HEIGHT)]).toBe(0.0001);
  });

  it("switches at half a rung", () => {
    expect(ladder.rungs[rungAt(ladder, press.y + LADDER_RUNG_HEIGHT / 2 - 1)]).toBe(1);
    expect(ladder.rungs[rungAt(ladder, press.y + LADDER_RUNG_HEIGHT / 2 + 1)]).toBe(0.1);
  });

  it("stays on the end rungs beyond the ladder", () => {
    expect(ladder.rungs[rungAt(ladder, press.y - 1000)]).toBe(100);
    expect(ladder.rungs[rungAt(ladder, press.y + 1000)]).toBe(0.0001);
    const int = openLadder("int", 0, press);
    expect(int.rungs[rungAt(int, press.y + 1000)]).toBe(1);
  });
});

describe("moveLadder", () => {
  it("adds one step per 10 px to the right", () => {
    const ladder = openLadder("float", 2, press);
    expect(moveLadder(ladder, { x: press.x + 9, y: press.y }).value).toBe(2);
    expect(moveLadder(ladder, { x: press.x + LADDER_STEP_PX, y: press.y }).value).toBe(3);
    expect(moveLadder(ladder, { x: press.x + 35, y: press.y }).value).toBe(5);
  });

  it("subtracts one step per 10 px to the left, past zero", () => {
    const ladder = openLadder("float", 2, press);
    expect(moveLadder(ladder, { x: press.x - 9, y: press.y }).value).toBe(2);
    expect(moveLadder(ladder, { x: press.x - 10, y: press.y }).value).toBe(1);
    expect(moveLadder(ladder, { x: press.x - 50, y: press.y }).value).toBe(-3);
  });

  it("does not clamp to any range", () => {
    let ladder = openLadder("float", 0, press);
    ladder = moveLadder(ladder, { x: press.x, y: rungY(100) });
    expect(moveLadder(ladder, { x: press.x + 500, y: rungY(100) }).value).toBe(5000);
  });

  it("switching rungs keeps the value reached so far and counts steps from where the rung was entered", () => {
    let ladder = openLadder("float", 0, press);
    ladder = moveLadder(ladder, { x: press.x + 30, y: press.y }); // 3 steps of 1
    expect(ladder.value).toBe(3);
    ladder = moveLadder(ladder, { x: press.x + 30, y: rungY(0.1) }); // onto 0.1, no sideways move
    expect(ladder.rungs[ladder.rung]).toBe(0.1);
    expect(ladder.value).toBe(3);
    ladder = moveLadder(ladder, { x: press.x + 50, y: rungY(0.1) }); // 2 steps of 0.1
    expect(ladder.value).toBe(3.2);
    ladder = moveLadder(ladder, { x: press.x + 20, y: rungY(0.1) }); // 1 step left of the entry point
    expect(ladder.value).toBe(2.9);
    ladder = moveLadder(ladder, { x: press.x + 20, y: rungY(10) }); // onto 10, no sideways move
    expect(ladder.value).toBe(2.9);
    ladder = moveLadder(ladder, { x: press.x + 30, y: rungY(10) }); // 1 step of 10, rounded to the rung
    expect(ladder.value).toBe(13);
  });

  it("rounds each step to the rung's precision, so a coarse rung snaps a finer value", () => {
    const ladder = openLadder("float", 0.537, press);
    expect(moveLadder(ladder, { x: press.x, y: press.y }).value).toBe(0.537);
    expect(moveLadder(ladder, { x: press.x + 10, y: press.y }).value).toBe(2);
    expect(moveLadder(ladder, { x: press.x - 10, y: press.y }).value).toBe(0);
  });

  it("returns the same ladder when nothing changed", () => {
    const ladder = openLadder("float", 1, press);
    expect(moveLadder(ladder, { x: press.x + 3, y: press.y + 2 })).toBe(ladder);
  });

  it("keeps an int an integer on every rung", () => {
    let ladder = openLadder("int", 7, press);
    ladder = moveLadder(ladder, { x: press.x - 20, y: press.y });
    expect(ladder.value).toBe(5);
    ladder = moveLadder(ladder, { x: press.x - 20, y: press.y - 2 * LADDER_RUNG_HEIGHT }); // onto 100
    ladder = moveLadder(ladder, { x: press.x - 10, y: press.y - 2 * LADDER_RUNG_HEIGHT });
    expect(ladder.rungs[ladder.rung]).toBe(100);
    expect(ladder.value).toBe(105);
    expect(Number.isInteger(ladder.value)).toBe(true);
  });
});

describe("roundToRung", () => {
  it("rounds a float to each rung's precision", () => {
    const value = 1.23456789;
    expect(FLOAT_LADDER_RUNGS.map((step) => roundToRung(value, step, "float"))).toEqual([1, 1, 1, 1.2, 1.23, 1.235, 1.2346]);
  });

  it("removes floating-point noise", () => {
    expect(roundToRung(0.1 + 0.2, 0.1, "float")).toBe(0.3);
    let ladder = openLadder("float", 0, press);
    ladder = moveLadder(ladder, { x: press.x, y: rungY(0.0001) });
    ladder = moveLadder(ladder, { x: press.x + 30, y: rungY(0.0001) });
    expect(ladder.value).toBe(0.0003);
  });

  it("rounds an int to an integer, and never gives -0", () => {
    expect(roundToRung(4.6, 1, "int")).toBe(5);
    expect(Object.is(roundToRung(-0.00001, 0.1, "float"), 0)).toBe(true);
  });
});
