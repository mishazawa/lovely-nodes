// Sets one version on every published package and on every workspace dependency on them,
// since `npm version --workspaces` leaves the dependency ranges behind. Run `npm install` after it.
import { readFileSync, writeFileSync } from "node:fs";

const PACKAGES = ["packages/core", "packages/editor", "packages/adapter-ffmpeg", "playground"];
const version = process.argv[2];
if (version === undefined || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error("usage: node scripts/set-version.mjs <major.minor.patch>");
  process.exit(2);
}

for (const dir of PACKAGES) {
  const file = `${dir}/package.json`;
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  if (pkg.private !== true) pkg.version = version;
  for (const name of Object.keys(pkg.dependencies ?? {})) {
    if (name.startsWith("@lovely-nodes/")) pkg.dependencies[name] = version;
  }
  writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
}
console.log(`Set ${version}. Now run: npm install`);
