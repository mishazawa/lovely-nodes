# 0012. Scene files, autosave, and the stash in IndexedDB

Status: accepted, 2026-12-08. Issue #24.

## Context

The graph lived only in memory, and so did the stash (ADR 0008): a reload lost everything. lovely-nodes 0.2.0 already writes and reads scene files (`saveSceneFile`, `loadSceneFile`: the graph in core's format plus the editor's section with layout, boxes and the current network) and swaps a whole scene into the editor (`editorStore.replace`). What was open was where the stash's geometry lives, and in what form. The options were: IndexedDB holding geometry as it is, a binary geometry format of our own stored in IndexedDB or OPFS, or that format carried inside the scene file.

## Decision

- **Scene files are lovely-nodes'.** Save writes `saveSceneFile(graph, editorStore.getData())` as JSON (`sceneText`, `src/app/sceneFile.ts`) and downloads it, named after the file it was opened or saved as (`untitled.123dini.json` otherwise). Open reads a scene file, or a bare graph in core's format, with `loadSceneFile` (`openScene`) and swaps it in with `editorStore.replace`, which clears the selection and undo history. A graph core refuses opens nothing and says why; an editor section it cannot read (a newer version) opens the graph laid out anew, with a warning. New swaps in an empty graph. New and Open ask before discarding changes not saved to a file. Ctrl/Cmd+S saves, Ctrl/Cmd+O opens.
- **Autosave to localStorage.** The scene text is written 400 ms after the last store notification, and at once on `pagehide`/`beforeunload`, under `123dini.scene`, with the file name and whether it has changes not saved to a file. On load the page starts from the autosaved scene; when there is none it starts the starter graph, and when it cannot be read it starts the starter graph with a warning (`startingScene`). Storage that is full or blocked is a warning; the app keeps working.
- **The stash lives in IndexedDB, with no format of our own.** The developer chose this. IndexedDB's structured clone stores a `Geometry` as it is: its Maps and typed arrays survive, so there is nothing to encode. One object store, `stash`, in the database `123dini`, keyed by Cache Name. The app loads it before the first cook (a top-level `await` in `main.ts`), so a File Cache that loads finds its geometry. After every stash change the app writes only what changed (`stashChanges`: an unchanged entry keeps its geometry object) in one transaction (`openStashStorage`, `src/app/stashStorage.ts`). The cook still only reads an in-memory stash; nothing in the cook layer changes.
- **The scene file does not carry the stash**, as a Houdini `.hip` does not carry its caches. The stash is shared by every scene in the browser, keyed by name, like files on a disk.

## Consequences

- A reload loses nothing: the graph, the layout, the current network, and File Cache contents come back.
- A scene file opened in another browser shows File Cache's missing-name error until Save to Cache is pressed there.
- A binary geometry format is not needed yet. It comes when geometry leaves the browser (exporting the stash, OBJ/glTF in stage 7, or a worker if transfer costs show up in stage 6).
- The stash in IndexedDB is never cleaned up: entries no File Cache names stay until overwritten. A way to list and clear it can come later.
- Where IndexedDB is unavailable (some private modes), the stash stays in memory with a warning.
- Amended (#108): a structured clone has the shape `Geometry` had when it was written, so each entry carries a format number beside the geometry (`{ format, geometry }`, `STASH_FORMAT` in `src/app/storedStash.ts`). On load an entry of another number, or of none (written before the number), is dropped and deleted, with a scene notice naming it, instead of being handed to the cook. The number goes up with any change to `Geometry` that a stored one would break.
