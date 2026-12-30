// Review dates of decisions and technologies (playbook: ADR-0004 rules 4 and 5). A date that has passed, or comes within
// 14 days, warns and never fails anything; one that can't be read, or "none" with no reason, fails the check.
// Used by tests/playbook.test.mjs (guard:dated) and tests/tech-stack.test.mjs (guard:tech-stack). To list what's due:
//
//   node scripts/review-dates.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WARN_DAYS = 14, day = (d) => Date.parse(`${d}T00:00:00Z`);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(day(d)) && new Date(day(d)).toISOString().slice(0, 10) === d;

// A page's text without its comments, one that never closes included.
export const withoutComments = (page) => page.split("<!--").map((part, i) => (i === 0 ? part : part.includes("-->") ? part.slice(part.indexOf("-->") + 3) : "")).join("");

// One "Review by" value: {}, { warning } or { problem }.
export function reviewDate(text, today = new Date().toISOString().slice(0, 10)) {
  const v = text.trim();
  if (/^none\b/i.test(v)) return /^none\s*[:(,]\s*[^\s).]/i.test(v) && !v.includes("{{") ? {} : { problem: 'Review by "none" needs its reason: "none: <why it never needs one>"' };
  const d = v.slice(0, 10);
  if (!isDate(d) || /^[\w-]/.test(v.slice(10))) return { problem: `Review by is a date, YYYY-MM-DD, or "none: <reason>", not "${v.slice(0, 40)}"` };
  const left = Math.round((day(d) - day(today)) / 86400000);
  return left < 0 ? { warning: `its review date, ${d}, has passed: review it, then set the next one` } : left <= WARN_DAYS ? { warning: `its review is due on ${d}, in ${left} days` } : {};
}

// ADRs in force: accepted or built, and not yet replaced. adrs: [{ file, text }]. One with no "Review by" line is from
// before the template had it; so is one with no "Revisit when", whose own wording for the date only warns.
export function adrReviews(adrs, today) {
  const problems = [], warnings = [];
  for (const { file, text } of adrs) {
    const status = (/^\*\*Status:\*\*\s*(.*)$/m.exec(text) ?? [])[1] ?? "", by = /^\*\*Review by:\*\*(.*)$/m.exec(text);
    if (!by || !/^(?:Accepted|Implemented|Verified|Complete|Deprecated)/.test(status)) continue;
    const r = reviewDate(by[1], today);
    if (r.problem) (/^\*\*Revisit when:\*\*/m.test(text) ? problems : warnings).push(`${file}: ${r.problem}`); else if (r.warning) warnings.push(`${file}: ${r.warning}`);
  }
  return { problems, warnings };
}
export function readAdrs(root) {
  const d = join(root, "docs/adr");
  return existsSync(d) ? readdirSync(d).filter((f) => /^\d.*\.md$/.test(f)).sort().map((f) => ({ file: `docs/adr/${f}`, text: readFileSync(join(d, f), "utf8") })) : [];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), ".."), { problems, warnings } = adrReviews(readAdrs(root)), page = join(root, "docs/architecture/tech-stack.md");
  const lines = [...problems, ...warnings];
  if (existsSync(page)) {
    const rows = readFileSync(page, "utf8").split("\n").filter((l) => /^\s*\|/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
    const at = rows[0]?.indexOf("Review by") ?? -1;
    if (at > 0) for (const r of rows.slice(2)) { const d = reviewDate(r[at] ?? ""); if (d.problem || d.warning) lines.push(`${r[0]}: ${d.problem ?? d.warning}`); }
  }
  console.log(lines.length ? lines.map((l) => `- ${l}`).join("\n") : "No decision or technology is due for review.");
}
