/** The part of `navigator.clipboard` the editor uses. */
export type SystemClipboard = {
  readonly writeText: (text: string) => Promise<void>;
  readonly readText: () => Promise<string>;
};

/** Text clipboard of the network view. */
export type ClipboardIO = {
  readonly write: (text: string) => void;
  /** Resolves to the clipboard text; never rejects. */
  readonly read: () => Promise<string>;
};

/**
 * The clipboard at the edge: the system clipboard when there is one, so a copy
 * pastes in another tab and a fragment written elsewhere pastes here; an
 * in-memory buffer holding the last text written, used when there is no system
 * clipboard or it refuses (no permission, insecure context).
 */
export function createClipboardIO(system: SystemClipboard | undefined): ClipboardIO {
  let buffer = "";
  return {
    write(text) {
      buffer = text;
      if (system === undefined) return;
      system.writeText(text).catch(() => {
        // The buffer still holds it.
      });
    },
    async read() {
      if (system === undefined) return buffer;
      try {
        return await system.readText();
      } catch {
        return buffer;
      }
    },
  };
}
