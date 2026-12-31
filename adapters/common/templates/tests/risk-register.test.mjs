// guard:risk-register (playbook: security baseline rules 23 and 24; ADR-0001 rule 9). The gate itself runs in
// Release's pick job (scripts/risk-gate.mjs --release); here, in the check, it only warns, naming each row it can't
// read and each open Critical or High. On a stack without Release, this warning is the guard.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { acceptanceWarnings, assess, gate, TEMPLATE_ROWS } from "../scripts/risk-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REG = join(ROOT, "docs/security/risk-register.md");
const TODAY = "2027-01-10";
const HEAD = "## Register\n\n| ID | Risk | OWASP (with edition) | Sev. | Status | Due | Closed by | Date | Expires | Residual / notes |\n|---|---|---|---|---|---|---|---|---|---|\n";
const row = (id, sev, status, date, expires = "—") => `| ${id} | r | A01:2025 | ${sev} | **${status}** | — | — | ${date} | ${expires} | n |`;
const reg = (...rows) => HEAD + rows.join("\n") + "\n";
const blocks = (text, opts) => gate(text, TODAY, opts).problems.length > 0;

test("guard:risk-register: this project's register, as warnings", () => {
  if (!existsSync(REG)) { console.log("- guard:risk-register warning: docs/security/risk-register.md is missing, so Release would fail"); return; }
  const { blocking, unreadable } = assess(readFileSync(REG, "utf8"), new Date().toISOString().slice(0, 10));
  for (const b of [...unreadable, ...blocking]) console.log(`- guard:risk-register warning (Release would stop): ${b.id} (${b.sev}): ${b.why}`);
});

test("guard:dated: an accepted risk warns from 14 days before its date, and after it", () => {
  const w = (...rows) => acceptanceWarnings(reg(...rows), TODAY);
  assert.deepEqual(w(row("R-1", "High", "Accepted", "2027-01-01", "2027-01-31")), [], "inside its date, more than 14 days left");
  assert.match(w(row("R-1", "High", "Accepted", "2027-01-01", "2027-01-24"))[0], /R-1 \(High; .* expires on 2027-01-24 \(in 14 days\)/);
  assert.match(w(row("R-1", "High", "Accepted", "2026-12-10", "2027-01-09"))[0], /expires on 2027-01-09 \(1 days ago\)/);
  assert.match(w(row("R-1", "Medium", "Accepted", "2026-10-01", "2026-12-30"))[0], /R-1 \(Medium; /, "a Medium too, which the gate lets through");
  assert.match(w(row("R-1", "Low", "Accepted", "2026-10-01", "soon"))[0], /"soon" isn't a date/);
  assert.deepEqual(w(row("R-1", "High", "Fixed", "2026-01-01", "2026-01-31"), ...TEMPLATE_ROWS), [], "a fixed row and the example rows");
  assert.match(w(row("R-1", "Critical", "Accepted", "2027-01-01", "2027-01-09"))[0], /a Critical is never accepted/);
  assert.match(w("| R-1 | a | b | High | **Accepted** |")[0], /row R-1: it has 5 cells/, "a row it can't read");
  assert.match(w(row("R-1", "Medium", "Accepted (owner)", "2026-10-01", "2026-12-30"))[0], /status "Accepted \(owner\)" isn't one of/);
  assert.match(acceptanceWarnings("# none", TODAY)[0], /the risk register: no "## Register" section/);
  if (existsSync(REG)) for (const x of acceptanceWarnings(readFileSync(REG, "utf8"), new Date().toISOString().slice(0, 10))) console.log(`- guard:dated warning: ${x}`);
});

test("guard:risk-register: what passes", () => {
  assert.equal(blocks(reg(row("R-1", "High", "Fixed", "2027-01-01"))), false);
  assert.equal(blocks(reg(row("R-1", "Critical", "Fixed (verified)", "2027-01-01"))), false);
  assert.equal(blocks(reg(row("R-1", "High", "Accepted", "2027-01-01", "2027-01-31"))), false, "a High accepted for 30 days");
  assert.equal(blocks(reg(row("R-1", "Medium", "Open", "2027-01-01"), row("R-2", "Low", "Verify", "YYYY-MM-DD"))), false, "Medium and Low don't stop it");
  assert.equal(blocks(reg(...TEMPLATE_ROWS)), false, "the shipped example rows are ignored");
});

test("guard:risk-register: what blocks, and what it can't read", () => {
  assert.ok(blocks(reg(row("R-1", "High", "Verify", "2027-01-01"))), "a High set to Verify");
  assert.ok(blocks(reg(row("R-1", "High", "Open", "2027-01-01"))), "an open High");
  assert.ok(blocks(reg(row("R-1", "High", "Mitigated", "2027-01-01"))), "a mitigated High");
  assert.ok(blocks(reg(row("R-1", "High", "Accepted", "2026-12-01", "2026-12-31"))), "a High accepted past its expiry");
  assert.ok(blocks(reg(row("R-1", "High", "Accepted", "2027-01-01", "2028-02-05"))), "a High accepted for 400 days");
  assert.ok(blocks(reg(row("R-1", "Critical", "Accepted", "2027-01-01", "2027-01-05"))), "a Critical set to Accepted");
  assert.ok(blocks(reg("| R-1 | r | A01 | High | Fixd |")), "a malformed High row");
  assert.ok(blocks(reg(row("R-1", "Hihg", "Fixed", "2027-01-01"))), "a severity it can't read");
  assert.ok(blocks(reg(row("R-1", "High", "Accepted", "2099-01-01", "2099-01-20"))), "a High accepted on 2099-01-01");
  assert.ok(blocks(reg(row("R-1", "Medium", "Fixed", "2099-01-01"))), "any row dated after the run");
  assert.ok(blocks(reg(row("R-1", "High", "Fixed", "YYYY-MM-DD"))), "a High whose Date isn't one");
  assert.ok(blocks(reg(row("R-1", "High", "Accepted", "2027-01-01", "YYYY-MM-DD"))), "a High accepted with no expiry date");
  const lookalike = [...TEMPLATE_ROWS].find((r) => / High /.test(r)).replace("Fixed", "Open");
  assert.ok(blocks(reg(lookalike)), "a High row containing {{ that isn't a template row");
  assert.ok(blocks("# no register here\n"), "a file with no register table");
  // Ways to hide a row from a reader that a person would still see.
  const crit = row("R-9", "Critical", "Open", "2027-01-01");
  assert.ok(blocks(reg("| R-1 | a \\| Low | A01 | High | **Open** | — | — | 2027-01-01 | — | n |")), "an escaped pipe shifting the columns");
  assert.ok(blocks(reg(row("R-1", "Low", "Open", "2027-01-01")) + "\n" + crit + "\n"), "a row after a blank line");
  assert.ok(blocks(reg(row("R-1", "Low", "Open", "2027-01-01"), "<!-- note -->", crit)), "a row after a comment");
  assert.ok(blocks(reg(row("R-1", "Low", "Open", "2027-01-01")) + "\n" + HEAD.replace("## Register\n\n", "") + crit + "\n"), "a second table");
  assert.ok(blocks(reg(row("R-1", "Low", "Open", "2027-01-01")) + "\n" + reg(crit)), "a second ## Register");
  assert.ok(blocks("Register\n========\n\n" + reg(crit)), "a setext Register heading too");
  assert.ok(blocks(HEAD.split("\n").filter((l) => !l.startsWith("|---")).join("\n") + crit + "\n"), "no delimiter row");
  assert.ok(blocks(HEAD.replace("| Sev. |", "| Sev. | Severity |").replace("|---|---|", "|---|---|---|") + "| R-1 | r | A01:2025 | Low | Critical | **Open** | — | — | 2027-01-01 | — | n |\n"), "a second severity column");
  assert.ok(blocks(reg(row("R-1", "Low", "Fixed", "2027-01-01")).replace(/\n/g, "\r\n") + crit + "\r\n"), "CRLF line endings still read every row");
  assert.ok(blocks(HEAD.replace("| Due ", "").replace("| Expires ", "").replace("|---|---|", "|") + "| R-1 | r | A01 | High | **Fixed** | — | 2027-01-01 | n |\n"), "a register with no Expires column (from before v2.0)");
});

test("guard:risk-register: D8 (a) rollback passes an open High and records it; a Critical still blocks", () => {
  const high = reg(row("R-1", "High", "Open", "2027-01-01"));
  const r = gate(high, TODAY, { rollback: true });
  assert.deepEqual(r.problems, []);
  assert.equal(r.allowed.length, 1, "the skip is recorded");
  assert.ok(blocks(high), "the same without the input fails");
  assert.ok(blocks(reg(row("R-1", "Critical", "Open", "2027-01-01")), { rollback: true }), "an open Critical blocks a rollback");
  assert.ok(blocks(reg("| R-1 | r | A01 | High | Fixd |"), { rollback: true }), "an unreadable row blocks a rollback");
});
