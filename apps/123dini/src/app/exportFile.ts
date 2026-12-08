// Export (#30): the display node's geometry as a file to download, Wavefront OBJ or
// binary glTF. The writers are the geometry layer's; this names the file and wraps
// the bytes.
import { writeGlb, writeObj, type Geometry } from "../geometry/index.js";

export type ExportFormat = "obj" | "glb";

/** The file name of an export: the scene's name without its `.123dini.json`, or `untitled`, and the format's extension. */
export function exportFileName(sceneName: string | undefined, format: ExportFormat): string {
  const base = (sceneName ?? "").replace(/(\.123dini)?\.json$/i, "").trim();
  return `${base === "" ? "untitled" : base}.${format}`;
}

/** The file's contents and type. */
export function exportBlob(geometry: Geometry, format: ExportFormat): Blob {
  if (format === "obj") return new Blob([writeObj(geometry)], { type: "model/obj" });
  const bytes = writeGlb(geometry);
  return new Blob([bytes.buffer as ArrayBuffer], { type: "model/gltf-binary" });
}
