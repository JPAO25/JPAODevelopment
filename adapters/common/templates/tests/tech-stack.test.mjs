// guard:tech-stack (playbook: core/security/supply-chain.md; ADR-0004 rule 5). Every technology in
// docs/architecture/tech-stack.md has a ring, a review date and an exit cost. An empty table, a missing cell, an unknown
// ring or a date that can't be read fails; a date that has passed only warns. It waits for optIns.techStack.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { reviewDate, withoutComments } from "../scripts/review-dates.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), PAGE = "docs/architecture/tech-stack.md";
export const COLUMNS = ["What it's for", "Licence", "Maintained by", "Decided in", "Ring", "Review by", "Exit cost"], RINGS = ["Adopt", "Trial", "Hold"];

// The page's table, its first column named Package: { problems, warnings }.
export function techStackProblems(page, today) {
  const lines = withoutComments(page).split("\n"), problems = [], warnings = [];
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
  const start = lines.findIndex((l) => /^\s*\|\s*Package\s*\|/.test(l));
  if (start < 0) return { problems: [`${PAGE}: no table whose first column is Package`], warnings };
  const head = cells(lines[start]), missing = COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { problems: [`${PAGE}: the table has no column ${missing.map((c) => `"${c}"`).join(", ")}`], warnings };
  const rows = [];
  for (const l of lines.slice(start + 1)) { if (!l.trim().startsWith("|")) break; if (!/^\s*\|[\s:|-]+$/.test(l)) rows.push(cells(l)); }
  if (!rows.length) return { problems: [`${PAGE}: the table is empty. List each package, platform and runtime the project depends on`], warnings };
  for (const r of rows) {
    const name = r[0] || "a row with no name", at = (c) => r[head.indexOf(c)] ?? "";
    if (!r[0]) problems.push(`${PAGE}: a row has no name`);
    for (const c of COLUMNS) if (!at(c) || /^(?:…|\?|-|—|TBD)$|\{\{/.test(at(c))) problems.push(`${PAGE}: ${name} has no "${c}"`);
    if (at("Ring") && !RINGS.includes(at("Ring"))) problems.push(`${PAGE}: ${name}: Ring is ${RINGS.join(", ")}, not "${at("Ring")}"`);
    if (at("Review by") && !at("Review by").includes("{{")) {
      const d = reviewDate(at("Review by"), today);
      if (d.problem) problems.push(`${PAGE}: ${name}: ${d.problem}`); else if (d.warning) warnings.push(`${name} (${PAGE}): ${d.warning}`);
    }
  }
  return { problems, warnings };
}

test("the tech-stack checker catches an empty table, a missing cell, an unknown ring and a bad date", () => {
  const T = "2027-01-10", head = "| Package | What it's for | Licence | Maintained by | Decided in | Ring | Review by | Exit cost |\n|---|---|---|---|---|---|---|---|\n";
  const row = (o = {}) => { const r = { p: "x", w: "w", l: "MIT", m: "m", d: "ADR-0001", ring: "Adopt", by: "2027-12-01", e: "a day", ...o }; return `| ${Object.values(r).join(" | ")} |\n`; };
  const of = (body) => techStackProblems(`# Tech stack\n\n${body}\nAfter.\n`, T);
  assert.deepEqual(of(head + row()), { problems: [], warnings: [] });
  assert.match(of(head).problems[0], /is empty/);
  assert.match(of("No table.").problems[0], /no table/);
  assert.match(of("| Package | Licence |\n|---|---|\n| x | MIT |").problems[0], /no column/, "the table from before this guard");
  for (const k of ["w", "l", "m", "d", "ring", "by", "e"]) assert.equal(of(head + row() + row({ [k]: "" })).problems.length, 1, `no ${k}`);
  assert.equal(of(head + row({ e: "…" })).problems.length, 1, "a placeholder isn't an answer");
  assert.match(of(head + row({ ring: "Assess" })).problems[0], /Ring is Adopt, Trial, Hold/);
  assert.match(of(head + row({ by: "soon" })).problems[0], /YYYY-MM-DD/);
  assert.deepEqual(of(head + row({ by: "none: a public standard" })), { problems: [], warnings: [] });
  const old = of(head + row({ by: "2027-01-01" }));
  assert.deepEqual(old.problems, [], "a passed date never fails");
  assert.match(old.warnings[0], /passed/);
});

test("guard:tech-stack: every technology has a ring, a review date and an exit cost", () => {
  const P = join(ROOT, ".playbook.json"), on = existsSync(P) && JSON.parse(readFileSync(P, "utf8")).optIns?.techStack === true;
  if (!on) { console.log("- guard:tech-stack is off: optIns.techStack isn't set"); return; }
  assert.ok(existsSync(join(ROOT, PAGE)), `${PAGE} is missing (start it with node scripts/playbook-drift.mjs --playbook <dir> --seed ${PAGE})`);
  const { problems, warnings } = techStackProblems(readFileSync(join(ROOT, PAGE), "utf8"));
  for (const w of warnings) console.log(`- guard:tech-stack warning: ${w}`);
  assert.deepEqual(problems, []);
});
