import { describe, expect, it } from "vitest";
import { emitFilter, optionsFilter } from "./emit.js";

describe("optionsFilter", () => {
  it("writes name=k=v:k=v in the given parm order", () => {
    expect(optionsFilter("scale", ["w", "h"])({ h: 240, w: 320 })).toBe("scale=w=320:h=240");
  });

  it("writes the bare name when there are no options", () => {
    expect(optionsFilter("hflip", [])({})).toBe("hflip");
  });
});

describe("emitFilter", () => {
  it("emits testsrc as a testsrc2 source", () => {
    expect(emitFilter("ffmpeg::testsrc::v1", { size: "320x240", rate: 25, duration: 1 })).toBe(
      "testsrc2=size=320x240:rate=25:duration=1",
    );
  });

  it("emits hflip", () => {
    expect(emitFilter("ffmpeg::hflip::v1", {})).toBe("hflip");
  });

  it("returns undefined for a type without an emitter", () => {
    expect(emitFilter("ffmpeg::nope::v1", {})).toBeUndefined();
  });
});
