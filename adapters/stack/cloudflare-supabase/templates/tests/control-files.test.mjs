// guard:control-files (playbook: core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rule 11).
// Every control file (scripts/playbook-guards.mjs lists them) is covered by .github/CODEOWNERS, so a change to a guard,
// a workflow or a record a gate reads needs the owner's review. It fails once optIns.controlFiles is true, and warns
// until then.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTROL_FILES, covers, uncovered } from "../scripts/playbook-guards.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("the CODEOWNERS reader matches the patterns projects use", () => {
  assert.ok(!covers("*", "tests/"), "a catch-all doesn't count: each control file needs its own line");
  assert.ok(covers("/tests/", "tests/"));
  assert.ok(covers("/.github/", ".github/workflows/"));
  assert.ok(covers("docs/security/", "docs/security/risk-register.md"));
  assert.ok(covers("/package.json", "package.json"));
  assert.ok(covers("*.json", ".playbook.json"));
  assert.ok(!covers("/src/", "tests/"));
  assert.ok(!covers("/tests/", "tests-old/"));
  const dir = mkdtempSync(join(tmpdir(), "owners-"));
  try {
    mkdirSync(join(dir, ".github")); mkdirSync(join(dir, "tests"));
    writeFileSync(join(dir, "package.json"), "{}"); writeFileSync(join(dir, "tests/a.test.mjs"), "");
    writeFileSync(join(dir, ".github/CODEOWNERS"), "/tests/ @owner\n# /package.json @owner\n/docs/   \n");
    assert.deepEqual(uncovered(dir, ["tests/", "package.json", "docs/"]), ["package.json"], "a commented line and a pattern with no owner don't cover");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("guard:control-files: every control file is covered by CODEOWNERS", () => {
  const P = join(ROOT, ".playbook.json");
  const on = existsSync(P) && JSON.parse(readFileSync(P, "utf8")).optIns?.controlFiles === true;
  const missing = uncovered(ROOT, CONTROL_FILES);
  if (!on) {
    if (missing.length) console.log(`guard:control-files (warning, until optIns.controlFiles is true): CODEOWNERS doesn't cover ${missing.join(", ")}`);
    return;
  }
  assert.deepEqual(missing, [], "add these paths to .github/CODEOWNERS with the owner, so a change to them needs the owner's review");
});
