import { describe, expect, it } from "vitest";
import { cubeFixture, emptyGeometry, geometryFromArrays, quadFixture, writeGlb } from "./index.js";

type Gltf = {
  asset: { version: string };
  meshes?: { primitives: { attributes: Record<string, number>; indices: number; mode: number }[] }[];
  accessors?: { bufferView: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] }[];
  bufferViews?: { byteOffset: number; byteLength: number }[];
  buffers?: { byteLength: number }[];
};

/** The JSON and binary chunks of a .glb, checked against the container's rules. */
function readGlb(bytes: Uint8Array): { json: Gltf; bin: Uint8Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(view.getUint32(0, true)).toBe(0x46546c67);
  expect(view.getUint32(4, true)).toBe(2);
  expect(view.getUint32(8, true)).toBe(bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  expect(jsonLength % 4).toBe(0);
  expect(view.getUint32(16, true)).toBe(0x4e4f534a);
  const json = JSON.parse(String.fromCharCode(...bytes.subarray(20, 20 + jsonLength))) as Gltf;
  const at = 20 + jsonLength;
  if (at === bytes.byteLength) return { json, bin: new Uint8Array() };
  expect(view.getUint32(at + 4, true)).toBe(0x004e4942);
  return { json, bin: bytes.subarray(at + 8, at + 8 + view.getUint32(at, true)) };
}

function accessorData(gltf: Gltf, bin: Uint8Array, index: number): number[] {
  const accessor = gltf.accessors?.[index];
  const view = gltf.bufferViews?.[accessor?.bufferView ?? -1];
  if (accessor === undefined || view === undefined) throw new Error("no accessor");
  const bytes = bin.slice(view.byteOffset, view.byteOffset + view.byteLength);
  return Array.from(accessor.componentType === 5126 ? new Float32Array(bytes.buffer) : new Uint32Array(bytes.buffer));
}

describe("writeGlb", () => {
  it("writes a quad as two triangles over its four vertices, with bounds and unit normals", () => {
    const { json, bin } = readGlb(writeGlb(quadFixture()));
    expect(json.asset.version).toBe("2.0");
    const primitive = json.meshes?.[0]?.primitives[0];
    expect(primitive?.mode).toBe(4);
    const position = json.accessors?.[primitive?.attributes["POSITION"] ?? -1];
    expect(position?.count).toBe(4);
    expect(position?.min).toEqual([-0.5, 0, -0.5]);
    expect(position?.max).toEqual([0.5, 0, 0.5]);
    expect(accessorData(json, bin, primitive?.indices ?? -1)).toHaveLength(6);
    const normals = accessorData(json, bin, primitive?.attributes["NORMAL"] ?? -1);
    for (let i = 0; i < normals.length; i += 3) expect(Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0)).toBeCloseTo(1);
    expect(json.buffers?.[0]?.byteLength).toBe(bin.byteLength);
  });

  it("keeps vertex seams: a cube is 24 vertices and 12 triangles", () => {
    const { json, bin } = readGlb(writeGlb(cubeFixture()));
    const primitive = json.meshes?.[0]?.primitives[0];
    expect(json.accessors?.[primitive?.attributes["POSITION"] ?? -1]?.count).toBe(24);
    expect(accessorData(json, bin, primitive?.indices ?? -1)).toHaveLength(36);
  });

  it("writes open polylines as lines, and Cd and uv (v flipped) when present", () => {
    const geometry = geometryFromArrays({
      points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [5, 0, 0], [6, 0, 0]],
      polygons: [[0, 1, 2], [3, 4]],
      open: [1],
      pointAttributes: { Cd: { type: "vector", values: [[1, 0, 0], [1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 0]] } },
      vertexAttributes: { uv: { type: "vector", values: [[0, 0.25, 0], [1, 0, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]] } },
    });
    const { json, bin } = readGlb(writeGlb(geometry));
    const [triangles, lines] = json.meshes?.[0]?.primitives ?? [];
    expect(triangles?.mode).toBe(4);
    expect(lines?.mode).toBe(1);
    expect(accessorData(json, bin, lines?.indices ?? -1)).toEqual([3, 4]);
    expect(accessorData(json, bin, triangles?.attributes["COLOR_0"] ?? -1).slice(0, 3)).toEqual([1, 0, 0]);
    expect(accessorData(json, bin, triangles?.attributes["TEXCOORD_0"] ?? -1).slice(0, 2)).toEqual([0, 0.75]);
  });

  it("writes a valid empty scene for geometry with no primitives", () => {
    const { json, bin } = readGlb(writeGlb(emptyGeometry()));
    expect(json.meshes).toBeUndefined();
    expect(bin).toHaveLength(0);
  });
});
