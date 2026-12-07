import { describe, expect, it } from "vitest";
import type { Path } from "./path.js";
import { rewriteReferences } from "./rewrite-references.js";

function moves(...pairs: [Path, Path][]): ReadonlyMap<Path, Path> {
  return new Map(pairs);
}

/** The text rewritten for a holder that stays where it is. */
function rewriteInPlace(text: string, holder: Path, moved: ReadonlyMap<Path, Path>): string {
  return rewriteReferences(text, { holderFrom: holder, holderTo: holder, moved });
}

describe("rewriteReferences", () => {
  describe("when the target moves", () => {
    it("follows a renamed target, relative and absolute", () => {
      const moved = moves(["/box1", "/box2"]);
      expect(rewriteInPlace("(* 2 (ch ../box1/sizey))", "/n1", moved)).toBe("(* 2 (ch ../box2/sizey))");
      expect(rewriteInPlace("(ch /box1/sizey)", "/n1", moved)).toBe("(ch /box2/sizey)");
    });

    it("follows a renamed ancestor of the target", () => {
      const moved = moves(["/net", "/grade"]);
      expect(rewriteInPlace("(ch ../net/inner/a)", "/n1", moved)).toBe("(ch ../grade/inner/a)");
      expect(rewriteInPlace("(ch /net/inner/a)", "/n1", moved)).toBe("(ch /grade/inner/a)");
    });

    it("follows a target reparented into a subnet and out", () => {
      expect(rewriteInPlace("(ch ../b/x)", "/n1", moves(["/b", "/net/b"]))).toBe("(ch ../net/b/x)");
      expect(rewriteInPlace("(ch ../../b/x)", "/net/n1", moves(["/b", "/net/b"]))).toBe("(ch ../b/x)");
      expect(rewriteInPlace("(ch ../b/x)", "/net/n1", moves(["/net/b", "/b"]))).toBe("(ch ../../b/x)");
    });

    it("leaves a reference to a node that did not move as written", () => {
      expect(rewriteInPlace("(ch ../box1/sizey)", "/n1", moves(["/box10", "/box2"]))).toBe("(ch ../box1/sizey)");
    });
  });

  describe("when the holder moves", () => {
    it("keeps relative paths that do not climb through the holder", () => {
      const rename = { holderFrom: "/net/n1", holderTo: "/net/n2", moved: moves(["/net/n1", "/net/n2"]) };
      expect(rewriteReferences("(ch ../b/x)", rename)).toBe("(ch ../b/x)");
      expect(rewriteReferences("(ch tz)", rename)).toBe("(ch tz)");
      expect(rewriteReferences("(ch inner/a)", rename)).toBe("(ch inner/a)");
      expect(rewriteReferences("(ch /b/x)", rename)).toBe("(ch /b/x)");
    });

    it("recomputes a relative path that climbs through the holder", () => {
      const rename = { holderFrom: "/net/n1", holderTo: "/net/n2", moved: moves(["/net/n1", "/net/n2"]) };
      expect(rewriteReferences("(ch ../n1/inner/a)", rename)).toBe("(ch inner/a)");
      expect(rewriteReferences("(ch ../n1/tz)", rename)).toBe("(ch tz)");
      expect(rewriteReferences("(ch /net/n1/tz)", rename)).toBe("(ch /net/n2/tz)");
    });

    it("recomputes relative paths when the holder is reparented into a subnet", () => {
      const reparent = { holderFrom: "/n1", holderTo: "/net/n1", moved: moves(["/n1", "/net/n1"]) };
      expect(rewriteReferences("(ch ../b/x)", reparent)).toBe("(ch ../../b/x)");
      expect(rewriteReferences("(ch ../net/amount)", reparent)).toBe("(ch ../amount)");
      expect(rewriteReferences("(ch /b/x)", reparent)).toBe("(ch /b/x)");
      expect(rewriteReferences("(ch tz)", reparent)).toBe("(ch tz)");
    });

    it("recomputes relative paths when the holder is reparented out of a subnet", () => {
      const reparent = { holderFrom: "/net/n1", holderTo: "/n1", moved: moves(["/net/n1", "/n1"]) };
      expect(rewriteReferences("(ch ../b/x)", reparent)).toBe("(ch ../net/b/x)");
      expect(rewriteReferences("(ch ../amount)", reparent)).toBe("(ch ../net/amount)");
      expect(rewriteReferences("(ch ../../top/x)", reparent)).toBe("(ch ../top/x)");
      expect(rewriteReferences("(ch /net/b/x)", reparent)).toBe("(ch /net/b/x)");
    });

    it("points at the original from a copy whose target was not copied along", () => {
      const paste = { holderFrom: "/net/n1", holderTo: "/n1_copy", moved: moves(["/net/n1", "/n1_copy"]) };
      expect(rewriteReferences("(ch ../b/x)", paste)).toBe("(ch ../net/b/x)");
      expect(rewriteReferences("(ch /net/b/x)", paste)).toBe("(ch /net/b/x)");
      expect(rewriteReferences("(ch tz)", paste)).toBe("(ch tz)");
    });

    it("points at the copy of a target copied along", () => {
      const moved = moves(["/net/n1", "/n3"], ["/net/b", "/b2"]);
      const paste = { holderFrom: "/net/n1", holderTo: "/n3", moved };
      expect(rewriteReferences("(ch ../b/x)", paste)).toBe("(ch ../b2/x)");
      expect(rewriteReferences("(ch /net/b/x)", paste)).toBe("(ch /b2/x)");
    });
  });

  describe("when holder and target move together", () => {
    it("keeps relative paths and moves absolute ones", () => {
      const moved = moves(["/net", "/grade"]);
      const rename = { holderFrom: "/net/n1", holderTo: "/grade/n1", moved };
      expect(rewriteReferences("(ch ../b/x)", rename)).toBe("(ch ../b/x)");
      expect(rewriteReferences("(ch ../../net/b/x)", rename)).toBe("(ch ../b/x)");
      expect(rewriteReferences("(ch /net/b/x)", rename)).toBe("(ch /grade/b/x)");
    });

    it("keeps relative paths when their common subnet is reparented", () => {
      const moved = moves(["/net", "/outer/net"]);
      const reparent = { holderFrom: "/net/n1", holderTo: "/outer/net/n1", moved };
      expect(rewriteReferences("(ch ../b/x)", reparent)).toBe("(ch ../b/x)");
      expect(rewriteReferences("(ch ../amount)", reparent)).toBe("(ch ../amount)");
      expect(rewriteReferences("(ch ../../top/x)", reparent)).toBe("(ch ../../../top/x)");
    });
  });

  describe("text it does not touch", () => {
    it("keeps a non-normalised path when nothing it points at moved", () => {
      const moved = moves(["/a", "/c"]);
      expect(rewriteInPlace("(ch ../a/../b/x)", "/n1", moved)).toBe("(ch ../a/../b/x)");
      expect(rewriteInPlace("(ch /a/./../b//x)", "/n1", moved)).toBe("(ch /a/./../b//x)");
      expect(rewriteInPlace("(ch ./tz)", "/n1", moved)).toBe("(ch ./tz)");
    });

    it("writes a non-normalised path afresh when its target moved", () => {
      expect(rewriteInPlace("(ch ../a/../b/x)", "/n1", moves(["/b", "/c"]))).toBe("(ch ../c/x)");
      expect(rewriteInPlace("(ch /a/../b/x)", "/n1", moves(["/b", "/c"]))).toBe("(ch /c/x)");
    });

    it("keeps the whitespace inside a rewritten form", () => {
      expect(rewriteInPlace("(ch\t ../b/x  )", "/n1", moves(["/b", "/c"]))).toBe("(ch\t ../c/x  )");
    });

    it("keeps the text around references and rewrites every reference in it", () => {
      const text = 'if (ch ../b/x) > 0 then "(ch /b/y)" else max(ch ../b, 2) + (chair)';
      expect(rewriteInPlace(text, "/n1", moves(["/b", "/c"]))).toBe(
        'if (ch ../c/x) > 0 then "(ch /c/y)" else max(ch ../b, 2) + (chair)',
      );
    });

    it("leaves an escaped form as written", () => {
      expect(rewriteInPlace("\\(ch ../b/x) (ch ../b/x)", "/n1", moves(["/b", "/c"]))).toBe(
        "\\(ch ../b/x) (ch ../c/x)",
      );
    });

    it("leaves a reference that climbs above the root as written", () => {
      const reparent = { holderFrom: "/n1", holderTo: "/net/n1", moved: moves(["/n1", "/net/n1"]) };
      expect(rewriteReferences("(ch ../../x)", reparent)).toBe("(ch ../../x)");
      expect(rewriteReferences("(ch /../b/x)", reparent)).toBe("(ch /../b/x)");
    });

    it("returns text with no references unchanged", () => {
      expect(rewriteInPlace("", "/n1", moves(["/b", "/c"]))).toBe("");
      expect(rewriteInPlace("iw/2", "/n1", moves(["/b", "/c"]))).toBe("iw/2");
    });
  });

  describe("the moves", () => {
    it("move a mapped node's descendants with it", () => {
      expect(rewriteInPlace("(ch ../net/inner/deep/a)", "/n1", moves(["/net", "/grade"]))).toBe(
        "(ch ../grade/inner/deep/a)",
      );
    });

    it("may list descendants as well, the deepest entry winning", () => {
      const roots = moves(["/net", "/grade"]);
      const every = moves(["/net", "/grade"], ["/net/inner", "/grade/inner"], ["/net/inner/a", "/grade/inner/a"]);
      for (const moved of [roots, every]) {
        expect(rewriteInPlace("(ch ../net/inner/a/x)", "/n1", moved)).toBe("(ch ../grade/inner/a/x)");
      }
      const renamedInside = moves(["/net", "/grade"], ["/net/inner", "/grade/inner2"]);
      expect(rewriteInPlace("(ch ../net/inner/a/x)", "/n1", renamedInside)).toBe("(ch ../grade/inner2/a/x)");
    });

    it("reach a target at the root network", () => {
      const reparent = { holderFrom: "/net/n1", holderTo: "/n1", moved: moves(["/net/n1", "/n1"]) };
      expect(rewriteReferences("(ch ../../x)", reparent)).toBe("(ch ../x)");
      expect(rewriteReferences("(ch /x)", reparent)).toBe("(ch /x)");
    });
  });
});
