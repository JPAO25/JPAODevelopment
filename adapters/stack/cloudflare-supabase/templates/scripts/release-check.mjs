#!/usr/bin/env node
// Release's database check (playbook: the data-evolution standard; runbooks/release-and-rollback.md).
//
//   node scripts/release-check.mjs                       Release: staging and production match, section by section,
//                                                        and production's ledger fits the commit being released ($SHA)
//   node scripts/release-check.mjs --pre-apply <file> --db-version N [--dump-at T --session-start T]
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
const STEP = "apply db/schema-fingerprint.sql and the health() change as docs/runbooks/migrations.md says (\"Turning on the schema fingerprint\"): staging first, production only with the owner's yes, then optIns.schemaFingerprint in .playbook.json";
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
  for (const [name, x] of [["production", p], ["staging", s]]) {
    const missing = SECTIONS.filter((k) => typeof x.sections?.[k] !== "string");
    if (missing.length) return { ok: false, lines: [`${name}'s fingerprint has no ${missing.join(", ")} section: apply db/schema-fingerprint.sql to it`] };
  }
  for (const k of SECTIONS) if (p.sections[k] !== s.sections[k]) lines.push(`differs: ${k}`);
  if (!lines.length && p.fingerprint !== s.fingerprint) lines.push("differs: the overall fingerprint, though every section matches");
  for (const f of new Set([...Object.keys(p.functions ?? {}), ...Object.keys(s.functions ?? {})])) if (p.functions?.[f] !== s.functions?.[f]) lines.push(`  function ${f}: ${p.functions?.[f] ? "production" : "-"} / ${s.functions?.[f] ? "staging" : "-"}${p.functions?.[f] && s.functions?.[f] ? " (bodies or grants differ)" : ""}`);
  if (lines.length) return { ok: false, lines: ["The databases differ:", ...lines, "Usually a migration is on staging and not production yet: apply it to production, then run Release again."] };
  return { ok: true, lines: [`The databases match in every section (${p.items} functions, fingerprint ${String(p.fingerprint).slice(0, 8)}…).`] };
}

// SQL read the way Postgres reads it: '…' strings (with '' and E'\…'), "…" identifiers, -- and nested /* */ comments,
// and $tag$ bodies. Returns the statements, each { text, bodies }: text with strings as '' and bodies as $$, comments
// removed and spaces collapsed (case kept); bodies the dollar-quoted texts in order. lead: the -- comments before the
// first statement.
export function lex(sql) {
  const out = [], lead = [];
  let text = "", bodies = [], i = 0;
  const push = () => { const t = text.replace(/\s+/g, " ").trim(); if (t) out.push({ text: t, bodies }); text = ""; bodies = []; };
  while (i < sql.length) {
    const c = sql[i], two = sql.slice(i, i + 2);
    if (two === "--") { const e = sql.indexOf("\n", i); const line = sql.slice(i, e < 0 ? sql.length : e); if (!out.length && !text.trim()) lead.push(line); text += " "; i = e < 0 ? sql.length : e; continue; }
    if (two === "/*") { let d = 1; i += 2; while (i < sql.length && d) { if (sql.startsWith("/*", i)) { d++; i += 2; } else if (sql.startsWith("*/", i)) { d--; i += 2; } else i++; } text += " "; continue; }
    if (c === "'") {
      const esc = /[eE]$/.test(text) && !/[\w$][eE]$/.test(text);
      i++;
      while (i < sql.length) { if (esc && sql[i] === "\\") { i += 2; continue; } if (sql[i] === "'") { if (sql[i + 1] === "'") { i += 2; continue; } i++; break; } i++; }
      text += "''"; continue;
    }
    if (c === '"') { const e = sql.indexOf('"', i + 1); const end = e < 0 ? sql.length : e + 1; text += sql.slice(i, end); i = end; continue; }
    if (c === "$" && !/[\w$]$/.test(text)) {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (m) { const e = sql.indexOf(m[0], i + m[0].length); const end = e < 0 ? sql.length : e; bodies.push(sql.slice(i + m[0].length, end)); text += " $$ "; i = e < 0 ? sql.length : e + m[0].length; continue; }
    }
    if (c === ";") { push(); i++; continue; }
    text += c; i++;
  }
  push();
  return Object.assign(out, { lead });
}
// The old name, kept for callers: the SQL with comments removed and every string and body as ''.
export const withoutBodies = (sql) => lex(sql).map((s) => s.text.replace(/\$\$/g, "''")).join(";\n");

// A migration's contract header: "-- contract: <expand number> after v<release>", among the comment lines before its
// first statement (so a header can't hide in a body, a string or the middle of the file).
export function contractHeader(sql) {
  for (const l of lex(sql).lead) {
    const m = /^--\s*contract:\s*(\d{3,})\s+after\s+v(\d+\.\d+\.\d+)\s*$/i.exec(l.trim());
    if (m) return { expand: m[1], release: m[2] };
  }
  return null;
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

// A contract migration may reach production only once production has a trusted release past the one it names: a
// higher version whose commit strictly descends from the named release's (a tag on an old commit doesn't count).
// after(t, r): t's commit descends from r's and isn't the same commit.
export function timingProblems(header, trusted, after = () => false) {
  if (!header) return [];
  if (!trusted.includes(header.release)) return [`the contract names v${header.release}, which isn't a release on production`];
  if (!trusted.some((t) => newer(t, header.release) && after(t, header.release))) return [`the contract waits for a release after v${header.release}: production's code may still need what it removes`];
  return [];
}
export const laterRelease = (git) => (t, r) => {
  try {
    const a = git(["rev-parse", `v${t}^{commit}`]).trim(), b = git(["rev-parse", `v${r}^{commit}`]).trim();
    if (a === b) return false;
    git(["merge-base", "--is-ancestor", b, a]);
    return true;
  } catch { return false; }
};

// Production's ledger against the released commit's migrations from the cutoff on. rows: [[n, file, contract]];
// files: [{ n, file }] in the commit; contains(release): the commit includes that release.
export function ledgerProblems({ rows, files, cutoff, contains }) {
  if (!rows) return { problems: [], warnings: ["production has no migration_ledger yet: apply db/schema-fingerprint.sql (the ledger isn't compared until then)"] };
  const have = new Map(rows.map(([n, file, contract]) => [Number(n), { file, contract }]));
  const want = files.filter((f) => f.n >= cutoff);
  const problems = [];
  for (const f of want) {
    if (!have.has(f.n)) problems.push(`production is behind: ${f.file} isn't in its ledger (apply it, then release again)`);
    else if (have.get(f.n).file !== f.file) problems.push(`production's ledger has ${have.get(f.n).file} as migration ${f.n}, and this commit has ${f.file}`);
  }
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
  else if (!p.version) {
    console.log("The ledger isn't compared: production reports the old fingerprint (apply db/schema-fingerprint.sql, then set optIns.schemaFingerprint).");
  } else {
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
// Under the nightly-dump exception (dumpException), a contract also needs a dump recorded after the apply session
// began: undoing a contract takes a restore.
export function preApplyProblems({ dbVersion, fileVersion = FILE_VERSION, header, trusted, after, dumpException = false, dumpAt, sessionStart }) {
  const problems = [];
  if (header && dumpException) {
    const d = Date.parse(dumpAt ?? ""), s = Date.parse(sessionStart ?? "");
    if (Number.isNaN(d) || Number.isNaN(s)) problems.push("a contract under the nightly-dump exception needs --dump-at (settings.last_dump_at) and --session-start: take a fresh dump first");
    else if (d < s) problems.push(`the last dump (${dumpAt}) is older than this session (${sessionStart}): run the Dump workflow, wait for it to record its time, then apply`);
  }
  if (!(dbVersion >= fileVersion)) problems.push(`the database's fingerprint is version ${dbVersion}, the file's is ${fileVersion}: apply db/schema-fingerprint.sql first`);
  if (header) problems.push(...timingProblems(header, trusted, after));
  return problems;
}

function preApply(file, dbVersion, dumpAt, sessionStart) {
  const header = contractHeader(readFileSync(join(ROOT, file), "utf8"));
  const problems = [];
  let trusted = [];
  if (header) {
    try { sh(["fetch", "--quiet", "--tags", "origin", "production"]); } catch { problems.push("couldn't fetch production and the release tags, so the contract's timing can't be checked"); }
    trusted = trustedReleases(sh);
  }
  const today = new Date().toISOString().slice(0, 10);
  const dumpException = (record().exceptions ?? []).some((e) => e?.rule === "backup.nightly-dump" && e.expires >= today);
  problems.push(...preApplyProblems({ dbVersion, header, trusted, after: laterRelease(sh), dumpException, dumpAt, sessionStart }));
  for (const p of problems) console.error(`Stop: ${p}.`);
  if (!problems.length) console.log(`${file}: ready to apply${header ? ` (contract after v${header.release}: production is past it)` : ""}.`);
  process.exit(problems.length ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--pre-apply");
  if (i > 0) {
    const v = process.argv.indexOf("--db-version");
    if (!process.argv[i + 1] || v < 0) { console.error("Usage: node scripts/release-check.mjs --pre-apply <file> --db-version <N> (N: select public.playbook_schema()->>'version', or 0 when the function doesn't exist yet)"); process.exit(1); }
    const arg = (k) => { const j = process.argv.indexOf(k); return j > 0 ? process.argv[j + 1] : undefined; };
    preApply(process.argv[i + 1], Number(process.argv[v + 1]), arg("--dump-at"), arg("--session-start"));
  } else await release();
}
