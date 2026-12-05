/** Turns a document of version N into one of version N + 1. Pure; input is unchecked. */
export type Migration = (document: unknown) => unknown;

/**
 * The format migrations in order: `MIGRATIONS[0]` takes v1 to v2, and so on.
 * Format v1 is the latest, so the chain is empty. Adding v2 means appending a
 * migration here, bumping `FORMAT_VERSION` and keeping a v1 fixture that still loads.
 */
export const MIGRATIONS: readonly Migration[] = [];

/** Runs every migration from `version` up to the latest one the chain knows. */
export function migrateToLatest(
  document: unknown,
  version: number,
  migrations: readonly Migration[] = MIGRATIONS,
): unknown {
  let current = document;
  for (let index = version - 1; index < migrations.length; index++) {
    const migrate = migrations[index];
    if (migrate !== undefined) current = migrate(current);
  }
  return current;
}
