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

// .playbook.json's top-level keys, and the opt-ins with their types.
export const TOP_LEVEL = ["$schema", "playbook", "scaffolded", "profile", "adapters", "values", "exceptions", "files", "pending", "optIns"];
export const OPT_INS = { controlFiles: "boolean", migrationGuardsFrom: "integer", schemaFingerprint: "boolean", productionData: "boolean", dependencyGuard: "boolean" };
// What an agent must not change without the owner's review: guards, workflows, the records gates read, and settings.
export const CONTROL_FILES = [
  "tests/", ".github/workflows/", ".github/CODEOWNERS", "scripts/check-scope.sh", "scripts/playbook-guards.mjs",
  ".playbook.json", "tests/playbook.config.mjs", "package.json", ".npmrc",
  "docs/security/risk-register.md", "src/guard.mjs", "config/sources.json",
];
// An exception that lowers an opt-in lasts at most this long.
export const OPT_IN_EXCEPTION_DAYS = 90;

const day = (d) => new Date(`${d}T00:00:00Z`).getTime();
const addDays = (d, n) => new Date(day(d) + n * 86400000).toISOString().slice(0, 10);
const typeOf = (v) => Number.isInteger(v) ? "integer" : typeof v;

// The record's own problems: unknown keys at the top level or in optIns, wrong types, and opt-in exceptions that
// last too long.
export function optInProblems(record, today = new Date().toISOString().slice(0, 10)) {
  const problems = [];
  for (const k of Object.keys(record)) if (!TOP_LEVEL.includes(k)) problems.push(`.playbook.json: unknown key "${k}" (allowed: ${TOP_LEVEL.join(", ")})`);
  if (record.optIns === undefined) return problems;
  if (typeof record.optIns !== "object" || record.optIns === null || Array.isArray(record.optIns)) return [...problems, "optIns is an object"];
  for (const [k, v] of Object.entries(record.optIns)) {
    if (!(k in OPT_INS)) problems.push(`optIns: unknown key "${k}" (allowed: ${Object.keys(OPT_INS).join(", ")})`);
    else if (typeOf(v) !== OPT_INS[k] || (k === "migrationGuardsFrom" && v < 1)) problems.push(`optIns.${k} is ${OPT_INS[k] === "integer" ? "a whole number, 1 or more" : "true or false"}`);
  }
  for (const e of record.exceptions ?? []) {
    const key = /^optIns\.(\w+)$/.exec(e?.rule ?? "")?.[1];
    if (key && typeof e.expires === "string" && e.expires > addDays(today, OPT_IN_EXCEPTION_DAYS))
      problems.push(`exception ${e.id}: it lowers optIns.${key}, so it expires within ${OPT_IN_EXCEPTION_DAYS} days (by ${addDays(today, OPT_IN_EXCEPTION_DAYS)}), not ${e.expires}`);
  }
  return problems;
}

// Opt-ins only go up. base and head are the records at the pull request's base and head (null: no .playbook.json).
// Removing a key, turning one off or raising migrationGuardsFrom needs an exception in head naming optIns.<key> that
// hasn't expired; removing optIns or the whole record never passes.
export function ratchetProblems(base, head, today = new Date().toISOString().slice(0, 10)) {
  if (!base) return [];
  if (!head) return [".playbook.json was removed: the playbook record and its opt-ins can't be deleted"];
  if (base.optIns && !head.optIns) return ["optIns was removed: opt-ins only go up"];
  const problems = [];
  const excused = (k) => (head.exceptions ?? []).some((e) => e?.rule === `optIns.${k}` && typeof e.expires === "string" && e.expires >= today);
  for (const [k, was] of Object.entries(base.optIns ?? {})) {
    const now = head.optIns[k];
    const lowered = now === undefined ? "was removed" : was === true && now !== true ? "was turned off" : k === "migrationGuardsFrom" && Number.isInteger(was) && now > was ? `went up from ${was} to ${now}` : null;
    if (lowered && !excused(k)) problems.push(`optIns.${k} ${lowered}: opt-ins only go up, unless this pull request adds an exception for optIns.${k} (owner, reason, an expiry within ${OPT_IN_EXCEPTION_DAYS} days)`);
  }
  return problems;
}

// CODEOWNERS patterns (the subset projects use: "*", "/dir/", "dir/", "/file", "*.ext") that have owners.
export function codeowners(text) {
  return text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split(/\s+/)).filter((p) => p.length > 1 && p.slice(1).some((o) => o.startsWith("@") || o.includes("@")))
    .map(([pattern]) => pattern);
}
const globRe = (p) => new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*"));
export function covers(pattern, path) {
  // A catch-all ("*") doesn't count: each control file needs its own line, so deleting one is caught.
  if (pattern === "*" || pattern === "/*" || pattern === "**") return false;
  const anchored = pattern.startsWith("/"), p = pattern.replace(/^\//, "");
  const target = path.replace(/\/$/, "");
  const candidates = anchored ? [target] : target.split("/").map((_, i, a) => a.slice(i).join("/"));
  if (p.endsWith("/")) return candidates.some((c) => (c + "/").startsWith(p) || globRe(p).test(c + "/"));
  return candidates.some((c) => globRe(p + "$").test(c) || globRe(p + "/").test(c + "/"));
}
// The listed control files that exist in root and no CODEOWNERS pattern covers.
export function uncovered(root, list = CONTROL_FILES) {
  const f = join(root, ".github/CODEOWNERS");
  const patterns = existsSync(f) ? codeowners(readFileSync(f, "utf8")) : [];
  return list.filter((p) => existsSync(join(root, p))).filter((p) => !patterns.some((pat) => covers(pat, p)));
}

// What a change touches, for the Check workflow's summary: control files, and opt-in keys added or changed.
export function summary(root, baseRef) {
  const changed = execFileSync("git", ["diff", "--name-only", baseRef, "HEAD"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const touched = changed.filter((f) => CONTROL_FILES.some((c) => c.endsWith("/") ? f.startsWith(c) : f === c));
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
  ].join("\n\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "summary") {
  const root = join(fileURLToPath(import.meta.url), "..", "..");
  console.log(summary(root, process.argv[3] || "HEAD^1"));
}
