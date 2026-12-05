// The slice of Node's child_process that the integration tests use.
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
