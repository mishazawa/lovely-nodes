import { describe, expect, it } from "vitest";
import { formatCommand, shellQuote } from "./format-command.js";

describe("shellQuote", () => {
  it("leaves plain words alone", () => {
    expect(shellQuote("-filter_complex")).toBe("-filter_complex");
    expect(shellQuote("-")).toBe("-");
    expect(shellQuote("out.mp4")).toBe("out.mp4");
  });

  it("single-quotes words with shell metacharacters", () => {
    expect(shellQuote("[a];[a]hflip[b]")).toBe("'[a];[a]hflip[b]'");
    expect(shellQuote("two words")).toBe("'two words'");
    expect(shellQuote("")).toBe("''");
  });

  it("escapes single quotes inside a quoted word", () => {
    expect(shellQuote("it's")).toBe("'it'\\''s'");
  });
});

describe("formatCommand", () => {
  it("prefixes ffmpeg and joins the quoted args", () => {
    expect(formatCommand(["-map", "[x]", "-f", "null", "-"])).toBe("ffmpeg -map '[x]' -f null -");
  });
});
