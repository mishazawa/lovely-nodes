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
    expect(describeProblem({ type: "bypass-type-mismatch", path: "/a", inputType: "audio", outputType: "video" })).toBe(
      "bypassed, but audio in and video out",
    );
    expect(describeProblem({ type: "too-few-inputs", path: "/a", min: 2, count: 1 })).toBe("needs at least 2 inputs, has 1");
    expect(describeProblem({ type: "parent-not-subnet", path: "/a/b", parent: "/a" })).toBe("inside /a, which is not a subnet");
    expect(describeProblem({ type: "outside-subnet", path: "/a" })).toBe("works only inside a subnet");
    expect(describeProblem({ type: "subnet-port-out-of-range", path: "/s/in", parm: "input", value: 7, count: 4 })).toBe(
      "input 7 is not in 1..4",
    );
    expect(describeProblem({ type: "missing-subnet-output", path: "/s", output: 1 })).toBe("output 2 has no subnet output inside");
  });
});
