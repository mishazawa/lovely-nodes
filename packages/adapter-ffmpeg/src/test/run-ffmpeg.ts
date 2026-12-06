// Test-only: runs the real ffmpeg through Node. Never imported by library code.
import { spawnSync } from "node:child_process";

/** True when an `ffmpeg` binary is on PATH; integration tests skip otherwise. */
export function hasFfmpeg(): boolean {
  const result = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  return result.error === undefined && result.status === 0;
}

/** Runs ffmpeg with `args` ending in `-f md5 -` and returns the md5 of all frames. */
export function md5Of(args: readonly string[]): string {
  const result = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-v", "error", ...args], { encoding: "utf8" });
  if (result.error !== undefined) throw result.error;
  if (result.status !== 0) throw new Error(`ffmpeg exited with ${String(result.status)}: ${result.stderr}`);
  const match = /^MD5=([0-9a-f]{32})$/m.exec(result.stdout);
  if (match?.[1] === undefined) throw new Error(`no MD5 in ffmpeg output: ${result.stdout}`);
  return match[1];
}

/** True when ffmpeg has drawtext and can find a default font (fontconfig) to draw with. */
export function canDrawText(): boolean {
  if (!hasFfmpeg()) return false;
  const probe = ["-f", "lavfi", "-i", "color=size=64x64:duration=0.1", "-vf", "drawtext=text=a", "-frames:v", "1", "-f", "null", "-"];
  const result = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-v", "error", ...probe], { encoding: "utf8" });
  return result.error === undefined && result.status === 0;
}

/** Runs ffmpeg with `args` and returns its exit status and error log, for tests that expect a failure. */
export function runFfmpeg(args: readonly string[]): { status: number | null; stderr: string } {
  const result = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-v", "error", ...args], { encoding: "utf8" });
  if (result.error !== undefined) throw result.error;
  return { status: result.status, stderr: result.stderr };
}
