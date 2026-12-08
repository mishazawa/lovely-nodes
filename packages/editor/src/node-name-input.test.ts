import { describe, expect, it } from "vitest";
import { nodeNameInput } from "./node-name-input.js";

describe("nodeNameInput", () => {
  it("turns every space into an underscore and leaves the rest", () => {
    expect(nodeNameInput("my blur  2")).toBe("my_blur__2");
    expect(nodeNameInput("blur1")).toBe("blur1");
  });
});
