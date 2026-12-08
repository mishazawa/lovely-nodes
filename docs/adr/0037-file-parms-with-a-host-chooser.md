# 0037: File parms with a chooser supplied by the host

Status: accepted 2026-12-08.

## Context

A file path was a plain `string` parm: the user typed it and could not browse ([issue #284](https://github.com/mishazawa/lovely-nodes/issues/284)). Houdini has a File parm type with a file chooser. In a browser the library cannot decide what a file is: a host may list files on its server, in a project bucket, in the origin-private file system, or open the browser's own `<input type="file">`.

## Decision

- **A hint on `string` parms, `file: true`,** as `multiline` and `menu` are ([ADR 0027](0027-string-parms-with-a-host-menu.md)), not a new kind (agreed with the developer): the value stays one plain string, so commands, `validate`, the JSON format and every switch over the kinds are unchanged, and an existing string parm becomes a file parm with one line in its node type. Other kinds ignore it.
- **The host chooses the file.** `chooseFile({ path, parm, current }) → Promise<string | null>` (types `ChooseFile`, `FileChoiceRequest`), an option of `mountParmPanel` and `mountEditor`, is asked each time the parm's browse button is pressed; `current` is the text the parm holds (empty for an expression). The library opens no dialog itself.
- **The Parameter panel** draws a browse button (`…`, `data-field="file-<name>"`) beside the field of such a parm, after the menu button when the parm has a host menu too. A path it resolves to is one `parm/edit` of that path as a literal (`parmFieldText`, so a backticked name is not read as an expression), so one undo entry; null (cancelled), a rejected promise, or the node gone by then changes nothing. The pick goes to the node through a rename made meanwhile. Without `chooseFile` the parm is a plain text field; a parm fixed at creation gets no button.

## Consequences

- Nothing changes in saved graphs or in core's behaviour; `ValueParmTemplate` gains `file?`, `PanelParm` gains `file`.
- The chooser is asynchronous, so the edit lands after the click, as a host's cook might: an edit made in between stays and the pick replaces it.
- Not done: a file filter (Houdini's file type pattern) passed to the host, a "file exists" check (the host's problem, through `setProblems`).
