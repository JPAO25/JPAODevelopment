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
const DELIM = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

// The register's rows: [{ line, id, sev, status, date, expires, bad? }], or { error } when it can't be read as one
// table. The section runs from the one "## Register" heading to the next "#" or "##" heading, and holds exactly one
// table: a header, its delimiter row, then rows with no break. Anything else fails closed.
export function readRegister(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const heads = lines.map((l, i) => (/^#{1,6}\s+Register\s*#*\s*$/i.test(l) || (/^\s*Register\s*$/i.test(l) && /^\s*(=+|-+)\s*$/.test(lines[i + 1] ?? "")) ? i : -1)).filter((i) => i >= 0);
  if (!heads.length || !/^##\s+Register\s*$/.test(lines[heads[0]])) return { error: 'no "## Register" section' };
  if (heads.length > 1) return { error: `"Register" is a heading ${heads.length} times: keep one register` };
  const start = heads[0], end = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
  const section = lines.slice(start + 1, end < 0 ? lines.length : end);
  const head = section.findIndex(isTable);
  if (head < 0) return { error: "no table under ## Register" };
  if (!DELIM.test(section[head + 1] ?? "")) return { error: "the register's header isn't followed by its |---| row" };
  let last = head + 1;
  while (last + 1 < section.length && isTable(section[last + 1])) last++;
  if (section.slice(last + 1).some(isTable)) return { error: "a table line after a break in the register (a blank line, a comment or a second table): keep one unbroken table" };
  const cols = cells(section[head]).map((c) => plain(c).toLowerCase());
  const dup = cols.filter((c, i) => c && cols.indexOf(c) !== i);
  if (dup.length) return { error: `the register's table has the column ${dup[0]} twice` };
  const col = (...names) => { const f = cols.filter((c) => names.includes(c)); return f.length === 1 ? cols.indexOf(f[0]) : -1; };
  const ix = { id: col("id"), sev: col("sev.", "sev", "severity"), status: col("status"), date: col("date"), expires: col("expires") };
  const missing = Object.entries(ix).filter(([, i]) => i < 0).map(([k]) => k);
  if (missing.length) return { error: `the register's table has no single ${missing.join(", ")} column (a register from before v2.0 needs the Due and Expires columns)` };
  const rows = [];
  for (const line of section.slice(head + 2, last + 1)) {
    const c = cells(line);
    const row = { line, id: c[ix.id] ?? "?", sev: plain(c[ix.sev] ?? ""), status: plain(c[ix.status] ?? ""), date: plain(c[ix.date] ?? ""), expires: plain(c[ix.expires] ?? "") };
    if (c.length !== cols.length) row.bad = `it has ${c.length} cells, the header ${cols.length}`;
    rows.push(row);
  }
  return { rows };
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

// The same, as the check's warnings: from 14 days before the date, and after it.
export function acceptanceWarnings(text, today, days = 14) {
  return acceptances(text).flatMap((it) => {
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
