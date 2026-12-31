#!/usr/bin/env node
// Dated guards and the backup's freshness (playbook: the backup-and-restore standard and ADR-0001 rules 7 and 12).
//
//   node scripts/ops-check.mjs --health     the Health workflow: past-due dated items fail, and so does a stale or
//                                           missing dump time (it asks health() with HEALTH_URL, PUBLIC_KEY, HEALTH_TOKEN)
//   node scripts/ops-check.mjs --released-before    exit 0 only when $SHA is a trusted release's commit (D8 rollback)
//   node scripts/ops-check.mjs --release    the Release workflow: past-due dated items fail, except for a commit
//                                           released before ($SHA is a trusted release's commit), where they warn in the
//                                           run summary
//
// In the check (tests/dated.test.mjs) every dated item only warns, from 14 days before its date: a dated guard never
// blocks staging. Dated items: each exception's expiry (only ever a warning here; guard:exceptions fails it after its
// date), each accepted risk's expiry in REGISTER_FILE, with optIns.flags each release toggle's in FLAGS_FILE, with optIns.platformDrift each setting checked by hand (due 92
// days after its date in config/platform.json; Health reports those with the other settings, in their own issue), and, with optIns.productionData, the restore drill (due 92 days after the last one, recorded in the line
// DRILL_LINE of DRILL_FILE, or after the scaffold date when there's none yet).
//
// The dump time lives in one place: the production database's settings row DUMP_SETTING, which the dump workflow
// writes only after the upload is confirmed and health() returns, with the token, as lastDumpAt.
import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { trustedReleases, releasedCommit } from "./release-check.mjs";
import { byHandItems, FILE as PLATFORM_FILE } from "./platform-drift.mjs";
import { acceptances, FLAGS_FILE, toggles } from "./risk-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DUMP_SETTING = "last_dump_at";
export const DUMP_EXCEPTION = "backup.nightly-dump";
export const REGISTER_FILE = "docs/security/risk-register.md";
export const DRILL_FILE = "docs/runbooks/backup-and-restore.md";
export const DRILL_LINE = /^Last restore drill:\s*(\d{4}-\d{2}-\d{2})\b/m;
export const DRILL_DAYS = 92, WARN_DAYS = 14, DUMP_HOURS = 26;

const day = (d) => Date.parse(`${d}T00:00:00Z`);
const addDays = (d, n) => new Date(day(d) + n * 86400000).toISOString().slice(0, 10);
// A real calendar date: YYYY-MM-DD that survives a round trip (no 2025-02-30, no 2025-13-01).
export const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(day(d)) && new Date(day(d)).toISOString().slice(0, 10) === d;

// The dated items: [{ what, due, blocks }] or [{ what, bad, blocks }] for a date that can't be read. due: the last day
// it's fine (YYYY-MM-DD); blocks: whether Health and Release fail after it.
export function datedItems(record, drillText, today, registerText, flagsText, platformText) {
  const items = registerText === undefined ? [] : acceptances(registerText).map((it) => ({ ...it, blocks: true }));
  if (record.optIns?.flags === true && flagsText) items.push(...toggles(flagsText).map((it) => ({ ...it, blocks: true })));
  for (const e of record.exceptions ?? []) if (e && typeof e.expires === "string" && isDate(e.expires)) items.push({ what: `exception ${e.id ?? "?"} (${e.rule ?? "?"}) expires`, due: e.expires, blocks: false });
  if (record.optIns?.platformDrift === true && platformText !== undefined) {
    try { items.push(...byHandItems(JSON.parse(platformText), today)); } catch { items.push({ what: PLATFORM_FILE, bad: "is missing or isn't valid JSON", blocks: true }); }
  }
  if (record.optIns?.productionData === true) {
    const raw = DRILL_LINE.exec(drillText ?? "")?.[1], scaffolded = typeof record.scaffolded === "string" ? record.scaffolded.slice(0, 10) : null;
    if (raw !== undefined) {
      if (!isDate(raw)) items.push({ what: `the restore drill's date in ${DRILL_FILE}`, bad: `"${raw}" isn't a date`, blocks: true });
      else if (raw > today) items.push({ what: `the restore drill's date in ${DRILL_FILE}`, bad: `${raw} is in the future`, blocks: true });
      else items.push({ what: `the restore drill (last ${raw}) is due`, due: addDays(raw, DRILL_DAYS), blocks: true });
    } else if (scaffolded && isDate(scaffolded) && scaffolded <= today) {
      items.push({ what: `the first restore drill is due (${DRILL_FILE} records none; counted from the scaffold date)`, due: addDays(scaffolded, DRILL_DAYS), blocks: true });
    } else {
      items.push({ what: "the first restore drill", bad: `${DRILL_FILE} records none, and .playbook.json has no scaffold date to count from: do a drill and record it`, blocks: true });
    }
  }
  return items;
}

// mode: "check" (warn only), "health" or "release". releasedBefore: the commit being released shipped before.
export function evaluate(items, today, mode, releasedBefore = false) {
  const problems = [], warnings = [];
  for (const it of items) {
    if (it.bad) {
      const line = `${it.what}: ${it.bad}`;
      if (it.blocks && (mode === "health" || (mode === "release" && !releasedBefore))) problems.push(line); else warnings.push(line);
      continue;
    }
    const left = Math.round((day(it.due) - day(today)) / 86400000);
    if (left < 0) {
      const line = `${it.what} on ${it.due} (${-left} days ago)`;
      if (it.blocks && (mode === "health" || (mode === "release" && !releasedBefore))) problems.push(line);
      else warnings.push(line + (mode === "release" && it.blocks ? ": allowed, because this commit was released before" : ""));
    } else if (left <= WARN_DAYS) warnings.push(`${it.what} on ${it.due} (in ${left} days)`);
  }
  return { problems, warnings };
}

// The dump's freshness. lastDumpAt: what health() returned (undefined when it returned none).
export function dumpProblems({ lastDumpAt, now = Date.now(), exception, productionData }) {
  if (lastDumpAt === undefined || lastDumpAt === null || lastDumpAt === "") {
    return exception && productionData ? [`no dump time is recorded, and ${DUMP_EXCEPTION} says the nightly dump is this project's backup: run the Dump workflow and check its log. If the log shows a time, health() doesn't return it as lastDumpAt yet (docs/runbooks/migrations.md)`] : [];
  }
  const t = Date.parse(lastDumpAt);
  if (Number.isNaN(t)) return [`the recorded dump time "${String(lastDumpAt).slice(0, 40)}" isn't a time`];
  const hours = (now - t) / 3600000;
  if (hours < -0.25) return [`the recorded dump time ${lastDumpAt} is in the future: check the clock and the Dump workflow`];
  return hours > DUMP_HOURS ? [`the last dump was ${hours.toFixed(1)} hours ago (${lastDumpAt}), more than ${DUMP_HOURS}: check the Dump workflow`] : [];
}

const read = (f) => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), "utf8") : "");
const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

async function lastDump() {
  const { HEALTH_URL, PUBLIC_KEY, HEALTH_TOKEN } = process.env;
  if (!HEALTH_URL || !HEALTH_TOKEN) throw new Error("HEALTH_URL and HEALTH_TOKEN are needed to read the dump time");
  const r = await fetch(HEALTH_URL, { method: "POST", signal: AbortSignal.timeout(Number(process.env.FETCH_TIMEOUT_MS) || 20000),
    headers: { apikey: PUBLIC_KEY ?? "", authorization: `Bearer ${PUBLIC_KEY ?? ""}`, "content-type": "application/json" },
    body: JSON.stringify({ p_token: HEALTH_TOKEN }) });
  if (!r.ok) throw new Error(`health(): HTTP ${r.status}`);
  return (await r.json()).lastDumpAt;
}

// Whether $SHA is the released commit of a trusted release (a v* tag on production, its merge's second parent).
// The tag must sit on one of production's own commits (its first parents). Every commit on main between two releases is
// also an ancestor of production, so a tag put on one of those proves nothing. Nor does an old tag on a commit from before production had its own branch.
export function releasedBeforeSha(sha, run = git) {
  const full = run(["rev-parse", `${sha}^{commit}`]).trim();
  const own = new Set(run(["rev-list", "--first-parent", "origin/production", "^origin/main"]).split("\n"));
  return trustedReleases(run).some((r) => own.has(run(["rev-parse", `v${r}^{commit}`]).trim()) && releasedCommit(run, r) === full);
}

async function main(mode) {
  const record = read(".playbook.json") ? JSON.parse(read(".playbook.json")) : {};
  const today = new Date().toISOString().slice(0, 10);
  let releasedBefore = false;
  if (mode === "release") {
    const sha = process.env.SHA;
    if (!sha) { console.error("SHA isn't set: the commit being released is needed"); process.exit(1); }
    try { releasedBefore = releasedBeforeSha(sha); } catch (e) { console.error(`couldn't read the release tags (${e.message}): treating ${sha.slice(0, 7)} as new`); }
  }
  const r = evaluate(datedItems(record, read(DRILL_FILE), today, read(REGISTER_FILE), read(FLAGS_FILE) || (existsSync(join(ROOT, FLAGS_FILE)) ? "\n" : ""), mode === "release" ? read(PLATFORM_FILE) : undefined), today, mode, releasedBefore);
  if (mode === "health") {
    // The rule alone says a dump is expected: an expired exception is guard:exceptions' failure, not a reason to stop watching.
    const exception = (record.exceptions ?? []).some((e) => e?.rule === DUMP_EXCEPTION);
    const productionData = record.optIns?.productionData === true;
    try { r.problems.push(...dumpProblems({ lastDumpAt: await lastDump(), exception, productionData })); }
    catch (e) { if (exception && productionData) r.problems.push(`couldn't read the dump time: ${e.message}`); else r.warnings.push(`the dump time wasn't read (${e.message})`); }
  }
  for (const w of r.warnings) console.log(`Warning: ${w}`);
  for (const p of r.problems) console.log(`Problem: ${p}`);
  if (process.env.GITHUB_STEP_SUMMARY && (r.warnings.length || r.problems.length)) appendFileSync(process.env.GITHUB_STEP_SUMMARY, ["### Dated guards and backups", ...r.problems.map((p) => `- **Problem:** ${p}`), ...r.warnings.map((w) => `- Warning: ${w}`), ""].join("\n"));
  if (!r.problems.length) console.log(`Dated guards and backups: nothing past due (${mode}).`);
  process.exit(r.problems.length ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--released-before")) {
    // D8 (a): a rollback may pass an open High only for a commit that ran in production before.
    const sha = process.env.SHA;
    let ok = false;
    try { ok = !!sha && releasedBeforeSha(sha); } catch (e) { console.error(`couldn't read the release tags: ${e.message}`); }
    console.log(ok ? `${sha.slice(0, 7)} was released before.` : `${(sha ?? "?").slice(0, 7)} isn't the released commit of any release on production: a rollback must be one.`);
    process.exit(ok ? 0 : 1);
  }
  const mode = process.argv.includes("--health") ? "health" : process.argv.includes("--release") ? "release" : null;
  if (!mode) { console.error("Usage: node scripts/ops-check.mjs --health | --release | --released-before"); process.exit(1); }
  await main(mode);
}
