# 0023. The File node reads OBJ into the stash

Status: accepted, 2026-12-08. Issue #30 (Import OBJ).

## Context

Houdini's File node reads geometry from a path on disk. A page cannot read a path: the user picks a file, and the page gets its contents once. Where the read geometry lives decides whether a scene still works after a reload and on another machine. Three ways were weighed with the developer: in the stash as File Cache keeps geometry (ADR 0008, 0012), as the OBJ text in a hidden parm (scene files carry it, but autosave to localStorage fails on big files), or in the stash and also written into scene files (portable, but a format of our own over lovely-nodes' file). The developer chose the stash.

## Decision

- **File** (`file`, `src/operations/file.ts`): no inputs, one parm, Geometry File (the name of the file read), and the button Open File…. Its `StashUse` loads `file:<name>` whenever the name is set; with no name it outputs nothing and a warning.
- **Open File…** is handled on the main thread (`opensFile`, `src/app/pressButton.ts`): it opens the browser's file picker; the text goes to the cook worker as an `import` request, which reads it (`readObj`, `src/geometry/objRead.ts`) and puts the geometry in the stash under `file:<name>`, stored in IndexedDB with the rest. The app then sets Geometry File to the name and cooks again. Opening a file of the same name replaces what was read; what the reader skipped shows on the node.
- `StashUse.saveButton` is optional (File saves nothing from an input), and `StashUse.missing` words the problem when nothing is stored under the name.
- `readObj` reads `v` (with point `Cd` when every point carries a colour), `vt` and `vn` as vertex `uv` and `N`, `f` and `l`, negative indices, and `g`/`o` names as primitive groups; materials and smoothing groups are skipped.

## Consequences

- Scene files do not carry the read geometry: on another machine, or after the browser's storage is cleared, the node says the file is not read here and asks for it again.
- Only OBJ for now; other formats are further readers behind the same button.
- The whole file is read in the worker in one go; a file of millions of faces takes seconds and the memory of its text.
