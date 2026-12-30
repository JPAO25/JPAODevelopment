// The playbook record (.playbook.json): which playbook version this repo follows, its profile, adapters and
// exceptions, and that AGENTS.md says the same.
// Drift itself is the consistency sweep's job (node scripts/playbook-drift.mjs --playbook <stack adapter dir>).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { adrReviews, readAdrs, reviewDate } from "../scripts/review-dates.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const P = join(ROOT, ".playbook.json");

test(".playbook.json records a version and every adopted file", { skip: !existsSync(P) }, () => {
  const m = JSON.parse(readFileSync(P, "utf8"));
  assert.match(m.playbook, /^\d+\.\d+\.\d+$/, "playbook is major.minor.patch");
  assert.ok(m.files && Object.keys(m.files).length > 0, "files are listed");
  for (const [dest, f] of Object.entries(m.files)) {
    assert.ok(["sync", "seed"].includes(f.mode), `${dest}: mode is sync or seed`);
    assert.match(f.base, /^[0-9a-f]{64}$/, `${dest}: base is a sha256`);
  }
});

test(".playbook.json names the project's profile and adapters (playbook v2 and later)", { skip: !existsSync(P) }, () => {
  const m = JSON.parse(readFileSync(P, "utf8"));
  if (Number(m.playbook.split(".")[0]) < 2) return;
  const fix = "run node scripts/playbook-drift.mjs --playbook <stack adapter dir> --apply once more: it records them";
  assert.ok(["lightweight", "standard", "advanced"].includes(m.profile), `profile is lightweight, standard or advanced (${fix})`);
  for (const k of ["stack", "ci", "ai"]) assert.match(m.adapters?.[k] ?? "", /^[a-z0-9-]+$/, `adapters.${k} is named (${fix})`);
});

// Exceptions to a playbook rule live in .playbook.json, each with an owner, a reason and an expiry (core/process/
// playbook-versions.md, "Project exceptions"). An expired one fails here until it's renewed with a new reason or removed.
export function exceptionProblems(list, today = new Date().toISOString().slice(0, 10)) {
  const problems = [];
  if (list === undefined) return problems;
  if (!Array.isArray(list)) return ["exceptions is a list"];
  const ids = new Set();
  for (const [i, e] of list.entries()) {
    const at = `exceptions[${i}]${e?.id ? ` (${e.id})` : ""}`;
    for (const k of ["id", "rule", "owner", "reason", "expires"]) if (typeof e?.[k] !== "string" || !e[k].trim()) problems.push(`${at}: ${k} is missing`);
    if (e?.id && ids.has(e.id)) problems.push(`${at}: id is used twice`); else if (e?.id) ids.add(e.id);
    if (typeof e?.expires === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(e.expires)) problems.push(`${at}: expires is a date, YYYY-MM-DD`);
    else if (typeof e?.expires === "string" && e.expires < today) problems.push(`${at}: expired on ${e.expires}; renew it with a new reason and date, or remove it and follow the rule`);
  }
  return problems;
}

test("guard:exceptions: every exception to a playbook rule has an owner, a reason and an expiry that hasn't passed", { skip: !existsSync(P) }, () => {
  assert.deepEqual(exceptionProblems(JSON.parse(readFileSync(P, "utf8")).exceptions), []);
});

// An exception coming up on its expiry warns from 14 days ahead (ADR-0001 rule 12); its failure after expiry is above.
export function exceptionWarnings(list, today = new Date().toISOString().slice(0, 10)) {
  const day = (d) => Date.parse(`${d}T00:00:00Z`);
  return (Array.isArray(list) ? list : []).filter((e) => typeof e?.expires === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.expires))
    .map((e) => ({ e, left: Math.round((day(e.expires) - day(today)) / 86400000) })).filter(({ left }) => left >= 0 && left <= 14)
    .map(({ e, left }) => `exception ${e.id} (${e.rule}) expires on ${e.expires}, in ${left} days: renew it with a new reason, or follow the rule`);
}

test("guard:dated: an exception expiring within 14 days warns (this stack has no Health or Release, so dated guards only warn)", () => {
  const ok = { id: "EX-1", rule: "r", owner: "o", reason: "r" };
  assert.equal(exceptionWarnings([{ ...ok, expires: "2027-01-11" }], "2027-01-10").length, 1, "tomorrow warns");
  assert.deepEqual(exceptionWarnings([{ ...ok, expires: "2027-03-01" }], "2027-01-10"), [], "later is quiet");
  assert.deepEqual(exceptionWarnings([{ ...ok, expires: "2027-01-09" }], "2027-01-10"), [], "expired is guard:exceptions' failure");
  if (existsSync(P)) for (const w of exceptionWarnings(JSON.parse(readFileSync(P, "utf8")).exceptions)) console.log(`- guard:dated warning: ${w}`);
});

// A decision in force has a review date, or "none" with a reason. A passed one warns here and is listed in the status
// report; it never fails the check, Health or Release (ADR-0004 rule 4). One that can't be read fails.
test("guard:dated: a decision's review date warns from 14 days before, and never fails once it can be read", () => {
  const T = "2027-01-10", adr = (status, by, when = "**Revisit when:** x\n") => adrReviews([{ file: "docs/adr/0002-x.md", text: `# ADR-0002: x\n\n**Status:** ${status}\n${when}${by === null ? "" : `**Review by:** ${by}\n`}` }], T);
  assert.deepEqual(adr("Accepted (2027-01-01)", "2027-06-01"), { problems: [], warnings: [] });
  for (const d of ["2027-01-09", "2020-01-01", "2027-01-10", "2027-01-24"]) { const r = adr("Implemented (merged 2027-01-01)", d); assert.deepEqual(r.problems, [], `${d} never fails`); assert.equal(r.warnings.length, 1, `${d} warns`); assert.match(r.warnings[0], /0002-x\.md/, "by name"); }
  assert.deepEqual(adr("Accepted", "2027-01-25").warnings, []);
  for (const d of ["", " ", "2027-02-30", "2027-1-1", "next year", "none", "none:", "none: {{why it never needs one}}", "2027-06-011", "YYYY-MM-DD"]) assert.equal(adr("Accepted", d).problems.length, 1, `"${d}" fails`);
  assert.deepEqual(reviewDate("none: a public standard", T), {});
  assert.deepEqual(reviewDate("2027-06-01 (after the season)", T), {});
  for (const s of ["Proposed", "Rejected (2027-01-01: too costly)", "Superseded by ADR-0003"]) assert.deepEqual(adr(s, "2020-01-01"), { problems: [], warnings: [] }, `${s} isn't in force`);
  assert.equal(adr("Deprecated (built 2026-01-01)", "2020-01-01").warnings.length, 1, "a deprecated one still is");
  assert.deepEqual(adr("Accepted", null), { problems: [], warnings: [] }, "one from before the template had the line");
  const own = adr("Accepted", "Q3", "");
  assert.deepEqual([own.problems.length, own.warnings.length], [0, 1], "a date line of the project's own, from before the template had one, only warns");
  const { problems, warnings } = adrReviews(readAdrs(ROOT));
  for (const w of warnings) console.log(`- guard:dated warning: ${w}`);
  assert.deepEqual(problems, []);
});

test("the exception checker itself catches what it should", () => {
  const ok = { id: "EX-1", rule: "security baseline 15", owner: "owner", reason: "r", expires: "2999-01-01" };
  assert.deepEqual(exceptionProblems([ok]), []);
  assert.equal(exceptionProblems([{ ...ok, expires: "2000-01-01" }]).length, 1, "an expired exception fails");
  assert.equal(exceptionProblems([{ ...ok, owner: "" }]).length, 1, "an exception with no owner fails");
  assert.equal(exceptionProblems([ok, ok]).length, 1, "a repeated id fails");
});

test("the Advanced profile has its team files: docs/team/raci.md and .github/CODEOWNERS", { skip: !existsSync(P) }, () => {
  if (JSON.parse(readFileSync(P, "utf8")).profile !== "advanced") return;
  for (const f of ["docs/team/raci.md", ".github/CODEOWNERS"]) assert.ok(existsSync(join(ROOT, f)), `${f} exists (copy it from docs/templates/ or the stack adapter's templates)`);
});

test("AGENTS.md names the playbook version .playbook.json records", { skip: !existsSync(P) || !existsSync(join(ROOT, "AGENTS.md")) }, () => {
  const v = JSON.parse(readFileSync(P, "utf8")).playbook;
  const said = /project playbook v(\d+\.\d+\.\d+)/.exec(readFileSync(join(ROOT, "AGENTS.md"), "utf8"))?.[1];
  assert.equal(said, v, "AGENTS.md and .playbook.json agree (an upgrade updates both)");
});
