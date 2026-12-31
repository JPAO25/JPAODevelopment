// Opt-ins and control files (playbook: core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001
// rules 3 and 11). Used by tests/opt-in.test.mjs (guard:opt-in), tests/control-files.test.mjs (guard:control-files)
// and the Check workflow's summary step:
//
//   node scripts/playbook-guards.mjs summary <base ref>   the control files and opt-in keys a change touches (Markdown)
//
// The lists below are the playbook's; scripts/validate.py in the playbook keeps them equal to its schema and to this
// stack's adapter.json.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_CONTROL_FILES, limitsSummary, TURN_ON } from "./agent-limits.mjs";

// .playbook.json's top-level keys, and the opt-ins with their types.
export const TOP_LEVEL = ["$schema", "playbook", "scaffolded", "profile", "adapters", "values", "exceptions", "files", "pending", "optIns"];
export const OPT_INS = { controlFiles: "boolean", migrationGuardsFrom: "integer", schemaFingerprint: "boolean", productionData: "boolean", dependencyGuard: "boolean", openApi: "boolean", workflowHardening: "boolean", layers: "boolean", techStack: "boolean", contractExamples: "boolean", staticAnalysis: "boolean", platformDrift: "boolean", agentLimits: "boolean", flags: "boolean", prRecord: "boolean" };
// The ones every project on this stack must set, or excuse with a live exception (from v4.0.0 on).
export const REQUIRED = ["controlFiles", "migrationGuardsFrom", "schemaFingerprint", "productionData", "dependencyGuard", "openApi", "workflowHardening"];
// Keys the playbook has retired: still accepted, doing nothing, until the next major release drops them.
export const RETIRED = [];
// A key that means nothing without another one.
export const NEEDS = { contractExamples: "openApi", staticAnalysis: "dependencyGuard" };
// How to set each one: the message a project sees until it does (core/process/playbook-versions.md).
export const HOW = {
  controlFiles: "true, once .github/CODEOWNERS gives the owner a line for each control file (no such file yet: node scripts/playbook-drift.mjs --playbook <dir> --seed .github/CODEOWNERS). guard:control-files names any missing",
  migrationGuardsFrom: "the number your next migration will have",
  schemaFingerprint: "true, only after the steps in docs/runbooks/migrations.md, \"Turning on the schema fingerprint\": set early, Release refuses",
  productionData: "true, once a restore drill is done and recorded as 'Last restore drill: YYYY-MM-DD, …' in docs/runbooks/backup-and-restore.md (no such file yet: node scripts/playbook-drift.mjs --playbook <dir> --seed docs/runbooks/backup-and-restore.md). On the free plan, the runbook's nightly dump comes first, and health() must return lastDumpAt. Set early, Health and Release fail on a project older than 92 days",
  dependencyGuard: "true, once each direct dependency has an exact version, a lockfile entry and, if you keep docs/architecture/tech-stack.md, a row there. Then regenerate the SBOM",
  openApi: "true, once docs/api/openapi.json describes every interface (start it with node scripts/playbook-drift.mjs --playbook <dir> --seed docs/api/openapi.json). The tests can't see what only your own jobs call: list it in internalFunctions, and hosts built at run time in outboundHosts (tests/playbook.config.mjs)",
  workflowHardening: "true, once guard:workflows gives no hardening warning: it names each workflow and job to fix. A job that must prove it is this project to another service (id-token: write) is named in idTokenJobs (tests/playbook.config.mjs)",
  agentLimits: TURN_ON,
  layers: "true, once config/architecture.json lists every part of the code and docs/architecture/overview.md names each (start the file with node scripts/playbook-drift.mjs --playbook <dir> --seed config/architecture.json), and .github/CODEOWNERS gives the owner a line for it and for its script",
  techStack: "true, once every row of docs/architecture/tech-stack.md has a ring, a review date and an exit cost, platforms and runtimes included, and .github/CODEOWNERS gives the owner a line for the review-dates script",
  contractExamples: "true, once every request body and response in docs/api/openapi.json has an example that fits its schema (the check names each one missing or wrong), and .github/CODEOWNERS gives the owner a line for its script. It needs openApi",
  staticAnalysis: "true, once the code scan's own check passes: .github/workflows/ci.yml has its three steps (upgrade the file if yours is older), .github/CODEOWNERS gives the owner a line for tools/sast/ and its script, and the first scan's findings are fixed or suppressed with a reason. It needs dependencyGuard",
  platformDrift: "true, as the last setup step of the playbook's new-project page: once every ruleset in config/platform.json exists on the code host, the check's comparison passes, and each byHand entry has the date it was found right (start the file with node scripts/playbook-drift.mjs --playbook <dir> --seed config/platform.json). .github/CODEOWNERS gives the owner a line for the file and its script",
  flags: "true, once .github/CODEOWNERS gives the owner a line for /docs/flags.md, whether or not the file exists yet. If you use release toggles, start it from docs/templates/flags.md",
  prRecord: "true, once .github/CODEOWNERS gives the owner a line for /config/pr-record.json and /scripts/pr-record.mjs. Then run node scripts/playbook-drift.mjs --playbook <dir> --apply, which adds .github/workflows/pr-record.yml, and add a row for it to docs/architecture/ci-cd.md. It only reports: don't make it a required check",
};
// What an agent must not change without the owner's review: guards, workflows, the records gates read, and settings.
export const CONTROL_FILES = [
  "tests/", ".github/workflows/", ".github/CODEOWNERS", "scripts/check-scope.sh", "scripts/playbook-guards.mjs",
  ".playbook.json", "tests/playbook.config.mjs", "package.json", ".npmrc", "docs/security/risk-register.md",
  "db/migrations/", "db/schema-fingerprint.sql", "scripts/migration-rules.mjs", "scripts/release-check.mjs",
  "scripts/ops-check.mjs", "scripts/risk-gate.mjs", "scripts/risk-template-rows.json", "scripts/dependencies.mjs",
  "tools/",
  ".claude/", ".codex/", ".mcp.json", "AGENTS.md", "scripts/agent-limits.mjs",
  "config/architecture.json", "scripts/layers.mjs", "scripts/review-dates.mjs", "scripts/contract-examples.mjs", "scripts/static-analysis.mjs", "tools/sast/", "config/platform.json", "scripts/platform-drift.mjs", "scripts/measures.mjs",
  "docs/flags.md", "config/pr-record.json", "scripts/pr-record.mjs",
];
// Files a project may have had to list by hand: a missing code-owners line only warns until their guard's key is set
// (null: until the next major release).
export const CONTROL_FILE_KEYS = { "config/architecture.json": "layers", "scripts/layers.mjs": "layers", "scripts/review-dates.mjs": "techStack", "scripts/contract-examples.mjs": "contractExamples", "scripts/static-analysis.mjs": "staticAnalysis", "tools/sast/": "staticAnalysis", "config/platform.json": "platformDrift", "scripts/platform-drift.mjs": "platformDrift", "scripts/measures.mjs": null, "docs/flags.md": "flags", "config/pr-record.json": "prRecord", "scripts/pr-record.mjs": "prRecord", ...Object.fromEntries(AGENT_CONTROL_FILES.map((f) => [f, "agentLimits"])) };
// An exception that lowers an opt-in lasts at most this long.
export const OPT_IN_EXCEPTION_DAYS = 90;

const day = (d) => new Date(`${d}T00:00:00Z`).getTime();
const addDays = (d, n) => new Date(day(d) + n * 86400000).toISOString().slice(0, 10);
const typeOf = (v) => Number.isInteger(v) ? "integer" : typeof v;

// The record's own problems: unknown keys, unknown or wrongly typed opt-ins, a required opt-in that isn't set or is
// off without a live exception, and opt-in exceptions that last too long. Returns { problems, warnings }.
export function optInProblems(record, today = new Date().toISOString().slice(0, 10), required = REQUIRED, { retired = RETIRED, needs = NEEDS } = {}) {
  const problems = [], warnings = [], optIns = record.optIns ?? {};
  const unknown = Object.keys(record).filter((k) => !TOP_LEVEL.includes(k)).map((k) => `.playbook.json: unknown key "${k}" (allowed: ${TOP_LEVEL.join(", ")})`);
  problems.push(...unknown);
  if (record.optIns !== undefined && (typeof record.optIns !== "object" || record.optIns === null || Array.isArray(record.optIns))) return { problems: [...problems, "optIns is an object"], warnings };
  const live = (k) => (record.exceptions ?? []).some((e) => e && typeof e === "object" && e.rule === `optIns.${k}` && typeof e.expires === "string" && e.expires >= today);
  for (const [k, v] of Object.entries(optIns)) {
    if (retired.includes(k)) continue;
    if (!(k in OPT_INS)) problems.push(`optIns: unknown key "${k}" (allowed: ${Object.keys(OPT_INS).join(", ")})`);
    else if (typeOf(v) !== OPT_INS[k] || (k === "migrationGuardsFrom" && v < 1)) problems.push(`optIns.${k} is ${OPT_INS[k] === "integer" ? "a whole number, 1 or more" : "true or false"}`);
    else if (v === false && !live(k)) problems.push(`optIns.${k} is off with no live exception: turn it back on, or add an exception for optIns.${k} (owner, reason, an expiry within ${OPT_IN_EXCEPTION_DAYS} days)`);
  }
  for (const [k, need] of Object.entries(needs)) if (optIns[k] === true && optIns[need] !== true) problems.push(`optIns.${k} needs optIns.${need}, which isn't on: set it first`);
  for (const e of record.exceptions ?? []) {
    const key = /^optIns\.(\w+)$/.exec(e?.rule ?? "")?.[1];
    if (key && typeof e.expires === "string" && e.expires > addDays(today, OPT_IN_EXCEPTION_DAYS))
      problems.push(`exception ${e.id}: it lowers optIns.${key}, so it expires within ${OPT_IN_EXCEPTION_DAYS} days (by ${addDays(today, OPT_IN_EXCEPTION_DAYS)}), not ${e.expires}`);
  }
  for (const k of required) if (!(k in optIns)) {
    if (live(k)) warnings.push(`optIns.${k} isn't set: its guard is off while its exception lasts`);
    else problems.push(`optIns.${k} isn't set, and every project sets it from playbook v4.0.0. Set it to ${HOW[k]}. Not ready? Add to exceptions: { "id": "EX-…", "rule": "optIns.${k}", "owner": …, "reason": …, "expires": a date within ${OPT_IN_EXCEPTION_DAYS} days }`);
  }
  return { problems, warnings };
}

// Opt-ins only go up. base and head are the records at the pull request's base and head (null: no .playbook.json).
// Removing a key that was on, or turning one off, needs a live exception for optIns.<key> in head (and the key stays
// excused only while one is live: optInProblems); raising migrationGuardsFrom never passes; removing optIns or the
// whole record never passes.
export function ratchetProblems(base, head, today = new Date().toISOString().slice(0, 10), retired = RETIRED) {
  if (base === null || base === undefined) return [];
  if (!head) return [".playbook.json was removed: the playbook record and its opt-ins can't be deleted"];
  if (base.optIns && !head.optIns) return ["optIns was removed: opt-ins only go up"];
  const problems = [];
  const excused = (k) => (head.exceptions ?? []).some((e) => e && typeof e === "object" && e.rule === `optIns.${k}` && typeof e.expires === "string" && e.expires >= today);
  for (const [k, was] of Object.entries(base.optIns ?? {})) {
    if (retired.includes(k)) continue;
    const now = head.optIns[k];
    if (k === "migrationGuardsFrom" && Number.isInteger(was) && Number.isInteger(now) && now > was) { problems.push(`optIns.migrationGuardsFrom went up from ${was} to ${now}: the cutoff never goes up (a migration the guards shouldn't read is excused in the migration, not by moving the cutoff)`); continue; }
    const lowered = now === undefined && was !== false ? "was removed" : was === true && now !== true && now !== undefined ? "was turned off" : null;
    if (lowered && !excused(k)) problems.push(`optIns.${k} ${lowered}: opt-ins only go up, unless this pull request adds an exception for optIns.${k} (owner, reason, an expiry within ${OPT_IN_EXCEPTION_DAYS} days)`);
  }
  return problems;
}

// CODEOWNERS read the way the code host reads it: comments stripped, and for each path the last matching line wins.
// A control file is covered when that last line is its own (not a catch-all) and names the owner.
const CATCH_ALL = /^\/?[*/]*$/;
export function codeowners(text) {
  return text.split("\n").map((l) => l.replace(/(^|\s)#.*$/, "").trim()).filter(Boolean)
    .map((l) => l.split(/\s+/)).map(([pattern, ...owners]) => ({ pattern, owners }));
}
const globRe = (p) => new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*"));
export function covers(pattern, path) {
  if (CATCH_ALL.test(pattern)) return true;
  const anchored = pattern.startsWith("/"), p = pattern.replace(/^\//, "");
  const target = path.replace(/\/$/, "");
  const candidates = anchored ? [target] : target.split("/").map((_, i, a) => a.slice(i).join("/"));
  if (p.endsWith("/")) return candidates.some((c) => (c + "/").startsWith(p) || globRe(p).test(c + "/"));
  return candidates.some((c) => globRe(p + "$").test(c) || globRe(p + "/").test(c + "/"));
}
export function ownerOf(lines, path) {
  let last = null;
  for (const l of lines) if (covers(l.pattern, path)) last = l;
  return last;
}
// The listed control files that exist in root and whose last matching CODEOWNERS line is a catch-all, has no owner,
// or doesn't name the owner (owner: the project's owner handle, from .playbook.json's values; any owner if unknown).
// always: files that need their line before they exist, so the pull request that adds one already waits for the owner.
export function uncovered(root, list = CONTROL_FILES, owner = null, always = []) {
  const f = join(root, ".github/CODEOWNERS");
  const lines = existsSync(f) ? codeowners(readFileSync(f, "utf8")) : [];
  return list.filter((p) => always.includes(p) || existsSync(join(root, p))).filter((p) => {
    const l = ownerOf(lines, p);
    return !l || CATCH_ALL.test(l.pattern) || !l.owners.length || l.owners.some((o) => o.includes("{{")) || (owner ? !l.owners.some((o) => o.toLowerCase() === `@${owner}`.toLowerCase()) : !l.owners.some((o) => o.includes("@")));
  });
}

// The uncovered control files, split into those that fail and those that only warn while their guard's key isn't set.
export function splitUncovered(missing, optIns = {}) {
  const waits = missing.filter((p) => p in CONTROL_FILE_KEYS && optIns[CONTROL_FILE_KEYS[p]] !== true);
  return { fails: missing.filter((p) => !waits.includes(p)), waits };
}

// What a change touches, for the Check workflow's summary: control files, and opt-in keys added or changed.
export function summary(root, baseRef) {
  // Both sides of every change (no rename detection), so moving a control file away still shows.
  const changed = execFileSync("git", ["diff", "--name-status", "--no-renames", baseRef, "HEAD"], { cwd: root, encoding: "utf8" })
    .split("\n").filter(Boolean).map((l) => l.split("\t").slice(1)).flat();
  const touched = [...new Set(changed.filter((f) => CONTROL_FILES.some((c) => c.endsWith("/") ? f.startsWith(c) : f === c)))];
  let base = null;
  try { base = JSON.parse(execFileSync("git", ["show", `${baseRef}:.playbook.json`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); } catch { base = null; }
  const head = existsSync(join(root, ".playbook.json")) ? JSON.parse(readFileSync(join(root, ".playbook.json"), "utf8")) : null;
  const keys = [...new Set([...Object.keys(base?.optIns ?? {}), ...Object.keys(head?.optIns ?? {})])]
    .filter((k) => JSON.stringify(base?.optIns?.[k]) !== JSON.stringify(head?.optIns?.[k]))
    .map((k) => `\`${k}\`: ${JSON.stringify(base?.optIns?.[k] ?? null)} → ${JSON.stringify(head?.optIns?.[k] ?? null)}`);
  return [
    "### Control files and opt-ins in this change",
    touched.length ? touched.map((f) => `- \`${f}\``).join("\n") : "- No control file changed.",
    keys.length ? keys.map((k) => `- ${k}`).join("\n") : "- No opt-in changed.",
    limitsSummary(root, head),
  ].join("\n\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "summary") {
  const root = join(fileURLToPath(import.meta.url), "..", "..");
  console.log(summary(root, process.argv[3] || "HEAD^1"));
}
