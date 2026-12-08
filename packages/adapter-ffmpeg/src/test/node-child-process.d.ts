// The slices of Node that the integration tests use.
// Declared by hand so the repo needs no @types/node (no new dev dependency).
declare module "node:child_process" {
  export type SpawnSyncResult = {
    readonly status: number | null;
    readonly stdout: string;
    readonly stderr: string;
    readonly error?: Error;
  };

  export function spawnSync(
    command: string,
    args: readonly string[],
    options: { readonly encoding: "utf8" },
  ): SpawnSyncResult;
}

// The slices of node:fs and node:os the drawtext integration test uses to write a text file.
// `existsSync` is for `vitest.config.ts`, which looks for Playwright's Chromium.
declare module "node:fs" {
  export function existsSync(path: string): boolean;
  export function mkdtempSync(prefix: string): string;
  export function writeFileSync(path: string, data: string): void;
  export function rmSync(path: string, options: { readonly recursive: boolean; readonly force: boolean }): void;
}

declare module "node:os" {
  export function tmpdir(): string;
}
