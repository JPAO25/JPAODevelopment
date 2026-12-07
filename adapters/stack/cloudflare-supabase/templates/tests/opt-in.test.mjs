// guard:opt-in (playbook: core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rule 3).
// .playbook.json holds only known keys, its opt-ins are known and typed, an exception that lowers an opt-in expires
// within 90 days, and opt-ins only go up against the pull request's base (the Check workflow sets PLAYBOOK_BASE; a
// local run has no base and says so).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { optInProblems, ratchetProblems } from "../scripts/playbook-guards.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const P = join(ROOT, ".playbook.json");
const TODAY = "2027-01-10";
const rec = (optIns, exceptions = []) => ({ playbook: "2.6.0", profile: "standard", adapters: {}, values: {}, files: {}, exceptions, ...(optIns ? { optIns } : {}) });
const ex = (rule, expires) => ({ id: "EX-1", rule, owner: "owner", reason: "r", expires });

test("the opt-in checks catch unknown keys, wrong types and long exceptions", () => {
  assert.deepEqual(optInProblems(rec({ controlFiles: true, migrationGuardsFrom: 2 }), TODAY), []);
  assert.equal(optInProblems(rec({ migrationGuardFrom: 2 }), TODAY).length, 1, "a misspelled key fails");
  assert.equal(optInProblems({ ...rec({}), optins: {} }, TODAY).length, 1, "an unknown top-level key fails");
  assert.equal(optInProblems(rec({ controlFiles: "yes" }), TODAY).length, 1, "a wrong type fails");
  assert.equal(optInProblems(rec({ migrationGuardsFrom: 0 }), TODAY).length, 1, "a cutoff below 1 fails");
  assert.equal(optInProblems(rec({}, [ex("optIns.controlFiles", "2999-01-01")]), TODAY).length, 1, "an opt-in exception to 2999 fails");
  assert.deepEqual(optInProblems(rec({}, [ex("optIns.controlFiles", "2027-04-09")]), TODAY), [], "one 89 days out passes");
  assert.deepEqual(optInProblems(rec({}, [ex("security baseline 15", "2999-01-01")]), TODAY), [], "other exceptions keep their own limits");
});

test("the ratchet catches every way to lower an opt-in", () => {
  const base = rec({ controlFiles: true, dependencyGuard: true, migrationGuardsFrom: 2, schemaFingerprint: true });
  assert.deepEqual(ratchetProblems(base, base, TODAY), []);
  assert.deepEqual(ratchetProblems(null, rec({ controlFiles: true }), TODAY), [], "no base: nothing to compare");
  assert.deepEqual(ratchetProblems(rec(null), rec({ controlFiles: true }), TODAY), [], "raising is always fine");
  const { dependencyGuard, ...rest } = base.optIns;
  for (const [what, head] of [["dependencyGuard removed", rec(rest)], ["controlFiles true → false", rec({ ...base.optIns, controlFiles: false })],
    ["migrationGuardsFrom 2 → 999", rec({ ...base.optIns, migrationGuardsFrom: 999 })], ["schemaFingerprint true → false", rec({ ...base.optIns, schemaFingerprint: false })]]) {
    assert.equal(ratchetProblems(base, head, TODAY).length, 1, `${what} fails`);
    const key = what.split(" ")[0];
    assert.deepEqual(ratchetProblems(base, { ...head, exceptions: [ex(`optIns.${key}`, "2027-03-01")] }, TODAY), [], `${what} passes with an exception`);
  }
  assert.equal(ratchetProblems(base, rec(null, [ex("optIns.controlFiles", "2027-03-01")]), TODAY).length, 1, "deleting optIns fails, exception or not");
  assert.equal(ratchetProblems(base, null, TODAY).length, 1, "deleting .playbook.json fails");
});

test("guard:opt-in: .playbook.json holds only known keys, typed opt-ins and short opt-in exceptions", () => {
  assert.ok(existsSync(P), ".playbook.json is the playbook record: restore it (git checkout -- .playbook.json)");
  assert.deepEqual(optInProblems(JSON.parse(readFileSync(P, "utf8"))), []);
  const off = Object.keys(JSON.parse(readFileSync(P, "utf8")).optIns ?? {});
  if (!off.length) console.log("guard:opt-in: no opt-ins set yet; the new guards stay off (see the changelog's After upgrading)");
});

test("guard:opt-in: opt-ins only go up against the pull request's base", () => {
  const base = process.env.PLAYBOOK_BASE;
  if (!base) { console.log("guard:opt-in: no PLAYBOOK_BASE (a local run): the ratchet runs in CI against the pull request's base"); return; }
  let before = null;
  try { before = JSON.parse(execFileSync("git", ["show", `${base}:.playbook.json`], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); } catch { before = null; }
  const after = existsSync(P) ? JSON.parse(readFileSync(P, "utf8")) : null;
  assert.deepEqual(ratchetProblems(before, after), []);
});
