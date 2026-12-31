// guard:tech-stack (playbook: core/security/supply-chain.md; ADR-0004 rule 5). Every technology in
// docs/architecture/tech-stack.md has a ring, a review date and an exit cost. An empty table, a missing cell, an unknown
// ring or a date that can't be read fails; a date that has passed only warns. It waits for optIns.techStack.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { reviewDate } from "../scripts/review-dates.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), PAGE = "docs/architecture/tech-stack.md";
export const COLUMNS = ["What it's for", "Licence", "Maintained by", "Decided in", "Ring", "Review by", "Exit cost"], RINGS = ["Adopt", "Trial", "Hold"];

// What could hide a row from this guard, or from a reader: a comment that isn't on its own lines, never closes or holds
// a table row, and a table line that doesn't start with |, which the page still shows as a row.
function hiddenRows(page) {
  const out = [], start = /^[ \t]*\|[ \t]*Package[ \t]*\|/, lines = page.split("\n");
  for (let i = page.indexOf("<!--"); i >= 0; i = page.indexOf("<!--", i + 4)) {
    const end = page.indexOf("-->", i + 4), at = `${PAGE}:${page.slice(0, i).split("\n").length}`;
    if (page.slice(page.lastIndexOf("\n", i - 1) + 1, i).trim()) out.push(`${at}: a comment starts on its own line, and "<!--" isn't written anywhere else`);
    else if (end < 0) out.push(`${at}: a comment never closes, which hides the rest of the page`);
    else if (/(?:^|\n)[ \t]*\|/.test(page.slice(i + 4, end))) out.push(`${at}: a comment holds a table row. Delete the row instead`);
  }
  for (const [i, l] of lines.entries()) if (start.test(l)) for (let j = i + 1; j < lines.length && /[^ \t]/.test(lines[j]); j++) if (!lines[j].trim().startsWith("|")) out.push(`${PAGE}:${j + 1}: a line in the table doesn't start with |. Start it so, or leave an empty line after the table`);
  return out;
}
// Every table whose first column is Package: { problems, warnings }.
export function techStackProblems(page, today) {
  const lines = page.split(/\r?\n/), problems = hiddenRows(lines.join("\n")), warnings = [];
  if (problems.length) return { problems, warnings };
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
  const starts = lines.flatMap((l, i) => /^\s*\|\s*Package\s*\|/.test(l) ? [i] : []);
  if (!starts.length) return { problems: [`${PAGE}: no table whose first column is Package`], warnings };
  for (const start of starts) { const t = tableProblems(lines, start, cells, today); problems.push(...t.problems); warnings.push(...t.warnings); }
  return { problems, warnings };
}
function tableProblems(lines, start, cells, today) {
  const problems = [], warnings = [], head = cells(lines[start]), missing = COLUMNS.filter((c) => !head.includes(c));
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
  assert.match(of("| Package | Licence |\n|---|---|\n| x | MIT |\n").problems[0], /no column/, "the table from before this guard");
  for (const k of ["w", "l", "m", "d", "ring", "by", "e"]) assert.equal(of(head + row() + row({ [k]: "" })).problems.length, 1, `no ${k}`);
  assert.equal(of(head + row({ e: "…" })).problems.length, 1, "a placeholder isn't an answer");
  assert.match(of(head + row({ ring: "Assess" })).problems[0], /Ring is Adopt, Trial, Hold/);
  assert.match(of(head + row({ by: "soon" })).problems[0], /YYYY-MM-DD/);
  assert.deepEqual(of(head + row({ by: "none: a public standard" })), { problems: [], warnings: [] });
  const old = of(head + row({ by: "2027-01-01" }));
  assert.deepEqual(old.problems, [], "a passed date never fails");
  // Nothing on the page may hide a row that a reader still sees.
  const bad = row({ p: "hidden", ring: "Assess" });
  assert.match(of(head + row({ e: "strip `<!--`" }) + bad).problems[0], /its own line/, "an open comment in a cell");
  assert.match(of(head + row({ e: "`<!--`" }) + bad + row({ e: "`-->`" })).problems[0], /its own line/);
  assert.match(of(`\`\`\`\n<!--\n\`\`\`\n\n${head}${bad}\n-->\n\n${head}${row()}`).problems[0], /holds a table row/, "a comment's marks inside a code block");
  assert.match(of(`<!--\n${head}${row()}`).problems[0], /never closes/);
  assert.match(of(`<!-- ${head}${row()} -->`).problems[0], /holds a table row/, "a table only a comment holds");
  assert.match(of(head + row() + bad.slice(2)).problems[0], /doesn't start with \|/, "a row without its first |");
  assert.match(of(head + row() + "\u00a0\n" + bad).problems[0], /doesn't start with \|/, "a line that only looks empty");
  assert.match(of(`${head}${row()}\n${head}${bad}`).problems[0], /Ring is/, "a second table");
  assert.deepEqual(of(`<!-- Ring: Adopt | Trial | Hold. -->\n\n${head}${row()}`.replaceAll("\n", "\r\n")), { problems: [], warnings: [] }, "an ordinary comment, and Windows line ends");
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
