// Runs the latest of many requests once, on the next frame (ADR 0009: live cooking,
// one cook per frame). A slider drag sets a parm on every pointer step, often several
// times a frame; only the last value is worth cooking.

/** Asks for `callback` to run once, later: `requestAnimationFrame` in the page. */
export type FrameScheduler = (callback: () => void) => void;

/**
 * Returns `request(work)`: the first request of a frame schedules a run, later ones in
 * the same frame replace the pending work, and the run does the last one given.
 */
export function oncePerFrame(schedule: FrameScheduler): (work: () => void) => void {
  let pending: (() => void) | undefined;
  return (work) => {
    const alreadyScheduled = pending !== undefined;
    pending = work;
    if (alreadyScheduled) return;
    schedule(() => {
      const run = pending;
      pending = undefined;
      run?.();
    });
  };
}
