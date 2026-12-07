// guard:fingerprint and guard:ledger (playbook: the data-evolution standard; ADR-0001 rules 7 and 8).
// The rules Release's database check runs (scripts/release-check.mjs), proved on fixtures: staging and production must
// match section by section, and production's migration ledger must fit the commit being released. Release itself
// reads the live databases; these tests prove the comparison can fail.
import test from "node:test";
import assert from "node:assert/strict";
import { compareSchemas, ledgerProblems, timingProblems, trustedReleases, releasedCommit, newer, preApplyProblems } from "../scripts/release-check.mjs";

const SECTIONS = { functions: "f1", tables: "t1", rls: "r1", grants: "g1", extensions: "e1", ledger: "l1" };
const fp = (over = {}) => ({ version: 1, fingerprint: "abc", items: 3, sections: { ...SECTIONS, ...over }, functions: { "health(text)": "h1", "read_guard(text,int)": "r1" } });
const old = (f = "aaa") => ({ fingerprint: f, items: 3 });

test("guard:fingerprint: matching databases pass, and the old functions-only pair passes only before opting in", () => {
  assert.equal(compareSchemas(fp(), fp()).ok, true);
  const before = compareSchemas(old(), old());
  assert.equal(before.ok, true);
  assert.match(before.lines[0], /functions only/);
  assert.match(before.lines[0], /schema-fingerprint\.sql/, "it names the step to opt in");
  assert.equal(compareSchemas(old(), old(), { schemaFingerprint: true }).ok, false, "after opting in, the old shape fails");
  assert.equal(compareSchemas(old("aaa"), old("bbb")).ok, false, "differing old fingerprints fail");
});

test("guard:fingerprint: a mixed pair, a version mismatch, or any differing section fails and is named", () => {
  assert.equal(compareSchemas(old(), fp()).ok, false);
  assert.equal(compareSchemas(fp(), old()).ok, false);
  assert.equal(compareSchemas({ ...fp(), version: 2 }, fp()).ok, false);
  for (const k of Object.keys(SECTIONS)) {
    const r = compareSchemas(fp({ [k]: "different" }), fp());
    assert.equal(r.ok, false, k);
    assert.ok(r.lines.some((l) => l === `differs: ${k}`), `${k} is named`);
  }
  const p = fp(), s = fp();
  s.functions = { ...s.functions, "health(text)": "h2" };
  p.sections.functions = "x";
  assert.ok(compareSchemas(p, s).lines.some((l) => l.includes("health(text)")), "the differing function is named");
  assert.equal(compareSchemas({ version: 1, fingerprint: "a" }, { version: 1, fingerprint: "b" }).ok, false, "a fingerprint without sections fails");
  assert.equal(compareSchemas({ ...fp(), fingerprint: "a" }, { ...fp(), fingerprint: "b" }).ok, false, "differing overall fingerprints fail");
});

const files = [{ n: 2, file: "002_a.sql" }, { n: 3, file: "003_b.sql" }];
const none = () => false;

test("guard:ledger: production behind, ahead, or without a ledger", () => {
  assert.deepEqual(ledgerProblems({ rows: [[2, "002_a.sql", null], [3, "003_b.sql", null]], files, cutoff: 2, contains: none }).problems, []);
  assert.equal(ledgerProblems({ rows: [[2, "002_a.sql", null]], files, cutoff: 2, contains: none }).problems.length, 1, "behind fails");
  assert.deepEqual(ledgerProblems({ rows: [[2, "002_a.sql", null], [3, "003_b.sql", null], [4, "004_c.sql", null]], files, cutoff: 2, contains: none }).problems, [],
    "ahead with an expand migration passes: the older code still runs");
  const absent = ledgerProblems({ rows: undefined, files, cutoff: 2, contains: none });
  assert.deepEqual(absent.problems, []);
  assert.equal(absent.warnings.length, 1, "no ledger warns and says what to apply");
  assert.deepEqual(ledgerProblems({ rows: [[5, "005_e.sql", null]], files: [...files, { n: 5, file: "005_e.sql" }], cutoff: 5, contains: none }).problems, [], "rows below the cutoff aren't wanted");
  assert.equal(ledgerProblems({ rows: [[2, "002_a.sql", null], [3, "003_other.sql", null]], files, cutoff: 2, contains: none }).problems.length, 1, "the same number with another file fails");
});

test("guard:ledger: rolling back past a contract migration fails unless the commit holds its release", () => {
  const rows = [[2, "002_a.sql", null], [3, "003_b.sql", null], [4, "004_c.sql", "002 after v1.4.0"]];
  const holds = (have) => (rel) => have.includes(rel);
  assert.deepEqual(ledgerProblems({ rows, files, cutoff: 2, contains: holds(["1.4.0", "1.5.0"]) }).problems, [], "rolling back to v1.5.0 keeps v1.4.0's code");
  assert.equal(ledgerProblems({ rows, files, cutoff: 2, contains: holds(["1.3.0"]) }).problems.length, 1, "rolling back to v1.3.0 fails");
  assert.equal(ledgerProblems({ rows, files, cutoff: 2, contains: none }).problems.length, 1, "an untrusted v1.4.0 counts as not held");
});

// A fake git: tags, and which are on origin/production.
const fakeGit = (tags, onProduction, parents = {}) => (args) => {
  if (args[0] === "tag") return tags.join("\n");
  if (args[0] === "merge-base") { if (onProduction.includes(args[2].replace("^{commit}", ""))) return ""; throw new Error("not an ancestor"); }
  if (args[0] === "rev-parse") { const m = parents[args[1]]; if (m) return m; throw new Error("no such ref"); }
  throw new Error(`unexpected ${args.join(" ")}`);
};

test("guard:ledger: only tags on production are trusted, and a contract waits for a later release", () => {
  const git = fakeGit(["v1.3.0", "v1.4.0", "v1.5.0", "v9.9.9", "nightly"], ["v1.3.0", "v1.4.0", "v1.5.0"]);
  assert.deepEqual(trustedReleases(git), ["1.3.0", "1.4.0", "1.5.0"], "a pushed v9.9.9 off production isn't trusted");
  const h = { expand: "002", release: "1.4.0" };
  const later = (t) => t === "1.5.0";
  assert.deepEqual(timingProblems(h, ["1.3.0", "1.4.0", "1.5.0"], later), []);
  assert.equal(timingProblems(h, ["1.4.0", "9.9.9"], later).length, 1, "a higher tag on the same or an older commit isn't a later release");
  assert.equal(timingProblems(h, ["1.3.0", "1.4.0"]).length, 1, "no release after v1.4.0 yet");
  assert.equal(timingProblems(h, ["1.3.0"]).length, 1, "v1.4.0 isn't released");
  assert.equal(newer("1.10.0", "1.9.0"), true);
  assert.equal(releasedCommit(fakeGit([], [], { "v1.4.0^{commit}^2": "abc\n" }), "1.4.0"), "abc", "the released commit is the merge's second parent");
  assert.equal(releasedCommit(fakeGit([], [], { "v1.4.0^{commit}": "def\n" }), "1.4.0"), "def", "or the tag's commit");
});

test("guard:ledger: before applying, an older fingerprint on the database stops with the step that fixes it", () => {
  assert.deepEqual(preApplyProblems({ dbVersion: 1, fileVersion: 1, header: null, trusted: [] }), []);
  const p = preApplyProblems({ dbVersion: 1, fileVersion: 2, header: null, trusted: [] });
  assert.equal(p.length, 1);
  assert.match(p[0], /apply db\/schema-fingerprint\.sql first/);
  assert.equal(preApplyProblems({ dbVersion: Number.NaN, fileVersion: 1 }).length, 1, "an unreadable version stops");
  assert.equal(preApplyProblems({ fileVersion: 1 }).length, 1, "no version given stops");
  assert.equal(preApplyProblems({ dbVersion: 1, fileVersion: 1, header: { expand: "002", release: "1.4.0" }, trusted: ["1.4.0"] }).length, 1, "a contract too early stops");
});

test("guard:ledger: under the nightly-dump exception, a contract needs a dump newer than the apply session", () => {
  const base = { dbVersion: 1, fileVersion: 1, header: { expand: "002", release: "1.4.0" }, trusted: ["1.4.0", "1.5.0"], after: () => true, dumpException: true };
  assert.deepEqual(preApplyProblems({ ...base, dumpAt: "2027-01-10T10:05:00Z", sessionStart: "2027-01-10T10:00:00Z" }), []);
  assert.equal(preApplyProblems({ ...base, dumpAt: "2027-01-09T07:17:00Z", sessionStart: "2027-01-10T10:00:00Z" }).length, 1, "an older dump stops");
  assert.equal(preApplyProblems({ ...base }).length, 1, "no dump time stops");
  assert.deepEqual(preApplyProblems({ ...base, dumpException: false }), [], "with the platform's backups, no dump is needed");
  assert.deepEqual(preApplyProblems({ ...base, header: null }), [], "an expand migration needs none");
});
