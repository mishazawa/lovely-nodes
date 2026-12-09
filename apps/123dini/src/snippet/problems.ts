// Problems the snippet compiler reports: plain data with a source range, never thrown
// to callers. Lines and columns are 1-based; offsets are 0-based UTF-16 indices.

export type SourcePosition = { line: number; column: number; offset: number };

export type SourceRange = { start: SourcePosition; end: SourcePosition };

export type SnippetProblem = {
  severity: "error" | "warning";
  message: string;
  range: SourceRange;
};

export function snippetError(message: string, range: SourceRange): SnippetProblem {
  return { severity: "error", message, range };
}

export function snippetWarning(message: string, range: SourceRange): SnippetProblem {
  return { severity: "warning", message, range };
}

/** The range from the start of `first` to the end of `last`. */
export function spanRanges(first: SourceRange, last: SourceRange): SourceRange {
  return { start: first.start, end: last.end };
}
