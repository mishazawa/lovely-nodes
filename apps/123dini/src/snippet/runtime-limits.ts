// What one run may build: loop iterations (a budget the run sets), array
// lengths, string lengths and printf calls. Past a limit the run stops with a
// problem and gives its input back, instead of exhausting memory or hanging.
// Generated code reaches the throwing helpers through `h` (runtime-helpers.ts);
// the runtime recognizes what they throw with `limitMessage`.

/** Elements an array may grow to by a write (and entries a dict may hold). */
export const MAX_ARRAY_LENGTH = 10_000_000;

/** Characters (UTF-16 units) a string built by `+` may have. */
export const MAX_STRING_LENGTH = 64 * 1024 * 1024;

/** printf calls kept in a run's log; the rest are dropped after LOG_TRUNCATED. */
export const MAX_LOG_LINES = 10_000;

/** The last entry of a log that reached MAX_LOG_LINES (the runtime replaces it with a note line). */
export const LOG_TRUNCATED = "\u0000log truncated\u0000";

/** What `loopLimit` throws; the runtime recognizes it by identity. */
export const LOOP_LIMIT_REACHED: Error = new Error("loop limit reached");

/** Called by generated loops when the run's loop budget is spent. */
export function loopLimit(): never {
  throw LOOP_LIMIT_REACHED;
}

const LIMIT = "SnippetLimit";

/** Stops the run: a value would grow past its limit. */
export function runLimit(message: string): never {
  const error = new Error(message);
  error.name = LIMIT;
  throw error;
}

/** The message of an error `runLimit` threw, else undefined. */
export function limitMessage(error: unknown): string | undefined {
  return error instanceof Error && error.name === LIMIT ? error.message : undefined;
}
