import { describe, expect, it } from "vitest";
import { iconReady, readyIcon } from "./node-icon.js";

/** A stand-in for an `<img>`: only the fields `iconReady` reads. */
function image(complete: boolean, naturalWidth: number): HTMLImageElement {
  return { complete, naturalWidth } as unknown as HTMLImageElement;
}

describe("node icons (ADR 0032)", () => {
  it("an image is ready once it has loaded with a size; a broken one never", () => {
    expect(iconReady(image(true, 16))).toBe(true);
    expect(iconReady(image(false, 0))).toBe(false);
    expect(iconReady(image(true, 0))).toBe(false);
  });

  it("other sources (a canvas, a bitmap) are always ready", () => {
    expect(iconReady({ width: 16, height: 16 } as unknown as ImageBitmap)).toBe(true);
  });

  it("readyIcon asks the host for the id and hands a loading image to onLoad", () => {
    const loaded = image(true, 16);
    const loading = image(false, 0);
    const waiting: HTMLImageElement[] = [];
    const host = (id: string) => (id === "flip" ? loaded : id === "slow" ? loading : null);
    expect(readyIcon(host, "flip", (img) => waiting.push(img))).toBe(loaded);
    expect(readyIcon(host, "slow", (img) => waiting.push(img))).toBeNull();
    expect(readyIcon(host, "none", (img) => waiting.push(img))).toBeNull();
    expect(waiting).toEqual([loading]);
    // An image with no `src` yet counts as complete but is not drawable: it is waited for too.
    const empty = image(true, 0);
    expect(readyIcon(() => empty, "empty", (img) => waiting.push(img))).toBeNull();
    expect(waiting).toEqual([loading, empty]);
  });

  it("no host, or a type without an icon, draws nothing and asks nothing", () => {
    let asked = 0;
    const host = () => {
      asked++;
      return null;
    };
    expect(readyIcon(undefined, "flip", () => {})).toBeNull();
    expect(readyIcon(host, null, () => {})).toBeNull();
    expect(asked).toBe(0);
  });
});
