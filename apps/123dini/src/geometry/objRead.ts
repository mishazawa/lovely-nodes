// Wavefront OBJ, read (import, #30; the File node). `v` lines are points (with
// `Cd` when every one carries a colour after its position, a common extension), `f`
// closed polygons, `l` open polylines. A face's `vt` and `vn` become the vertex
// attributes `uv` and `N`, 0 on corners that name none. `g` and `o` names become
// primitive groups. Indices count from 1, or back from the end when negative.
// Materials, smoothing, `p` points and other statements are skipped. Pure.
import type { AttributeInput } from "./geometryFromArrays.js";
import { geometryFromArrays } from "./geometryFromArrays.js";
import type { Geometry } from "./geometry.js";

export type ObjReadResult = {
  readonly geometry: Geometry;
  /** What was skipped and why, at most one line per kind of problem. */
  readonly problems: readonly string[];
};

export function readObj(text: string): ObjReadResult {
  const points: number[][] = [];
  const colors: number[][] = [];
  let allColored = true;
  const texcoords: number[][] = [];
  const normals: number[][] = [];
  const polygons: number[][] = [];
  const open: number[] = [];
  const cornerUv: (number | undefined)[] = [];
  const cornerN: (number | undefined)[] = [];
  const groups: Record<string, number[]> = {};
  let current: string[] = [];
  const problems = new Map<string, number>();
  const problem = (kind: string) => problems.set(kind, (problems.get(kind) ?? 0) + 1);

  const lines = text.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    let line = lines[n] as string;
    // A trailing backslash joins the next line.
    while (line.endsWith("\\") && n + 1 < lines.length) line = line.slice(0, -1) + " " + (lines[++n] as string);
    const hash = line.indexOf("#");
    const words = (hash >= 0 ? line.slice(0, hash) : line).trim().split(/\s+/);
    const keyword = words[0];
    switch (keyword) {
      case "v": {
        const values = words.slice(1).map(Number);
        if (values.length < 3 || values.slice(0, 3).some((value) => !Number.isFinite(value))) {
          problem("a point with fewer than three numbers");
          points.push([0, 0, 0]);
          allColored = false;
          break;
        }
        points.push(values.slice(0, 3));
        if (values.length >= 6 && values.slice(3, 6).every(Number.isFinite)) colors.push(values.slice(3, 6));
        else allColored = false;
        break;
      }
      case "vt":
        texcoords.push([Number(words[1] ?? 0) || 0, Number(words[2] ?? 0) || 0, Number(words[3] ?? 0) || 0]);
        break;
      case "vn":
        normals.push([Number(words[1] ?? 0) || 0, Number(words[2] ?? 0) || 0, Number(words[3] ?? 0) || 0]);
        break;
      case "f":
      case "l": {
        const corners: number[] = [];
        const uvs: (number | undefined)[] = [];
        const ns: (number | undefined)[] = [];
        let broken = false;
        for (const word of words.slice(1)) {
          const [p, t, nn] = word.split("/");
          const point = index(p, points.length);
          if (point === undefined) {
            broken = true;
            break;
          }
          corners.push(point);
          uvs.push(index(t, texcoords.length));
          ns.push(index(nn, normals.length));
        }
        const face = keyword === "f";
        if (broken) {
          problem(`a ${face ? "face" : "line"} naming a point that does not exist`);
          break;
        }
        if (corners.length < (face ? 3 : 2)) {
          problem(`a ${face ? "face with fewer than three" : "line with fewer than two"} corners`);
          break;
        }
        const prim = polygons.length;
        polygons.push(corners);
        if (!face) open.push(prim);
        for (let i = 0; i < corners.length; i++) {
          cornerUv.push(face ? uvs[i] : undefined);
          cornerN.push(face ? ns[i] : undefined);
        }
        for (const name of current) (groups[name] ??= []).push(prim);
        break;
      }
      case "g":
      case "o":
        current = words.slice(1).map(groupName).filter((name) => name !== "" && name !== "default");
        break;
      default:
        break;
    }
  }

  const vertexAttributes: Record<string, AttributeInput> = {};
  if (cornerUv.some((t) => t !== undefined)) vertexAttributes["uv"] = { type: "vector", values: cornerUv.map((t) => (t === undefined ? [0, 0, 0] : (texcoords[t] as number[]))) };
  if (cornerN.some((t) => t !== undefined)) vertexAttributes["N"] = { type: "vector", values: cornerN.map((t) => (t === undefined ? [0, 0, 0] : (normals[t] as number[]))) };
  const geometry = geometryFromArrays({
    points,
    polygons,
    open,
    vertexAttributes,
    ...(allColored && points.length > 0 ? { pointAttributes: { Cd: { type: "vector", values: colors } } } : {}),
    groups: { primitive: groups },
  });
  return { geometry, problems: [...problems].map(([kind, count]) => `skipped ${count === 1 ? kind : `${count} × ${kind}`}`) };
}

/** A 1-based or negative OBJ index as a 0-based one, or undefined when absent or out of range. */
function index(word: string | undefined, count: number): number | undefined {
  if (word === undefined || word === "") return undefined;
  const value = Number(word);
  if (!Number.isInteger(value) || value === 0) return undefined;
  const at = value > 0 ? value - 1 : count + value;
  return at >= 0 && at < count ? at : undefined;
}

/** A name usable as a group name: letters, digits and `_`, not starting with a digit. */
function groupName(word: string): string {
  const cleaned = word.replace(/[^A-Za-z0-9_]/g, "_");
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}
