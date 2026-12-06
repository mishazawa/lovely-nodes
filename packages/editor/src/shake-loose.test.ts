import { type Command } from "@lovely-nodes/core";
import { describe, expect, it } from "vitest";
import { shakeLoose, shakeLooseCommands } from "./shake-loose.js";
import { graphOf, node, types, wire } from "./test/fixtures.js";

/*
 *   /a → /b → /c → /d
 */
const chain = graphOf(
  { "/a": node("source"), "/b": node("filter"), "/c": node("filter"), "/d": node("filter", { display: true }), "/n": node("filter") },
  [wire("/a", "/b"), wire("/b", "/c"), wire("/c", "/d")],
);

function connect(from: string, to: string, input = 0): Command {
  return { type: "wire/connect", from: { node: from, output: 0 }, to: { node: to, input } };
}

function disconnect(to: string, input = 0): Command {
  return { type: "wire/disconnect", to: { node: to, input } };
}

describe("shakeLooseCommands", () => {
  it("heals around a single node in the middle of a chain", () => {
    expect(shakeLooseCommands(chain, ["/c"])).toEqual([connect("/b", "/d"), disconnect("/c")]);
    expect(shakeLoose(chain, types, ["/c"])?.graph.wires).toEqual([wire("/a", "/b"), wire("/b", "/d")]);
  });

  it("heals around a set that is one chain, keeping the wire inside it", () => {
    expect(shakeLooseCommands(chain, ["/c", "/b"])).toEqual([connect("/a", "/d"), disconnect("/b")]);
    expect(shakeLoose(chain, types, ["/b", "/c"])?.graph.wires).toEqual([wire("/b", "/c"), wire("/a", "/d")]);
  });

  it("does not heal a branch: every outside wire is just disconnected", () => {
    const branched = graphOf({ ...chain.nodes, "/x": node("filter") }, [...chain.wires, wire("/b", "/x")]);
    expect(shakeLooseCommands(branched, ["/b"])).toEqual([disconnect("/b"), disconnect("/c"), disconnect("/x")]);
    expect(shakeLoose(branched, types, ["/b"])?.graph.wires).toEqual([wire("/c", "/d")]);
  });

  it("does not heal an end of the chain", () => {
    expect(shakeLooseCommands(chain, ["/d"])).toEqual([disconnect("/d")]);
    expect(shakeLooseCommands(chain, ["/a", "/b"])).toEqual([disconnect("/c")]);
  });

  it("keeps wires inside a set that is not a chain", () => {
    // /s and /t both feed /o; the set {/s, /t, /o} has only /o → /f going out.
    const overlay = graphOf({ "/s": node("source"), "/t": node("source"), "/o": node("overlay"), "/f": node("filter") }, [
      wire("/s", "/o", 0),
      wire("/t", "/o", 1),
      wire("/o", "/f"),
    ]);
    expect(shakeLoose(overlay, types, ["/s", "/t", "/o"])?.graph.wires).toEqual([wire("/s", "/o", 0), wire("/t", "/o", 1)]);
  });

  it("disconnects a multi-input's wires highest first, so the indices stay valid", () => {
    const merged = graphOf({ "/s": node("source"), "/t": node("source"), "/u": node("source"), "/m": node("merge") }, [
      wire("/s", "/m", 0),
      wire("/t", "/m", 1),
      wire("/u", "/m", 2),
    ]);
    expect(shakeLooseCommands(merged, ["/m"])).toEqual([disconnect("/m", 2), disconnect("/m", 1), disconnect("/m", 0)]);
    expect(shakeLoose(merged, types, ["/m"])?.graph.wires).toEqual([]);
  });

  it("ignores a node, or a set, with no wires to the outside", () => {
    expect(shakeLooseCommands(chain, ["/n"])).toBeNull();
    expect(shakeLooseCommands(chain, ["/a", "/b", "/c", "/d"])).toBeNull();
    expect(shakeLoose(chain, types, ["/n"])).toBeNull();
  });
});
