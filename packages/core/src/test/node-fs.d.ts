// The slice of Node's fs that core tests use to read checked-in fixtures.
// Declared by hand so the repo needs no @types/node (no new dev dependency).
declare module "node:fs" {
  export function readFileSync(path: URL, encoding: "utf8"): string;
}
