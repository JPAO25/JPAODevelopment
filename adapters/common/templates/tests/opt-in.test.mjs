// guard:opt-in (playbook: core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rule 3).
// .playbook.json holds only known keys, every opt-in the stack requires is set, known and typed (or excused by a live
// exception lasting at most 90 days), and opt-ins only go up against the
// pull request's base. The Check workflow sets PLAYBOOK_BASE; a local run has no base and says so. A base that's set
// but can't be read fails: the ratchet never passes by not looking.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HOW, NEEDS, OPT_INS, REQUIRED, RETIRED, optInProblems, ratchetProblems } from "../scripts/playbook-guards.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const P = join(ROOT, ".playbook.json");
const TODAY = "2027-01-10";
const rec = (optIns, exceptions = []) => ({ playbook: "2.6.0", profile: "standard", adapters: {}, values: {}, files: {}, exceptions, ...(optIns ? { optIns } : {}) });
const ex = (rule, expires) => ({ id: "EX-1", rule, owner: "owner", reason: "r", expires });
const fails = (r, required = []) => optInProblems(r, TODAY, required).problems;

test("the opt-in checks catch unknown keys, wrong types, opt-ins left off and long exceptions", () => {
  assert.deepEqual(fails(rec({ controlFiles: true, migrationGuardsFrom: 2 })), []);
  assert.equal(fails(rec({ migrationGuardFrom: 2 })).length, 1, "a misspelled key fails");
  assert.equal(fails({ ...rec({}), optins: {} }).length, 1, "an unknown top-level key fails");
  assert.equal(fails({ ...rec(null), upgraded: "x" }).length, 1, "and without optIns too");
  assert.equal(fails(rec({ controlFiles: "yes" })).length, 1, "a wrong type fails");
  assert.equal(fails(rec({ migrationGuardsFrom: 0 })).length, 1, "a cutoff below 1 fails");
  assert.equal(fails(rec({ schemaFingerprint: false })).length, 1, "an opt-in left off with no exception fails");
  assert.deepEqual(fails(rec({ schemaFingerprint: false }, [ex("optIns.schemaFingerprint", "2027-03-01")])), [], "with a live exception it passes");
  assert.equal(fails(rec({ schemaFingerprint: false }, [ex("optIns.schemaFingerprint", "2027-01-01")])).length, 1, "an expired exception doesn't excuse it");
  assert.equal(fails(rec({}, [ex("optIns.controlFiles", "2999-01-01")])).length, 1, "an opt-in exception to 2999 fails");
  assert.deepEqual(fails(rec({}, [ex("optIns.controlFiles", "2027-04-09")])), [], "one 89 days out passes");
  assert.deepEqual(fails(rec({}, [ex("security baseline 15", "2999-01-01")])), [], "other exceptions keep their own limits");
});

test("every opt-in the stack requires is set, or excused for at most 90 days", () => {
  assert.ok(REQUIRED.every((k) => k in OPT_INS && HOW[k]), "each has its type and says how to set it");
  const two = ["controlFiles", "dependencyGuard"];
  for (const r of [rec(null), rec({})]) {
    assert.equal(fails(r, two).length, 2, "each key not set fails, with or without an optIns object");
    assert.ok(two.every((k, n) => fails(r, two)[n].includes(`optIns.${k}`)), "and is named");
  }
  assert.deepEqual(fails(rec({ controlFiles: true, dependencyGuard: true }), two), []);
  const off = rec({ controlFiles: true }, [ex("optIns.dependencyGuard", "2027-03-01")]);
  assert.deepEqual(fails(off, two), [], "a live exception excuses one");
  assert.equal(optInProblems(off, TODAY, two).warnings.length, 1, "and it's still named");
  assert.equal(fails(rec({ controlFiles: true }, [ex("optIns.dependencyGuard", "2027-01-01")]), two).length, 1, "an expired one doesn't");
  assert.equal(fails(rec({ controlFiles: true }, [ex("optIns.dependencyGuard", "2999-01-01")]), two).length, 1, "one for ever fails");
});

test("a key added since the last major release may wait, one key may need another, and a retired key does nothing", () => {
  for (const k of Object.keys(OPT_INS).filter((k) => !REQUIRED.includes(k))) assert.ok(HOW[k], `${k} says how to set it`);
  assert.deepEqual(fails(rec(Object.fromEntries(REQUIRED.map((k) => [k, OPT_INS[k] === "integer" ? 1 : true]))), REQUIRED), [], "only the required ones are asked for");
  const of = (optIns, options) => optInProblems(rec(optIns), TODAY, [], options).problems;
  const needs = { openApi: "controlFiles" };
  assert.match(of({ openApi: true }, { needs })[0], /optIns\.openApi needs optIns\.controlFiles/);
  assert.deepEqual(of({ openApi: true, controlFiles: true }, { needs }), []);
  assert.ok(Object.entries(NEEDS).flat().every((k) => k in OPT_INS));
  assert.equal(of({ oldGuard: true }, {}).length, 1);
  assert.deepEqual(of({ oldGuard: "anything" }, { retired: ["oldGuard"] }), [], "a retired key is accepted");
  assert.deepEqual(ratchetProblems(rec({ oldGuard: true }), rec({}), TODAY, ["oldGuard"]), [], "and may be removed");
  assert.ok(!RETIRED.some((k) => k in OPT_INS), "a key is live or retired, not both");
});

test("the ratchet catches every way to lower an opt-in", () => {
  const base = rec({ controlFiles: true, dependencyGuard: true, migrationGuardsFrom: 2, schemaFingerprint: true });
  assert.deepEqual(ratchetProblems(base, base, TODAY), []);
  assert.deepEqual(ratchetProblems(null, rec({ controlFiles: true }), TODAY), [], "no record at the base: nothing to compare");
  assert.deepEqual(ratchetProblems(rec(null), rec({ controlFiles: true }), TODAY), [], "raising is always fine");
  const { dependencyGuard, ...rest } = base.optIns;
  for (const [what, key, head] of [["dependencyGuard removed", "dependencyGuard", rec(rest)], ["controlFiles true → false", "controlFiles", rec({ ...base.optIns, controlFiles: false })],
    ["schemaFingerprint true → false", "schemaFingerprint", rec({ ...base.optIns, schemaFingerprint: false })]]) {
    assert.equal(ratchetProblems(base, head, TODAY).length, 1, `${what} fails`);
    assert.deepEqual(ratchetProblems(base, { ...head, exceptions: [ex(`optIns.${key}`, "2027-03-01")] }, TODAY), [], `${what} passes with an exception`);
  }
  const up = rec({ ...base.optIns, migrationGuardsFrom: 999 });
  assert.equal(ratchetProblems(base, { ...up, exceptions: [ex("optIns.migrationGuardsFrom", "2027-03-01")] }, TODAY).length, 1, "raising the cutoff fails, exception or not");
  assert.deepEqual(ratchetProblems(rec({ controlFiles: false }, [ex("optIns.controlFiles", "2027-03-01")]), rec({}), TODAY), [], "removing a key that was off lowers nothing");
  assert.equal(ratchetProblems(base, rec(null, [ex("optIns.controlFiles", "2027-03-01")]), TODAY).length, 1, "deleting optIns fails, exception or not");
  assert.equal(ratchetProblems(base, null, TODAY).length, 1, "deleting .playbook.json fails");
});

test("guard:opt-in: .playbook.json holds only known keys, typed opt-ins and short, live opt-in exceptions", () => {
  assert.ok(existsSync(P), ".playbook.json is the playbook record: restore it (git checkout -- .playbook.json)");
  const { problems, warnings } = optInProblems(JSON.parse(readFileSync(P, "utf8")));
  for (const w of warnings) console.log(`guard:opt-in (warning): ${w}`);
  assert.deepEqual(problems, []);
});

test("guard:opt-in: opt-ins only go up against the pull request's base", () => {
  const base = process.env.PLAYBOOK_BASE;
  if (!base) { console.log("guard:opt-in: no PLAYBOOK_BASE (a local run): the ratchet runs in CI against the pull request's base"); return; }
  const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.doesNotThrow(() => git("rev-parse", "--verify", `${base}^{commit}`), `PLAYBOOK_BASE=${base} can't be read: fetch the base (a shallow checkout needs depth 2)`);
  const had = git("ls-tree", "--name-only", base, ".playbook.json").trim() === ".playbook.json";
  const before = had ? JSON.parse(git("show", `${base}:.playbook.json`)) : null;
  const after = existsSync(P) ? JSON.parse(readFileSync(P, "utf8")) : null;
  assert.deepEqual(ratchetProblems(before, after), []);
});
