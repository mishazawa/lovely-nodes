import { describe, expect, it } from "vitest";
import { cubeFixture } from "../geometry/index.js";
import { exportBlob, exportFileName } from "./exportFile.js";

describe("exportFileName", () => {
  it("is the scene's name with the format's extension", () => {
    expect(exportFileName("house.123dini.json", "obj")).toBe("house.obj");
    expect(exportFileName("house.json", "glb")).toBe("house.glb");
    expect(exportFileName(undefined, "obj")).toBe("untitled.obj");
    expect(exportFileName(".123dini.json", "glb")).toBe("untitled.glb");
  });
});

describe("exportBlob", () => {
  it("holds the file of the format", async () => {
    expect(await exportBlob(cubeFixture(), "obj").text()).toMatch(/^# 123dini\nv /);
    const glb = new Uint8Array(await exportBlob(cubeFixture(), "glb").arrayBuffer());
    expect(String.fromCharCode(...glb.subarray(0, 4))).toBe("glTF");
  });
});
