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
const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

// The register's rows: [{ line, id, sev, status, date, expires }], or { error } when there's no table to read.
export function readRegister(text) {
  const lines = text.split("\n"), start = lines.findIndex((l) => /^##\s+Register\s*$/.test(l));
  if (start < 0) return { error: 'no "## Register" section' };
  const head = lines.findIndex((l, i) => i > start && l.trim().startsWith("|"));
  if (head < 0) return { error: "no table under ## Register" };
  const cols = cells(lines[head]).map((c) => plain(c).toLowerCase());
  const col = (...names) => cols.findIndex((c) => names.includes(c));
  const ix = { id: col("id"), sev: col("sev.", "sev", "severity"), status: col("status"), date: col("date"), expires: col("expires") };
  const missing = Object.entries(ix).filter(([, i]) => i < 0).map(([k]) => k);
  if (missing.length) return { error: `the register's table has no ${missing.join(", ")} column` };
  const rows = [];
  for (let i = head + 2; i < lines.length && lines[i].trim().startsWith("|"); i++) {
    const c = cells(lines[i]);
    rows.push({ line: lines[i], id: c[ix.id] ?? "?", sev: plain(c[ix.sev] ?? ""), status: plain(c[ix.status] ?? ""), date: plain(c[ix.date] ?? ""), expires: plain(c[ix.expires] ?? "") });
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
