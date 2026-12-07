import { describe, expect, it } from "vitest";
import { linePointsFixture, readAttributeRow } from "../geometry/index.js";
import { runSnippet, type RunResult } from "./run.js";
import { compileOk, errorsOf } from "./snippet.test-helpers.js";

const PARMS = { scale: 2, count: 3.7, flag: true, label: "hi", t: [1, 2, 3], uv: [4, 5, 6] };

function runParms(source: string): RunResult {
  return runSnippet(compileOk(source), { inputs: [linePointsFixture(1)], runOver: "point", parms: PARMS });
}

function value(result: RunResult, name: string): unknown {
  const attribute = result.geometry.points.attributes.get(name);
  return attribute === undefined ? undefined : readAttributeRow(attribute, 0);
}

describe("ch() and its family read the node's parms", () => {
  it("each function gives its type", () => {
    const result = runParms(
      'f@a = ch("scale") * 2; i@b = chi("count"); f@c = chf("flag"); v@d = chv("t"); s@e = chs("label"); u@f = chu("uv"); p@g = chp("t"); v@h = chv("scale");',
    );
    expect(result.problems).toEqual([]);
    expect(value(result, "a")).toEqual([4]);
    expect(value(result, "b")).toBe(3);
    expect(value(result, "c")).toEqual([1]);
    expect(value(result, "d")).toEqual([1, 2, 3]);
    expect(value(result, "e")).toBe("hi");
    expect(value(result, "f")).toEqual([4, 5]);
    expect(value(result, "g")).toEqual([1, 2, 3, 1]);
    expect(value(result, "h")).toEqual([2, 2, 2]);
  });

  it("chs of a number prints it; ch of a string reads its number", () => {
    const result = runSnippet(compileOk('s@a = chs("n"); f@b = ch("s");'), {
      inputs: [linePointsFixture(1)],
      runOver: "point",
      parms: { n: 1.5, s: "2.5x" },
    });
    expect([value(result, "a"), value(result, "b")]).toEqual(["1.5", [2.5]]);
  });

  it("a missing parm reads zero, with one warning", () => {
    const result = runParms('f@a = ch("nope") + ch("nope") + 1;');
    expect(value(result, "a")).toEqual([1]);
    expect(result.problems.map((p) => [p.severity, p.message])).toEqual([["warning", "there is no parm 'nope'; it reads as zero"]]);
  });

  it("the name must be a constant string", () => {
    expect(errorsOf('string n = "scale"; float f = ch(n);')).toEqual([
      'ch() takes one parm name as a constant string, e.g. ch("scale")',
    ]);
    expect(errorsOf("float f = chf();")).toEqual(['chf() takes one parm name as a constant string, e.g. chf("scale")']);
  });
});
