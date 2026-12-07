// Engineering guard (playbook: core/engineering/). Names, logging in shipped code, configuration parity, the debt
// register and the page-size budget. Settings are in tests/playbook.config.mjs (engineering); each has a default, so
// a project that predates them still gets the check.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const E = {
  nameFolders: ["src", "scripts", "tests", "docs", "config"],
  nameAllow: ["README.md"],
  migrationsDir: "db/migrations",
  clientCode: ["src"],
  environments: "config/environments.json",
  techDebt: "docs/tech-debt.md",
  firstPage: "index.html",
  pageBudgetKB: 150,
  ...(C.engineering ?? {}),
};

function walk(dir) {
  const out = [], abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs)) {
    if (name.startsWith(".") || name === "node_modules") continue;
    const p = join(abs, name);
    if (statSync(p).isDirectory()) out.push(...walk(relative(ROOT, p)));
    else out.push(relative(ROOT, p));
  }
  return out;
}

// core/engineering/coding-and-naming.md: lowercase words joined by hyphens; an ID prefix (REQ-012-, ADR-0007-) is fine.
export const goodName = (name) => /^([A-Z]+-\d+-)?[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+)+$/.test(name) || /^\d{4}-[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(name);
export const goodMigration = (name) => /^\d{3}_[a-z0-9]+(_[a-z0-9]+)*\.sql$/.test(name);

// core/engineering/technical-debt.md: each row "| TD-nn | debt | cost | fix | owner | review by |".
export function debtProblems(md, today = new Date().toISOString().slice(0, 10)) {
  const problems = [];
  for (const line of md.split("\n")) {
    if (!/^\|\s*TD-\d+\s*\|/.test(line)) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    const [id, , , , owner, review] = cells;
    if (cells.length < 6) { problems.push(`${id}: needs six columns (ID, debt, cost of keeping it, fix, owner, review by)`); continue; }
    if (!owner) problems.push(`${id}: no owner`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(review)) problems.push(`${id}: review by is a date, YYYY-MM-DD`);
    else if (review < today) problems.push(`${id}: review was due ${review}; fix it, re-date it with a reason, or record an exception`);
  }
  return problems;
}

test("guard:names: file names are lowercase words joined by hyphens (core/engineering/coding-and-naming.md)", () => {
  const bad = E.nameFolders.flatMap(walk).filter((p) => !p.split("/").every((part, i, all) => (i < all.length - 1 ? goodName(part + ".d") : goodName(part) || E.nameAllow.includes(part))));
  assert.deepEqual(bad, [], "rename these, or add the file name to engineering.nameAllow with a reason");
});

test("migrations are a three-digit number, an underscore, and words joined by underscores", () => {
  const bad = walk(E.migrationsDir).map((p) => p.split("/").pop()).filter((n) => n.endsWith(".sql") && !goodMigration(n));
  assert.deepEqual(bad, []);
});

test("guard:console: shipped client code doesn't write to the browser console (core/engineering/logging.md, rule 5)", () => {
  const bad = E.clientCode.flatMap(walk).filter((p) => /\.(m?js|html)$/.test(p) && /\bconsole\.(log|debug|info|warn|error|trace)\s*\(/.test(readFileSync(join(ROOT, p), "utf8")));
  assert.deepEqual(bad, [], "send errors to the project's error signal, or remove the call");
});

test("guard:config-parity: every environment has the same configuration keys (core/engineering/configuration.md, rule 2)", { skip: !existsSync(join(ROOT, E.environments)) }, () => {
  const envs = JSON.parse(readFileSync(join(ROOT, E.environments), "utf8"));
  const keys = Object.fromEntries(Object.entries(envs).map(([k, v]) => [k, Object.keys(v).sort().join(",")]));
  assert.equal(new Set(Object.values(keys)).size, 1, `environments differ in their keys: ${JSON.stringify(keys)}`);
});

test("guard:debt-register: every row of the debt register has an owner and a review date that hasn't passed", { skip: !existsSync(join(ROOT, E.techDebt)) }, () => {
  assert.deepEqual(debtProblems(readFileSync(join(ROOT, E.techDebt), "utf8")), []);
});

test("guard:page-budget: the first page stays within its size budget (core/engineering/performance.md)", { skip: !existsSync(join(ROOT, E.firstPage)) }, () => {
  const kb = statSync(join(ROOT, E.firstPage)).size / 1024;
  assert.ok(kb <= E.pageBudgetKB, `${E.firstPage} is ${kb.toFixed(1)} KB, over the ${E.pageBudgetKB} KB budget: make it smaller, or raise engineering.pageBudgetKB with a reason the owner accepts`);
});

test("the engineering checkers themselves catch what they should", () => {
  for (const ok of ["validate-data.mjs", "playbook.config.mjs", "REQ-012-date-search.md", "0001-security-baseline.md", "README.md".toLowerCase()]) assert.ok(goodName(ok), ok);
  for (const bad of ["ValidateData.mjs", "my_file.js", "Notes.md", "space name.md"]) assert.ok(!goodName(bad), bad);
  assert.ok(goodMigration("012_event_counts.sql") && !goodMigration("12-events.sql"));
  assert.deepEqual(debtProblems("| TD-1 | x | y | z | owner | 2999-01-01 |"), []);
  assert.equal(debtProblems("| TD-2 | x | y | z |  | 2999-01-01 |").length, 1, "no owner fails");
  assert.equal(debtProblems("| TD-3 | x | y | z | owner | 2000-01-01 |").length, 1, "a past review date fails");
});
