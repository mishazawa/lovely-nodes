// The cook worker's message edge (ADR 0020): opens the stored stash, then answers each
// request with the cook session, in order, transferring the draw buffers. Its decisions
// are in cookSession.ts. Started by cookClient.ts as a module worker.
import { EMPTY_STASH, type GeometryStash } from "../cook/index.js";
import type { CookRequest, WorkerMessage } from "./cookProtocol.js";
import { createCookSession, type CookSession } from "./cookSession.js";
import { hasChanges, stashChanges } from "./stashChanges.js";
import { openStashStorage, type StashStorage } from "./stashStorage.js";
import { droppedNotice } from "./storedStash.js";

/** What this file uses of the worker's global scope (the app is type-checked with DOM types, not WebWorker's). */
type WorkerScope = {
  onmessage: ((event: MessageEvent<CookRequest>) => void) | null;
  postMessage(message: WorkerMessage, transfer: Transferable[]): void;
};

const scope = self as unknown as WorkerScope;

function notice(text: string): void {
  scope.postMessage({ type: "notice", notice: { severity: "warning", text } }, []);
}

/** The stash from IndexedDB (ADR 0012), loaded before the first cook so a loading File Cache finds its geometry. */
async function start(): Promise<CookSession> {
  const storage: StashStorage | undefined = await openStashStorage("123dini").catch(() => undefined);
  if (storage === undefined) notice("Browser storage is unavailable: File Cache contents will be lost on reload.");
  const read = await storage?.load().catch(() => undefined);
  const dropped = droppedNotice(read?.dropped ?? []);
  if (dropped !== undefined) notice(dropped);
  const stash: GeometryStash = read?.stash ?? EMPTY_STASH;
  return createCookSession(stash, (before, after) => {
    const changes = stashChanges(before, after);
    if (storage === undefined || !hasChanges(changes)) return;
    storage.apply(changes).catch(() => notice("The File Cache could not be stored in the browser: it will be lost on reload."));
  });
}

let session = start();

scope.onmessage = (event) => {
  const request = event.data;
  session = session.then((ready) => {
    try {
      const { reply, transfer } = ready.handle(request);
      scope.postMessage(reply, [...transfer]);
    } catch (error) {
      scope.postMessage({ type: "failed", id: request.id, message: error instanceof Error ? error.message : String(error) }, []);
    }
    return ready;
  });
};
