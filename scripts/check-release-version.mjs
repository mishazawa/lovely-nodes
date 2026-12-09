// Fails unless every published package, and every workspace dependency on one,
// is at the given version and CHANGELOG.md has a section for it. Used by the release workflow and `npm run release:check`.
import { readFileSync } from "node:fs";

const PACKAGES = ["packages/core", "packages/editor", "packages/adapter-ffmpeg", "playground", "apps/123dini"];
const expected = process.argv[2];
if (expected === undefined || expected === "") {
  console.error("usage: node scripts/check-release-version.mjs <version>");
  process.exit(2);
}

const mismatches = [];
for (const dir of PACKAGES) {
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
  if (pkg.private !== true && pkg.version !== expected) mismatches.push(`${pkg.name} is ${pkg.version}`);
  for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
    if (name.startsWith("@lovely-nodes/") && range !== expected) mismatches.push(`${pkg.name} depends on ${name}@${range}`);
  }
}

const changelog = readFileSync("CHANGELOG.md", "utf8").split("\n");
if (!changelog.some((line) => line.startsWith(`## ${expected} `))) mismatches.push(`CHANGELOG.md has no "## ${expected}" section`);

if (mismatches.length > 0) {
  console.error(`Expected version ${expected}:\n  ${mismatches.join("\n  ")}`);
  process.exit(1);
}
console.log(`All packages at ${expected}.`);
