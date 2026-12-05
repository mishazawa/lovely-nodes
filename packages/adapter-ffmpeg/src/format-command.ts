/** Quotes one argument for a POSIX shell, leaving plain words as they are. */
export function shellQuote(arg: string): string {
  if (/^[A-Za-z0-9_\-+=.,/:@%]+$/.test(arg)) return arg;
  return `'${arg.replaceAll("'", "'\\''")}'`;
}

/** A copy-pasteable `ffmpeg ...` command line for compiled args. */
export function formatCommand(args: readonly string[]): string {
  const words = ["ffmpeg"];
  for (const arg of args) words.push(shellQuote(arg));
  return words.join(" ");
}
