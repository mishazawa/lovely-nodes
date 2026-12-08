import { describe, expect, it } from "vitest";
import { oncePerFrame } from "./oncePerFrame.js";

/** A frame scheduler the test steps by hand. */
function manualFrames(): { schedule: (callback: () => void) => void; frame: () => void; waiting: () => number } {
  let callbacks: (() => void)[] = [];
  return {
    schedule: (callback) => { callbacks.push(callback); },
    frame: () => {
      const due = callbacks;
      callbacks = [];
      for (const callback of due) callback();
    },
    waiting: () => callbacks.length,
  };
}

describe("oncePerFrame", () => {
  it("runs nothing until the frame comes", () => {
    const frames = manualFrames();
    const request = oncePerFrame(frames.schedule);
    const runs: number[] = [];
    request(() => runs.push(1));
    expect(runs).toEqual([]);
    frames.frame();
    expect(runs).toEqual([1]);
  });

  it("runs only the last request of a frame, scheduling one frame", () => {
    const frames = manualFrames();
    const request = oncePerFrame(frames.schedule);
    const runs: number[] = [];
    request(() => runs.push(1));
    request(() => runs.push(2));
    request(() => runs.push(3));
    expect(frames.waiting()).toBe(1);
    frames.frame();
    expect(runs).toEqual([3]);
  });

  it("schedules again for a request after the run", () => {
    const frames = manualFrames();
    const request = oncePerFrame(frames.schedule);
    const runs: number[] = [];
    request(() => runs.push(1));
    frames.frame();
    request(() => runs.push(2));
    expect(frames.waiting()).toBe(1);
    frames.frame();
    expect(runs).toEqual([1, 2]);
  });

  it("schedules a new frame for a request made during the run", () => {
    const frames = manualFrames();
    const request = oncePerFrame(frames.schedule);
    const runs: number[] = [];
    request(() => {
      runs.push(1);
      request(() => runs.push(2));
    });
    frames.frame();
    expect(runs).toEqual([1]);
    frames.frame();
    expect(runs).toEqual([1, 2]);
  });
});
