// Sets one version on every published package and on every workspace dependency on them,
// since `npm version --workspaces` leaves the dependency ranges behind. It also moves the lines under
// "## Unreleased" in CHANGELOG.md under a heading for that version, dated today. Run `npm install` after it.
import { readFileSync, writeFileSync } from "node:fs";

const PACKAGES = ["packages/core", "packages/editor", "packages/adapter-ffmpeg", "playground", "apps/123dini"];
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

const CHANGELOG = "CHANGELOG.md";
const today = new Date().toISOString().slice(0, 10);
const released = releaseChangelog(readFileSync(CHANGELOG, "utf8"), version, today);
if (released === null) {
  console.log(`${CHANGELOG} already has ${version}; left as it is.`);
} else {
  writeFileSync(CHANGELOG, released);
}
console.log(`Set ${version}. Now run: npm install`);

/**
 * The changelog with the lines under "## Unreleased" moved under "## <version> — <date>",
 * right below an emptied Unreleased. Returns null when the version already has a section.
 */
function releaseChangelog(text, version, date) {
  const lines = text.split("\n");
  if (lines.some((line) => line.startsWith(`## ${version} `))) return null;
  const start = lines.findIndex((line) => line.trim().toLowerCase() === "## unreleased");
  if (start === -1) {
    console.error(`${CHANGELOG} has no "## Unreleased" section`);
    process.exit(1);
  }
  let end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  if (end === -1) end = lines.length;
  const notes = lines.slice(start + 1, end).join("\n").trim() || "No notable changes.";
  const section = ["## Unreleased", "", `## ${version} — ${date}`, "", notes, ""];
  return [...lines.slice(0, start), ...section, ...lines.slice(end)].join("\n");
}

