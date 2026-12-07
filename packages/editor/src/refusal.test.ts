import { afterEach, describe, expect, it, vi } from "vitest";
import { reportRefusal, type Refusal } from "./refusal.js";

const refusal: Refusal = {
  action: "graph/edit",
  message: "That change was refused",
  error: { type: "path-not-found", path: "/missing" },
};

describe("reportRefusal", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("with a listener, calls it once with the refusal and writes nothing to the console", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const listener = vi.fn();
    reportRefusal(refusal, listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(refusal);
    expect(warn).not.toHaveBeenCalled();
  });

  it("without a listener, writes a console warning with the error", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    reportRefusal(refusal, undefined);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[1]).toBe(refusal.error);
  });
});
