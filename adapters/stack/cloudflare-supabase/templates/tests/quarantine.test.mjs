// guard:quarantine and guard:test-timeout (playbook: core/validation.md; ADR-0001 rule 10).
//   - The quarantine list (tests/quarantine.mjs) holds at most five tests, each with an owner, a reason and an expiry;
//     an expired entry fails, and warns from 14 days ahead; a playbook guard test can't be in it.
//   - Every test has a time limit and fails by name: `npm run check` runs `node --test --test-timeout=<ms>`. A check
//     without it warns with the one-line change (Node won't take the flag from NODE_OPTIONS, so CI can't add it).
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";
import { MAX_QUARANTINE, WARN_DAYS, quarantined } from "./quarantine.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// Guard tests a project may never skip: every "guard:" test, every test in the files the required job runs, and every
// test in a file the playbook syncs (its guards and their self-tests).
const REQUIRED = ["tests/secrets.test.mjs", "tests/workflows.test.mjs", "tests/opt-in.test.mjs", "tests/control-files.test.mjs", "tests/dependencies.test.mjs", "tests/quarantine.test.mjs"];
const RECORD = join(ROOT, ".playbook.json");
export const GUARD_FILES = [...new Set([...REQUIRED, ...Object.entries(existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, "utf8")).files ?? {} : {})
  .filter(([d, f]) => f?.mode === "sync" && /^tests\/.*\.m?js$/.test(d)).map(([d]) => d)])];
export const MAX_DAYS = 7;   // a quarantine is for days (five working days), then the test is fixed or deleted
const day = (d) => Date.parse(`${d}T00:00:00Z`);
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function quarantineProblems(list, today, read = (f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), "utf8") : null), guardFiles = GUARD_FILES) {
  const problems = [], warnings = [];
  if (list === undefined) return { problems, warnings };
  if (!Array.isArray(list)) return { problems: ["quarantine is a list"], warnings };
  if (list.length > MAX_QUARANTINE) problems.push(`${list.length} tests are quarantined, more than ${MAX_QUARANTINE}: fix or delete some first`);
  for (const [i, e] of list.entries()) {
    const at = `quarantine[${i}]${e?.test ? ` (${e.test})` : ""}`;
    for (const k of ["test", "owner", "reason", "expires"]) if (typeof e?.[k] !== "string" || !e[k].trim()) problems.push(`${at}: ${k} is missing`);
    if (typeof e?.expires === "string") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e.expires) || Number.isNaN(day(e.expires))) problems.push(`${at}: expires is a date, YYYY-MM-DD`);
      else if (e.expires < today) problems.push(`${at}: expired on ${e.expires}: fix the test or delete it`);
      else if ((day(e.expires) - day(today)) / 86400000 > MAX_DAYS) problems.push(`${at}: expires more than ${MAX_DAYS} days out: a quarantine is for days, then fix the test or delete it`);
      else if ((day(e.expires) - day(today)) / 86400000 <= WARN_DAYS) warnings.push(`${at} expires on ${e.expires}`);
    }
    if (typeof e?.test !== "string") continue;
    const m = /^(\S+\.(?:test\.)?m?js) > (.+)$/.exec(e.test);
    if (!m) { problems.push(`${at}: test is "<file> > <test name>"`); continue; }
    const [, file, name] = m;
    if (/^\s*guard:/i.test(name) || guardFiles.includes(file)) { problems.push(`${at}: a playbook guard test can't be quarantined`); continue; }
    const src = read(file);
    if (src === null) problems.push(`${at}: ${file} doesn't exist`);
    else if (!new RegExp(`\\btest\\(\\s*(["'\`])${esc(name)}\\1`).test(src)) problems.push(`${at}: ${file} has no test named exactly "${name}"`);
    else if (!new RegExp(`quarantined\\(\\s*(["'\`])${esc(file)}\\1\\s*,\\s*(["'\`])${esc(name)}\\2`).test(src)) problems.push(`${at}: that test doesn't ask quarantined("${file}", "${name}"), so listing it skips nothing`);
  }
  return { problems, warnings };
}

// The check command's time limit: { ms }, { missing: the one-line change } or { bad: why it doesn't limit anything }.
// Node takes the last --test-timeout of a run, so that's the one read; 0 means no limit.
export function timeoutOf(check) {
  if (typeof check !== "string" || !/\bnode --test\b/.test(check)) return { missing: 'scripts.check doesn\'t run "node --test" itself (a check that calls another script can\'t be read): put it there with --test-timeout=60000' };
  const runs = [...check.matchAll(/\bnode --test\b([^&|;\n]*)/g)], limits = [];
  for (const r of runs) {
    const flags = [...r[1].matchAll(/--test-timeout(?:=|\s+)(\S+)/g)].map((m) => m[1]);
    if (!flags.length) return { missing: `add --test-timeout to package.json's check: "${check.replace(/\bnode --test\b(?![^&|;\n]*--test-timeout)/g, "node --test --test-timeout=60000")}"` };
    const last = flags.at(-1);
    if (!/^[1-9]\d*$/.test(last)) return { bad: `--test-timeout=${last} sets no time limit (a whole number of milliseconds, 1 or more)` };
    limits.push(Number(last));
  }
  return { ms: Math.max(...limits) };
}

test("guard:quarantine: this project's list", () => {
  const { problems, warnings } = quarantineProblems(C.quarantine, new Date().toISOString().slice(0, 10));
  for (const w of warnings) console.log(`- guard:quarantine warning: ${w}`);
  assert.deepEqual(problems, []);
});

test("guard:quarantine: six entries, an expired one, a guard test, and one that names nothing all fail", () => {
  const files = { "tests/a.test.mjs": 'import { quarantined } from "./quarantine.mjs";\ntest("flaky one", { skip: quarantined("tests/a.test.mjs", "flaky one") });\n' };
  const read = (f) => files[f] ?? null;
  const e = (over = {}) => ({ test: "tests/a.test.mjs > flaky one", owner: "o", reason: "issue #1", expires: "2027-01-15", ...over });
  const T = "2027-01-10";
  assert.deepEqual(quarantineProblems([e()], T, read, []), { problems: [], warnings: ["quarantine[0] (tests/a.test.mjs > flaky one) expires on 2027-01-15"] });
  assert.ok(quarantineProblems([e({ expires: "2099-12-31" })], T, read, []).problems.length, "more than a week out");
  assert.ok(quarantineProblems([e({ test: "tests/a.test.mjs > flaky" })], T, read, []).problems.length, "a name that only part-matches");
  assert.ok(quarantineProblems([e({ test: "tests/a.test.mjs > Guard:x" })], T, read, []).problems.length, "a guard test in any case");
  assert.ok(quarantineProblems([e()], T, read, ["tests/a.test.mjs"]).problems.length, "a test in a file the playbook syncs");
  assert.ok(quarantineProblems(Array.from({ length: 6 }, () => e()), T, read).problems.length, "six entries");
  assert.ok(quarantineProblems([e({ expires: "2027-01-09" })], T, read).problems.length, "expired");
  assert.ok(quarantineProblems([e({ test: "tests/a.test.mjs > guard:secrets: nothing secret" })], T, read).problems.length, "a guard: test");
  assert.ok(quarantineProblems([e({ test: "tests/secrets.test.mjs > any test" })], T, read).problems.length, "a test in a required guard file");
  assert.ok(quarantineProblems([e({ test: "tests/a.test.mjs > not there" })], T, read).problems.length, "a test that doesn't exist");
  assert.ok(quarantineProblems([e({ owner: "" })], T, read).problems.length, "no owner");
  assert.ok(quarantineProblems([e()], T, () => "test(\"flaky one\", () => {});\n").problems.length, "a test that doesn't ask quarantined()");
  assert.equal(quarantined("tests/a.test.mjs", "flaky one", [e()], T).startsWith("quarantined until"), true);
  assert.equal(quarantined("tests/a.test.mjs", "flaky one", [e({ expires: "2027-01-09" })], T), false, "an expired entry skips nothing");
});

// Node runs each test file in its own process: a hang fails that file by name, after its earlier tests report.
test("guard:test-timeout: a hanging test fails by name under the time limit", () => {
  const d = mkdtempSync(join(tmpdir(), "hang-"));
  writeFileSync(join(d, "hang.test.mjs"), 'import test from "node:test";\ntest("fine", () => {});\ntest("this test hangs", () => new Promise(() => { setInterval(() => {}, 1000); }));\n');
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;   // run as its own suite, not as part of this one
  const r = spawnSync(process.execPath, ["--test", "--test-timeout=5000", join(d, "hang.test.mjs")], { encoding: "utf8", timeout: 60000, env });
  assert.notEqual(r.status, 0, "the run fails");
  assert.match(r.stdout, /not ok \d+ - .*hang\.test\.mjs/, "and names the file that hung");
  assert.match(r.stdout, /test timed out after 5000ms/);
  assert.match(r.stdout, /ok \d+ - fine/, "the tests before the hang still report");
});

test("guard:test-timeout: npm run check gives every test a time limit", () => {
  const pkg = existsSync(join(ROOT, "package.json")) ? JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) : {};
  const t = timeoutOf(pkg.scripts?.check);
  assert.equal(t.bad, undefined, t.bad);   // a limit that's there but limits nothing fails
  if (t.missing) { console.log(`- guard:test-timeout warning: ${t.missing}`); return; }   // an existing project's own check: warn
  assert.ok(t.ms <= 300000, `--test-timeout=${t.ms} is over five minutes a test`);
});

test("guard:test-timeout: the check reader", () => {
  assert.deepEqual(timeoutOf("node --test --test-timeout=60000"), { ms: 60000 });
  assert.deepEqual(timeoutOf("node a.mjs && node --test --test-timeout 30000 && node b.mjs"), { ms: 30000 });
  assert.match(timeoutOf("node scripts/x.mjs && node --test && node y.mjs").missing, /node --test --test-timeout=60000 && node y\.mjs/);
  assert.ok(timeoutOf("node --test --test-timeout=60000 && node --test tests/b").missing, "every node --test run needs one");
  assert.ok(timeoutOf("node --test --test-timeout=0").bad, "0 is no limit");
  assert.ok(timeoutOf("node --test --test-timeout=60000 --test-timeout=0").bad, "the last flag is the one Node takes");
  assert.ok(timeoutOf("node --test --test-timeout=1e3").bad, "not a whole number");
  assert.ok(timeoutOf("node --test --test-timeout=60000\nnode --test").missing, "each line's run is read");
  assert.ok(timeoutOf("npm run test:unit").missing, "a check that calls another script");
});
