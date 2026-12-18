// Versions and the changelog (playbook: process/sop-versioning-and-changelog.md).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nextVersion, unreleased, stamp } from "../scripts/changelog.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("versions are major.minor.patch, bumped from the highest tag", () => {
  assert.equal(nextVersion("patch", []), "v1.0.0");
  assert.equal(nextVersion("patch", ["v1.0.0", "v1.0.10", "v1.0.2", "nightly"]), "v1.0.11");
  assert.equal(nextVersion("minor", ["v1.4.3"]), "v1.5.0");
  assert.equal(nextVersion("major", ["v1.4.3", "v2.0.1"]), "v3.0.0");
  assert.throws(() => nextVersion("huge", []));
});

const MD = "# Changelog\n\nIntro.\n\n## Unreleased\n\n- A (#1)\n- B (#2)\n\n## v1.0.0\n\nReleased Dec 1, 2026 (main `aaaaaaa`).\n\n- Old (#0)\n";

test("notes are the Unreleased bullet lines", () => assert.deepEqual(unreleased(MD), ["- A (#1)", "- B (#2)"]));

test("stamp moves only what the released commit had; later lines stay Unreleased", () => {
  const out = stamp(MD, { tag: "v1.0.1", date: "2026-12-05", commit: "1234567890", released: ["- A (#1)"] });
  assert.deepEqual(unreleased(out), ["- B (#2)"]);
  assert.match(out, /## v1\.0\.1\n\nReleased Dec 5, 2026 \(main `1234567`\)\.\n\n- A \(#1\)\n/);
  assert.ok(out.indexOf("## v1.0.1") < out.indexOf("## v1.0.0"));
});

test("a Release with nothing listed still gets a section", () => {
  assert.match(stamp(MD, { tag: "v1.0.1", date: "2026-12-05", commit: "abcdef0", released: [] }), /No listed changes/);
});

test("CHANGELOG.md has an Unreleased section above the newest version", { skip: !existsSync(join(ROOT, "CHANGELOG.md")) }, () => {
  const md = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
  const u = md.search(/^## Unreleased\s*$/m), v = md.search(/^## v\d+\.\d+\.\d+/m);
  assert.ok(u >= 0, "## Unreleased exists");
  if (v >= 0) assert.ok(u < v, "Unreleased sits above the newest version");
});
