import { describe, expect, it } from "vitest";
import { charAtByte, decodeUtf8, isAscii, sindex, sslice, utf8 } from "./runtime-utf8.js";

describe("UTF-8 helpers", () => {
  it("encodes 1 to 4 byte characters", () => {
    expect(utf8("aé€😀")).toEqual([0x61, 0xc3, 0xa9, 0xe2, 0x82, 0xac, 0xf0, 0x9f, 0x98, 0x80]);
    expect(utf8("\uD800")).toEqual([0xef, 0xbf, 0xbd]);
  });

  it("isAscii", () => {
    expect(isAscii("abc")).toBe(true);
    expect(isAscii("é")).toBe(false);
  });

  it("charAtByte: whole character at its start, '' inside or past the end", () => {
    const b = utf8("é€");
    expect([charAtByte(b, 0), charAtByte(b, 1), charAtByte(b, 2), charAtByte(b, 3), charAtByte(b, 5)]).toEqual(["é", "", "€", "", ""]);
  });

  it("decodeUtf8 turns stray bytes into U+FFFD, one each", () => {
    expect(decodeUtf8([0x61, 0xa9, 0xc3])).toBe("a��");
    expect(decodeUtf8([0xc0, 0x80])).toBe("��"); // overlong
    expect(decodeUtf8(utf8("héllo"))).toBe("héllo");
  });

  it("sindex and sslice on ASCII and non-ASCII strings", () => {
    expect([sindex("abc", -1), sindex("abc", 5), sindex("héllo", 1), sindex("héllo", 2)]).toEqual(["c", "", "é", ""]);
    expect(sslice("abcdef", 1, null, 2)).toBe("bdf");
    expect(sslice("héllo", null, null, -1)).toBe("oll��h");
  });
});
