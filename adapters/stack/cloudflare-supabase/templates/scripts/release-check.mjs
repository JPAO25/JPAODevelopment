#!/usr/bin/env node
// Release's database check (playbook: the data-evolution standard; runbooks/release-and-rollback.md).
//
//   node scripts/release-check.mjs                       Release: staging and production match, section by section,
//                                                        and production's ledger fits the commit being released ($SHA)
//   node scripts/release-check.mjs --pre-apply <file> [--db-version N]
//                                                        before applying a migration to production (the apply-migration
//                                                        steps): a contract migration's timing, and the fingerprint file
//                                                        applied first when the database's version is older
//
// Each database answers its private fingerprint only through health() with its own token (HEALTH_TOKEN,
// STAGING_HEALTH_TOKEN): health() returns playbook_schema() under "schema" (db/schema-fingerprint.sql). It shows the two
// databases match each other; scripts/fn-fingerprint.mjs shows each matches the repository.
//
// A release tag is trusted only when its commit is on origin/production, which only the bot can write: a tag anyone
// else pushed can't make a contract migration look released.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE_VERSION = Number(/'version',\s*(\d+)/.exec(readFileSync(join(ROOT, "db/schema-fingerprint.sql"), "utf8"))?.[1] ?? 0);
const STEP = "apply db/schema-fingerprint.sql to both databases, point health() at playbook_schema(), then set optIns.schemaFingerprint in .playbook.json";
const SECTIONS = ["functions", "tables", "rls", "grants", "extensions", "ledger"];

// Compare what staging and production report. Returns { ok, lines }.
export function compareSchemas(p, s, { schemaFingerprint = false } = {}) {
  const oldP = !p?.version, oldS = !s?.version;
  if (oldP && oldS) {
    if (schemaFingerprint) return { ok: false, lines: [`Both databases report the old fingerprint (functions only), and optIns.schemaFingerprint is on: ${STEP}.`] };
    if (p?.fingerprint !== s?.fingerprint) return { ok: false, lines: [`The databases differ (functions only): production ${p?.fingerprint}, staging ${s?.fingerprint}. Usually a migration is on staging and not production yet: apply it to production, then run Release again.`] };
    return { ok: true, lines: [`The databases match: functions only (${p.items} items). To compare tables, row-level security, grants and the ledger too: ${STEP}.`] };
  }
  if (oldP !== oldS) return { ok: false, lines: [`${oldP ? "Production" : "Staging"} reports the old fingerprint and ${oldP ? "staging" : "production"} the new one: ${STEP}.`] };
  if (p.version !== s.version) return { ok: false, lines: [`The fingerprint versions differ (production ${p.version}, staging ${s.version}): apply db/schema-fingerprint.sql to the older one and point health() at it.`] };
  const lines = [];
  for (const k of SECTIONS) if ((p.sections ?? {})[k] !== (s.sections ?? {})[k]) lines.push(`differs: ${k}`);
  for (const f of new Set([...Object.keys(p.functions ?? {}), ...Object.keys(s.functions ?? {})])) if (p.functions?.[f] !== s.functions?.[f]) lines.push(`  function ${f}: ${p.functions?.[f] ? "production" : "-"} / ${s.functions?.[f] ? "staging" : "-"}${p.functions?.[f] && s.functions?.[f] ? " (bodies or grants differ)" : ""}`);
  if (lines.length) return { ok: false, lines: ["The databases differ:", ...lines, "Usually a migration is on staging and not production yet: apply it to production, then run Release again."] };
  return { ok: true, lines: [`The databases match in every section (${p.items} functions, fingerprint ${String(p.fingerprint).slice(0, 8)}…).`] };
}

// A migration's contract header: "-- contract: <expand number> after v<release>", read after dollar-quoted bodies are
// removed (so a header can't hide in a function body).
export const withoutBodies = (sql) => sql.replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, "''");
export function contractHeader(sql) {
  const m = /^--\s*contract:\s*(\d{3,})\s+after\s+v(\d+\.\d+\.\d+)\s*$/im.exec(withoutBodies(sql));
  return m ? { expand: m[1], release: m[2] } : null;
}
const semver = (v) => v.split(".").map(Number);
export const newer = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

// The trusted release tags: v* tags whose commit is on origin/production. git(args) runs git and returns stdout.
export function trustedReleases(git) {
  const tags = git(["tag", "-l", "v*"]).split("\n").map((t) => t.trim()).filter((t) => /^v\d+\.\d+\.\d+$/.test(t));
  return tags.filter((t) => { try { git(["merge-base", "--is-ancestor", `${t}^{commit}`, "origin/production"]); return true; } catch { return false; } }).map((t) => t.slice(1));
}
// The commit on main that a release shipped: the second parent of the tag's production merge (or the tag's commit).
export function releasedCommit(git, release) {
  try { return git(["rev-parse", `v${release}^{commit}^2`]).trim(); } catch { return git(["rev-parse", `v${release}^{commit}`]).trim(); }
}

// A contract migration may reach production only once production has a trusted release past the one it names.
export function timingProblems(header, trusted) {
  if (!header) return [];
  if (!trusted.includes(header.release)) return [`the contract names v${header.release}, which isn't a release on production`];
  if (!trusted.some((t) => newer(t, header.release))) return [`the contract waits for a release after v${header.release}: production's code may still need what it removes`];
  return [];
}

// Production's ledger against the released commit's migrations from the cutoff on. rows: [[n, file, contract]];
// files: [{ n, file }] in the commit; contains(release): the commit includes that release.
export function ledgerProblems({ rows, files, cutoff, contains }) {
  if (!rows) return { problems: [], warnings: ["production has no migration_ledger yet: apply db/schema-fingerprint.sql (the ledger isn't compared until then)"] };
  const have = new Map(rows.map(([n, file, contract]) => [Number(n), { file, contract }]));
  const want = files.filter((f) => f.n >= cutoff);
  const problems = [];
  for (const f of want) if (!have.has(f.n)) problems.push(`production is behind: ${f.file} isn't in its ledger (apply it, then release again)`);
  for (const [n, r] of have) {
    if (n < cutoff || files.some((f) => f.n === n)) continue;
    const m = /after\s+v(\d+\.\d+\.\d+)/.exec(r.contract ?? "");
    if (m && !contains(m[1])) problems.push(`production has contract migration ${r.file}, which needs v${m[1]}'s code, and this commit doesn't contain v${m[1]}: release a newer commit`);
  }
  return { problems, warnings: [] };
}

const sh = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const record = (ref) => { try { return JSON.parse(ref ? sh(["show", `${ref}:.playbook.json`]) : readFileSync(join(ROOT, ".playbook.json"), "utf8")); } catch { return {}; } };
const migrationsAt = (ref) => sh(["ls-tree", "--name-only", `${ref}:db/migrations`]).split("\n").map((f) => /^(\d{3,})_[\w]+\.sql$/.exec(f)).filter(Boolean).map((m) => ({ n: Number(m[1]), file: m[0] }));

async function schemaOf(name, token, env) {
  const e = env[name];
  if (!token) throw new Error(`no health token for ${name}`);
  const r = await fetch(`${e.database}/rest/v1/rpc/health`, { method: "POST", signal: AbortSignal.timeout(20000),
    headers: { apikey: e.publicKey, authorization: `Bearer ${e.publicKey}`, "content-type": "application/json" },
    body: JSON.stringify({ p_token: token }) });
  if (!r.ok) throw new Error(`${name} health(): HTTP ${r.status}`);
  const j = await r.json();
  if (!j.schema?.fingerprint) throw new Error(`${name} health() gave no schema (is its token right, and is the fingerprint applied?)`);
  return j.schema;
}

async function release() {
  const env = JSON.parse(readFileSync(join(ROOT, "config/environments.json"), "utf8"));
  const sha = process.env.SHA || "HEAD";
  const on = record(sha).optIns ?? record().optIns ?? {};
  const [p, s] = await Promise.all([schemaOf("production", process.env.HEALTH_TOKEN, env), schemaOf("staging", process.env.STAGING_HEALTH_TOKEN, env)]);
  const cmp = compareSchemas(p, s, { schemaFingerprint: on.schemaFingerprint === true });
  for (const l of cmp.lines) (cmp.ok ? console.log : console.error)(l);
  let ok = cmp.ok;
  if (!Number.isInteger(on.migrationGuardsFrom)) console.log("The ledger isn't compared: optIns.migrationGuardsFrom isn't set.");
  else if (p.version) {
    try { sh(["fetch", "--quiet", "origin", "production"]); } catch { /* the trusted-tag check below then trusts nothing */ }
    const trusted = trustedReleases(sh);
    const contains = (rel) => trusted.includes(rel) && (() => { try { sh(["merge-base", "--is-ancestor", releasedCommit(sh, rel), sha]); return true; } catch { return false; } })();
    const r = ledgerProblems({ rows: p.ledgerRows, files: migrationsAt(sha), cutoff: on.migrationGuardsFrom, contains });
    for (const w of r.warnings) console.log(w);
    for (const e of r.problems) console.error(e);
    if (r.problems.length) ok = false; else if (!r.warnings.length) console.log(`Production's ledger fits ${sha.slice(0, 7)}.`);
  }
  process.exit(ok ? 0 : 1);
}

// Before a migration reaches production: the database's fingerprint version, and a contract's timing.
export function preApplyProblems({ dbVersion, fileVersion = FILE_VERSION, header, trusted }) {
  const problems = [];
  if (dbVersion !== undefined && !(dbVersion >= fileVersion)) problems.push(`the database's fingerprint is version ${dbVersion}, the file's is ${fileVersion}: apply db/schema-fingerprint.sql first`);
  if (header) problems.push(...timingProblems(header, trusted));
  return problems;
}

function preApply(file, dbVersion) {
  const header = contractHeader(readFileSync(join(ROOT, file), "utf8"));
  const problems = [];
  let trusted = [];
  if (header) {
    try { sh(["fetch", "--quiet", "--tags", "origin", "production"]); } catch { problems.push("couldn't fetch production and the release tags, so the contract's timing can't be checked"); }
    trusted = trustedReleases(sh);
  }
  problems.push(...preApplyProblems({ dbVersion, header, trusted }));
  for (const p of problems) console.error(`Stop: ${p}.`);
  if (!problems.length) console.log(`${file}: ready to apply${header ? ` (contract after v${header.release}: production is past it)` : ""}.`);
  process.exit(problems.length ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--pre-apply");
  if (i > 0) {
    const v = process.argv.indexOf("--db-version");
    preApply(process.argv[i + 1], v > 0 ? Number(process.argv[v + 1]) : undefined);
  } else await release();
}
