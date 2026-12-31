#!/usr/bin/env node
// guard:risk-register (playbook: security baseline rules 23 and 24; ADR-0001 rule 9, D7 and D8).
//
// An open Critical or High in docs/security/risk-register.md blocks Release, and the gate fails closed:
//   - a Critical or High passes only as *Fixed* or *Fixed (verified)*, or a High *Accepted* with an expiry no later
//     than 30 days after its Date and not yet passed (a Critical is never accepted);
//   - a Critical or High row whose status or dates can't be read fails, and so does any row whose severity can't be
//     read, and any row dated after the run;
//   - a row is an example, and ignored, only if it's byte for byte one of scripts/risk-template-rows.json;
//   - Medium, Low and Info rows don't stop it.
//
//   node scripts/risk-gate.mjs --release <file> [--rollback]   Release's pick job, on origin/main's register. With
//       --rollback (D8 (a): owner-only, a commit released before, checked by the workflow), an open High is allowed
//       and recorded; a Critical still blocks.
//   In the check (tests/risk-register.test.mjs) the same reading only warns.
import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_ROWS = new Set(JSON.parse(readFileSync(join(HERE, "risk-template-rows.json"), "utf8")).rows);
const SEVERITIES = ["Critical", "High", "Medium", "Low", "Info"];
const STATUSES = ["Open", "Fixed", "Fixed (verified)", "Mitigated", "Accepted", "Verify"];
const day = (d) => Date.parse(`${d}T00:00:00Z`);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(day(d)) && new Date(day(d)).toISOString().slice(0, 10) === d;
const plain = (c) => c.replace(/\*\*|__/g, "").trim();
// A table line's cells: split on unescaped pipes only (GitHub renders "\|" as text), one edge pipe each side.
const cells = (line) => line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());
const isTable = (l) => /^\s*\|/.test(l);
const DELIM = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

// What ends a table with no blank line: a heading, a comment, a quote, a code block, a list or a rule.
const NEW_BLOCK = /^(?:#{1,6}(?:[ \t]|$)|<!--|>|```|~~~|[-*+][ \t]|([-*_])[ \t]*(?:\1[ \t]*){2,}$)/;
// The marks a list or a quote puts before a line, and the start of HTML after them.
const LEAD = /^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])+/;
// A tag named as code in a cell is only text.
const CODE = /(?<![`\\])`[^`|]+`(?!`)/g;
const HTML = /^<(?:[a-z][a-z\d-]*(?:[\s/>]|$)|[/!?])/i, HTML_TABLE = /<\/?(?:table|t[rhd]|thead|tbody|tfoot)(?:[\s/>]|$)/i;
// Where the section that starts at line "start" ends: at the next "#" or "##" heading, as the page shows it. A "#" line inside
// a code block or a comment is none. -1 when that can't be told for sure.
function sectionEnd(lines, start) {
  let fence = "", comment = false;
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (comment) { comment = !l.includes("-->"); continue; }
    if (fence) { const f = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(l)?.[1]; if (f && f[0] === fence[0] && f.length >= fence.length) fence = ""; continue; }
    if (/^#{1,2}(?:[ \t]|$)/.test(l)) return i;
    fence = /^(`{3,}(?![^]*`)|~{3,})/.exec(l)?.[1] ?? "";
    if (fence) continue;
    if (l.startsWith("<!--")) { comment = !l.includes("-->"); continue; }
    const rest = l.replace(LEAD, "");
    if (/^(?:`{3}|~{3})/.test(rest) || HTML_TABLE.test(isTable(l) ? l.replace(CODE, "") : l) || (HTML.test(rest) && !(rest.startsWith("<!--") && rest.trimEnd().endsWith("-->")))) return -1;
  }
  return comment ? -1 : lines.length;
}

// The one table under the one "## <title>" heading: { names, lines: [{ line, cells }] }, or { error } when it can't be read
// as one table. The section runs to the next "#" or "##" heading, and holds exactly one table: a header, its delimiter
// row, then rows with no break. Anything else fails closed. columns: { key: [the names its header may have] }.
function readTable(text, title, thing, columns, hint = "") {
  const lines = text.replace(/^\ufeff/, "").split(/\r\n?|\n/), T = new RegExp(`^ {0,3}#{1,6}[ \\t]+${title}[ \\t]*#*[ \\t]*$`, "i"), U = new RegExp(`^\\s*${title}\\s*$`, "i");
  const heads = lines.map((l, i) => (T.test(l) || (U.test(l) && /^\s*(=+|-+)\s*$/.test(lines[i + 1] ?? "")) ? i : -1)).filter((i) => i >= 0);
  if (!heads.length || !new RegExp(`^##[ \\t]+${title}[ \\t]*$`).test(lines[heads[0]])) return { error: `no "## ${title}" section` };
  if (heads.length > 1) return { error: `"${title}" is a heading ${heads.length} times: keep one ${thing}` };
  const start = heads[0], end = sectionEnd(lines, start);
  if (end < 0) return { error: `HTML, or a code block or comment that doesn't start its line, in the ${thing}'s section: where the section ends can't be told. Move it out, or write it from the start of the line` };
  const section = lines.slice(start + 1, end);
  const head = section.findIndex(isTable);
  if (head < 0) return { error: `no table under ## ${title}` };
  if (!DELIM.test(section[head + 1] ?? "")) return { error: `the ${thing}'s header isn't followed by its |---| row` };
  let last = head + 1;
  while (last + 1 < section.length && isTable(section[last + 1])) last++;
  if (section.slice(last + 1).some(isTable)) return { error: `a table line after a break in the ${thing} (a blank line, a comment or a second table): keep one unbroken table` };
  // A row or a table needs no leading pipe, and a table can sit in a quote: GitHub shows them all, so none may hide here.
  const PIPE = /(?<!\\)\|/;
  for (let i = last + 1; /[^ \t]/.test(section[i] ?? ""); i++) if (PIPE.test(section[i]) || !NEW_BLOCK.test(section[i])) return { error: `a row of the ${thing} has no leading |: give every row one, and leave a blank line before any text` };
  if (section.some((l, i) => i !== head + 1 && /:|(?<!\\)\|/.test(l + (PIPE.test(section[i - 1] ?? "") ? "|" : "")) && DELIM.test(l.replace(LEAD, "")))) return { error: `a second table in the ${thing}: keep one unbroken table` };
  const cols = cells(section[head]).map((c) => plain(c).toLowerCase());
  const dup = cols.filter((c, i) => c && cols.indexOf(c) !== i);
  if (dup.length) return { error: `the ${thing}'s table has the column ${dup[0]} twice` };
  const ix = Object.entries(columns).map(([k, names]) => { const f = cols.filter((c) => names.includes(c)); return [k, f.length === 1 ? cols.indexOf(f[0]) : -1]; });
  const missing = ix.filter(([, i]) => i < 0).map(([k]) => k);
  if (missing.length) return { error: `the ${thing}'s table has no single ${missing.join(", ")} column${hint}` };
  return { rows: section.slice(head + 2, last + 1).map((line) => {
    const c = cells(line), row = { line, ...Object.fromEntries(ix.map(([k, i]) => [k, plain(c[i] ?? (k === "id" ? "?" : ""))])) };
    if (c.length !== cols.length) row.bad = `it has ${c.length} cells, the header ${cols.length}`;
    return row;
  }) };
}

// The register's rows: [{ line, id, sev, status, date, expires, bad? }], or { error }.
export function readRegister(text) {
  return readTable(text, "Register", "register", { id: ["id"], sev: ["sev.", "sev", "severity"], status: ["status"], date: ["date"], expires: ["expires"] }, " (a register from before v2.0 needs the Due and Expires columns)");
}

// Release toggles as dated items, from docs/flags.md (guard:dated; the playbook's configuration standard, rule 8):
// { what, due }, or { what, bad } for one with no owner or no date. The file has one table under "## Toggles".
export const FLAGS_FILE = "docs/flags.md";
export function toggles(text) {
  const r = readTable(text, "Toggles", "list of toggles", { toggle: ["toggle"], owner: ["owner"], expires: ["expires"] });
  if (r.error) return [{ what: FLAGS_FILE, bad: r.error }];
  return r.rows.map((row) => {
    const what = `the release toggle ${row.toggle || "with no name"}`;
    if (row.bad) return { what, bad: row.bad };
    if (!/[\p{L}\p{N}]/u.test(row.owner)) return { what, bad: "it has no owner" };
    if (!isDate(row.expires)) return { what, bad: `its expiry "${row.expires}" isn't a date (owner: ${row.owner})` };
    return { what: `${what} (owner: ${row.owner}; remove it, or the owner approves a new date) expires`, due: row.expires };
  });
}

// { blocking: [{ id, sev, why }], unreadable: [...] }. today: the run's date (YYYY-MM-DD).
export function assess(text, today) {
  const r = readRegister(text);
  if (r.error) return { blocking: [], unreadable: [{ id: "-", sev: "?", why: r.error }] };
  const blocking = [], unreadable = [];
  for (const row of r.rows) {
    if (TEMPLATE_ROWS.has(row.line.replace(/\s+$/, ""))) continue;
    const f = (why) => ({ id: row.id, sev: row.sev, why });
    if (row.bad) { unreadable.push(f(row.bad)); continue; }
    if (!SEVERITIES.includes(row.sev)) { unreadable.push(f(`severity "${row.sev}" isn't one of ${SEVERITIES.join(", ")}`)); continue; }
    if (isDate(row.date) && row.date > today) { unreadable.push(f(`its Date ${row.date} is after today`)); continue; }
    if (row.sev !== "Critical" && row.sev !== "High") continue;
    if (!STATUSES.includes(row.status)) { unreadable.push(f(`status "${row.status}" isn't one of ${STATUSES.join(", ")}`)); continue; }
    if (!isDate(row.date)) { unreadable.push(f(`its Date "${row.date}" isn't a date`)); continue; }
    if (row.status === "Fixed" || row.status === "Fixed (verified)") continue;
    if (row.status !== "Accepted") { blocking.push(f(`${row.status}: a ${row.sev} must be fixed${row.sev === "High" ? " or accepted" : ""} before Release`)); continue; }
    if (row.sev === "Critical") { blocking.push(f("a Critical is never accepted (baseline rule 24)")); continue; }
    if (!isDate(row.expires)) { unreadable.push(f(`its Expires "${row.expires}" isn't a date`)); continue; }
    if ((day(row.expires) - day(row.date)) / 86400000 > 30) blocking.push(f(`accepted for more than 30 days (${row.date} to ${row.expires}; baseline rule 24)`));
    else if (row.expires < today) blocking.push(f(`its acceptance expired on ${row.expires}: fix it or accept it again with a fresh reason`));
  }
  return { blocking, unreadable };
}

// Accepted risks as dated items (guard:dated; ADR-0001 rule 12): { what, due } or { what, bad } for one that can't be
// read. scripts/ops-check.mjs fails Health and Release after the date, for a Medium or Low too; the gate above stops a
// Release for a High whatever the commit.
export function acceptances(text) {
  const r = readRegister(text);
  if (r.error) return [{ what: "the risk register", bad: r.error }];
  return r.rows.filter((row) => !TEMPLATE_ROWS.has(row.line.replace(/\s+$/, "")) && (row.bad || row.status === "Accepted" || !STATUSES.includes(row.status))).map((row) => {
    if (row.bad) return { what: `risk register row ${row.id}`, bad: row.bad };
    if (row.status !== "Accepted") return { what: `risk register row ${row.id}`, bad: `status "${row.status}" isn't one of ${STATUSES.join(", ")}` };
    const what = `accepted risk ${row.id} (${row.sev}; ${row.sev === "Critical" ? "fix it: a Critical is never accepted" : "fix it, or the owner accepts it again with a fresh reason"}) expires`;
    return isDate(row.expires) ? { what, due: row.expires } : { what, bad: `"${row.expires}" isn't a date` };
  });
}

// Dated items as the check's warnings: from 14 days before the date, and after it.
export const acceptanceWarnings = (text, today) => datedWarnings(acceptances(text), today);
export function datedWarnings(items, today, days = 14) {
  return items.flatMap((it) => {
    if (it.bad) return [`${it.what}: ${it.bad}`];
    const left = Math.round((day(it.due) - day(today)) / 86400000);
    return left > days ? [] : [`${it.what} on ${it.due} (${left < 0 ? `${-left} days ago` : `in ${left} days`})`];
  });
}

// The gate's verdict. rollback: D8 (a), already checked to be the owner's run of a commit released before.
export function gate(text, today, { rollback = false } = {}) {
  const { blocking, unreadable } = assess(text, today);
  const allowed = rollback ? blocking.filter((b) => b.sev === "High") : [];
  return { problems: [...unreadable, ...blocking.filter((b) => !allowed.includes(b))].map((b) => `${b.id} (${b.sev}): ${b.why}`), allowed: allowed.map((b) => `${b.id} (High): ${b.why}`) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--release");
  if (i < 0 || !process.argv[i + 1]) { console.error("Usage: node scripts/risk-gate.mjs --release <register file> [--rollback]"); process.exit(1); }
  const file = process.argv[i + 1], today = new Date().toISOString().slice(0, 10);
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const r = text ? gate(text, today, { rollback: process.argv.includes("--rollback") }) : { problems: [`${file} is missing: the register can't be read`], allowed: [] };
  for (const p of r.problems) console.log(`Blocks Release: ${p}`);
  for (const a of r.allowed) console.log(`Allowed for this rollback (recorded): ${a}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, ["### Risk register", ...(r.problems.length ? r.problems.map((p) => `- **Blocks:** ${p}`) : ["- No open Critical or High."]), ...r.allowed.map((a) => `- **Rollback past an open High (recorded):** ${a}`), ""].join("\n"));
  if (process.env.GITHUB_OUTPUT && r.allowed.length) appendFileSync(process.env.GITHUB_OUTPUT, `skipped=${r.allowed.map((a) => a.split(":")[0]).join(", ")}\n`);
  process.exit(r.problems.length ? 1 : 0);
}
