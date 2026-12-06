import type { SourceMap } from "@lovely-nodes/adapter-ffmpeg";
import type { Path } from "@lovely-nodes/core";

/** A piece of the shown command; `origins` marks a filter a rewrite pass made, with the user nodes it replaces. */
export type CommandSegment = { readonly text: string; readonly origins?: readonly Path[] };

/** Characters that end a filter call (`name@instance=options`) in a formatted command. */
const CALL_END = /[[\];,' ]/;

/**
 * `command` cut into plain text and fused filter calls: every `filter@instance` the source
 * map gives origins for, with its options, is a segment of its own. An instance only
 * matches as a whole name (`hflip@a_fused` does not match inside `hflip@a_fused1`).
 */
export function commandSegments(command: string, sourceMap: SourceMap): CommandSegment[] {
  const marks: { start: number; end: number; origins: readonly Path[] }[] = [];
  for (const [instance, source] of Object.entries(sourceMap)) {
    if (source.origins === undefined) continue;
    let from = command.indexOf(instance);
    while (from !== -1) {
      const after = command.charAt(from + instance.length);
      if (after === "" || after === "=" || CALL_END.test(after)) {
        marks.push({ start: from, end: callEnd(command, from + instance.length), origins: source.origins });
      }
      from = command.indexOf(instance, from + instance.length);
    }
  }
  marks.sort((a, b) => a.start - b.start);

  const segments: CommandSegment[] = [];
  let at = 0;
  for (const mark of marks) {
    if (mark.start < at) continue;
    if (mark.start > at) segments.push({ text: command.slice(at, mark.start) });
    segments.push({ text: command.slice(mark.start, mark.end), origins: mark.origins });
    at = mark.end;
  }
  if (at < command.length) segments.push({ text: command.slice(at) });
  return segments;
}

/** The index just past the filter call's options that start at `from`. */
function callEnd(command: string, from: number): number {
  let end = from;
  while (end < command.length && !CALL_END.test(command.charAt(end))) end++;
  return end;
}
