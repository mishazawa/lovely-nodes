import { describe, expect, it } from "vitest";
import { createClipboardIO, type SystemClipboard } from "./clipboard-io.js";

function fakeSystem(): SystemClipboard & { text: string } {
  const system = {
    text: "",
    writeText: async (text: string) => {
      system.text = text;
    },
    readText: async () => system.text,
  };
  return system;
}

describe("createClipboardIO", () => {
  it("writes to and reads from the system clipboard", async () => {
    const system = fakeSystem();
    const clipboard = createClipboardIO(system);
    clipboard.write("one");
    expect(await clipboard.read()).toBe("one");
    // Text copied elsewhere (another tab, an agent) is what a paste reads.
    system.text = "from elsewhere";
    expect(await clipboard.read()).toBe("from elsewhere");
  });

  it("falls back to an in-memory buffer without a system clipboard", async () => {
    const clipboard = createClipboardIO(undefined);
    expect(await clipboard.read()).toBe("");
    clipboard.write("kept");
    expect(await clipboard.read()).toBe("kept");
  });

  it("falls back to the buffer when the system clipboard refuses", async () => {
    const refusing: SystemClipboard = {
      writeText: () => Promise.reject(new Error("denied")),
      readText: () => Promise.reject(new Error("denied")),
    };
    const clipboard = createClipboardIO(refusing);
    clipboard.write("kept");
    expect(await clipboard.read()).toBe("kept");
  });
});
