// guard:control-files (playbook: core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rule 11).
// Every control file (scripts/playbook-guards.mjs lists them) is owned by the owner in .github/CODEOWNERS, read the way
// the code host reads it: comments stripped, the last matching line wins, and that line is the file's own (not a
// catch-all). It fails once optIns.controlFiles is true, and warns until then.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { AGENT_CONTROL_FILES } from "../scripts/agent-limits.mjs";
import { CONTROL_FILES, CONTROL_FILE_KEYS, covers, splitUncovered, summary, uncovered } from "../scripts/playbook-guards.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("the CODEOWNERS reader reads patterns, comments and the last matching line as the code host does", () => {
  assert.ok(covers("/tests/", "tests/"));
  assert.ok(covers("/.github/", ".github/workflows/"));
  assert.ok(covers("docs/security/", "docs/security/risk-register.md"));
  assert.ok(covers("/package.json", "package.json"));
  assert.ok(!covers("/src/", "tests/"));
  assert.ok(!covers("/tests/", "tests-old/"));
  const dir = mkdtempSync(join(tmpdir(), "owners-"));
  try {
    for (const d of [".github", "tests", "docs", "db"]) mkdirSync(join(dir, d));
    for (const f of ["package.json", "tests/opt-in.test.mjs", ".npmrc", "a.json"]) writeFileSync(join(dir, f), "{}");
    writeFileSync(join(dir, ".github/CODEOWNERS"), [
      "*                       @owner",         // a catch-all never counts as a file's own line
      "/tests/                 @owner",
      "/tests/opt-in.test.mjs",                  // a later line with no owner removes ownership
      "/docs/                  # @owner",        // an owner inside a comment isn't one
      "/db/                    @someone-else",   // not the project's owner
      "/**                     @owner",          // another catch-all
      "/.npmrc                 @owner",
    ].join("\n") + "\n");
    assert.deepEqual(uncovered(dir, ["tests/", "tests/opt-in.test.mjs", "docs/", "db/", "package.json", ".npmrc", "a.json"], "owner"),
      ["tests/", "tests/opt-in.test.mjs", "docs/", "db/", "package.json", "a.json"]);
    writeFileSync(join(dir, ".github/CODEOWNERS"), "/package.json @{" + "{OWNER}}\n");   // a placeholder nobody filled in
    assert.deepEqual(uncovered(dir, ["package.json"], null), ["package.json"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a control file that came with a newer guard only warns until that guard's key is set", () => {
  assert.equal(CONTROL_FILE_KEYS["config/architecture.json"], "layers");
  assert.equal(CONTROL_FILE_KEYS["scripts/layers.mjs"], "layers");
  assert.equal(CONTROL_FILE_KEYS["scripts/review-dates.mjs"], "techStack");
  for (const [path, key] of Object.entries(CONTROL_FILE_KEYS)) {
    assert.ok(CONTROL_FILES.includes(path), `${path} is a control file`);
    assert.deepEqual(splitUncovered([path, "tests/"], {}), { fails: ["tests/"], waits: [path] }, "off: it warns");
    if (key) assert.deepEqual(splitUncovered([path], { [key]: true }), { fails: [path], waits: [] }, `${key} on: it fails`);
  }
});

test("the change summary names a control file moved away, and opt-ins that changed", () => {
  const dir = mkdtempSync(join(tmpdir(), "summary-"));
  const git = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
  try {
    git("init", "-q"); mkdirSync(join(dir, ".github/workflows"), { recursive: true });
    writeFileSync(join(dir, ".github/workflows/ci.yml"), "name: Check\n");
    writeFileSync(join(dir, ".playbook.json"), JSON.stringify({ optIns: { controlFiles: true } }));
    git("add", "-A"); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "base");
    git("mv", ".github/workflows/ci.yml", ".github/ci.yml.bak");
    writeFileSync(join(dir, ".playbook.json"), JSON.stringify({ optIns: { controlFiles: false } }));
    git("add", "-A"); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "head");
    const out = summary(dir, "HEAD^1");
    assert.match(out, /`\.github\/workflows\/ci\.yml`/, "the moved workflow is named");
    assert.match(out, /`\.playbook\.json`/);
    assert.match(out, /`controlFiles`: true → false/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("guard:control-files: every control file is owned by the owner in CODEOWNERS", () => {
  const P = join(ROOT, ".playbook.json");
  const record = existsSync(P) ? JSON.parse(readFileSync(P, "utf8")) : {};
  const missing = uncovered(ROOT, CONTROL_FILES, record.values?.OWNER || null, record.optIns?.agentLimits === true ? AGENT_CONTROL_FILES : []);
  if (record.optIns?.controlFiles !== true) {
    if (missing.length) console.log(`guard:control-files (warning, until optIns.controlFiles is true): CODEOWNERS doesn't give the owner its own line for ${missing.join(", ")}`);
    return;
  }
  const { fails, waits } = splitUncovered(missing, record.optIns);
  if (waits.length) console.log(`guard:control-files (warning, until its guard's key is set): give the owner its own line in CODEOWNERS for ${waits.join(", ")}`);
  assert.deepEqual(fails, [], "give each its own line in .github/CODEOWNERS naming the owner, after any broader line (the last matching line wins)");
});
