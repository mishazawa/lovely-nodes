import { describe, expect, it } from "vitest";
import { describeProblem } from "./describe-problem.js";

describe("describeProblem", () => {
  it("describes each kind of problem in a short sentence", () => {
    expect(describeProblem({ type: "empty-input", path: "/a", input: 0 })).toBe("input 0 is empty");
    expect(
      describeProblem({
        type: "port-type-mismatch",
        path: "/a",
        input: 1,
        from: { node: "/b", output: 0 },
        portType: "audio",
        accepts: ["video"],
      }),
    ).toBe("input 1 gets audio, accepts video");
    expect(describeProblem({ type: "port-out-of-range", path: "/a", port: "output", index: 2 })).toBe("no output 2");
    expect(describeProblem({ type: "unknown-node-type", path: "/a", nodeType: "x::y::v1" })).toBe("unknown node type x::y::v1");
    expect(describeProblem({ type: "undeclared-parm", path: "/a", parm: "p" })).toBe("undeclared parm p");
    expect(
      describeProblem({ type: "invalid-menu-token", path: "/a", parm: "dir", value: "up", menuItems: ["clock"] }),
    ).toBe('dir: "up" is not a menu item');
    expect(describeProblem({ type: "too-few-inputs", path: "/a", min: 2, count: 1 })).toBe("needs at least 2 inputs, has 1");
    expect(describeProblem({ type: "parent-not-subnet", path: "/a/b", parent: "/a" })).toBe("inside /a, which is not a subnet");
    expect(describeProblem({ type: "outside-subnet", path: "/a" })).toBe("works only inside a subnet");
    expect(describeProblem({ type: "subnet-port-out-of-range", path: "/s/in", parm: "input", value: 7, count: 4 })).toBe(
      "input 7 is not in 1..4",
    );
    expect(describeProblem({ type: "missing-subnet-output", path: "/s", output: 1 })).toBe("output 2 has no subnet output inside");
    expect(describeProblem({ type: "expression-unsupported", path: "/a", parm: "w" })).toBe(
      "w holds an expression, which this adapter cannot evaluate",
    );
  });

  it("shows an adapter's problem as the message the adapter wrote", () => {
    expect(describeProblem({ type: "adapter", path: "/a", severity: "error", message: "snippet, line 3: unexpected '}'", parm: "snippet" })).toBe(
      "snippet, line 3: unexpected '}'",
    );
    expect(describeProblem({ type: "adapter", path: "/a", severity: "warning", message: "File not found: a.mp4" })).toBe("File not found: a.mp4");
  });

  it("describes each reason of a broken reference, with the resolved target when it differs", () => {
    const base = { type: "broken-reference", path: "/a", parm: "w" } as const;
    expect(describeProblem({ ...base, reference: "../gone/x", target: "/gone/x", reason: "no-node" })).toBe(
      "w: (ch ../gone/x) → /gone/x names no node",
    );
    expect(describeProblem({ ...base, reference: "/b/size", target: "/b/size", reason: "no-parm" })).toBe(
      "w: (ch /b/size) names no parm",
    );
    expect(describeProblem({ ...base, reference: "../../q", target: null, reason: "above-root" })).toBe(
      "w: (ch ../../q) climbs above the root",
    );
  });

  it("describes a reference cycle by the other parms in it", () => {
    expect(describeProblem({ type: "reference-cycle", path: "/a", parm: "x", cycle: [{ path: "/a", parm: "x" }] })).toBe(
      "x references itself",
    );
    expect(
      describeProblem({
        type: "reference-cycle",
        path: "/a",
        parm: "x",
        cycle: [
          { path: "/a", parm: "x" },
          { path: "/a", parm: "y" },
          { path: "/b", parm: "p" },
        ],
      }),
    ).toBe("x is in a reference cycle with y, /b/p");
    const long = ["a", "b", "c", "d", "e"].map((name) => ({ path: `/${name}`, parm: "p" }));
    expect(describeProblem({ type: "reference-cycle", path: "/a", parm: "p", cycle: long })).toBe(
      "p is in a reference cycle with /b/p, /c/p, /d/p and 1 more",
    );
  });
});
