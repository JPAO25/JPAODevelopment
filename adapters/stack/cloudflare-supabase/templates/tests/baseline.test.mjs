// Security baseline guard (playbook: security/security-baseline.md), on every pull request:
//   rule 1  every SECURITY DEFINER function a migration creates says who may call it, and only allowlisted
//           functions are granted to the public roles (Supabase grants EXECUTE to anon by default);
//   rule 4  public functions check a per-address limit first;
//   rule 5  no code takes a visitor's address from x-forwarded-for;
//   rule 13 no secrets in the repository, and .env stays out of git.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const MDIR = C.migrationsDir || "db/migrations";
const MIGRATIONS = existsSync(join(ROOT, MDIR)) ? readdirSync(join(ROOT, MDIR)).filter((f) => /^\d{3,}_.*\.sql$/.test(f)).sort() : [];
const strip = (sql) => sql.replace(/--.*$/gm, "");
const PUBLIC = new Set(C.publicFunctions), SIGNED_IN = new Set(C.signedInFunctions);

// For one migration: SECURITY DEFINER functions it creates without saying who may call them, and the
// functions it grants to anon or authenticated.
export function scanMigration(sql) {
  const s = strip(sql);
  const unstated = [], grantedAnon = [], grantedSignedIn = [];
  const loopRevokes = [...s.matchAll(/array\[([\s\S]*?)\]\s*loop\s*execute\s+format\('revoke execute on function public\.%s from anon/gi)].map((m) => m[1]);
  for (const m of s.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\([\s\S]*?\$\$/gi)) {
    const name = m[1];
    if (!/security\s+definer/i.test(m[0])) continue;
    const revoked = new RegExp(`revoke\\s+execute\\s+on\\s+function\\s+public\\.${name}\\s*\\([^;]*\\bfrom\\b[^;]*\\banon\\b`, "i").test(s)
      || loopRevokes.some((a) => a.includes(`'${name}(`));
    const granted = new RegExp(`grant\\s+execute\\s+on\\s+function\\s+public\\.${name}\\s*\\([^;]*\\bto\\b[^;]*\\b(anon|authenticated)\\b`, "i").test(s);
    if (!revoked && !granted) unstated.push(name);
  }
  for (const m of s.matchAll(/grant\s+execute\s+on\s+function\s+public\.([a-z_0-9]+)\s*\([^;]*?\)\s+to\s+([^;]*);/gi)) {
    if (/\banon\b/.test(m[2])) grantedAnon.push(m[1]);
    else if (/\bauthenticated\b/.test(m[2])) grantedSignedIn.push(m[1]);
  }
  return { unstated, grantedAnon, grantedSignedIn };
}

test("the scanner catches a function left callable by default, and a grant off the allowlist", () => {
  assert.deepEqual(scanMigration(`create or replace function public.admin_thing() returns void language sql security definer as $$ select 1 $$;`).unstated, ["admin_thing"]);
  assert.deepEqual(scanMigration(`create or replace function public.x(p jsonb) returns void language plpgsql security definer as $$ begin end $$;
    revoke execute on function public.x(jsonb) from public;
    revoke execute on function public.x(jsonb) from anon, authenticated;`).unstated, []);
  assert.deepEqual(scanMigration(`grant execute on function public.z(text) to anon, authenticated;`).grantedAnon, ["z"]);
});

test("rule 1: every SECURITY DEFINER function says who may call it, in the migration that creates it", () => {
  for (const f of MIGRATIONS) {
    const { unstated } = scanMigration(read(`${MDIR}/${f}`));
    assert.deepEqual(unstated, [], `${f} creates ${unstated.join(", ")} without revoking it from anon and authenticated (or granting it on purpose)`);
  }
});

test("rule 1: only allowlisted functions are granted to the public roles", () => {
  for (const f of MIGRATIONS) {
    const { grantedAnon, grantedSignedIn } = scanMigration(read(`${MDIR}/${f}`));
    for (const n of grantedAnon) assert.ok(PUBLIC.has(n), `${f} grants ${n} to anon: add it to publicFunctions only as a deliberate security decision`);
    for (const n of grantedSignedIn) assert.ok(PUBLIC.has(n) || SIGNED_IN.has(n), `${f} grants ${n} to authenticated: add it to signedInFunctions only on purpose`);
  }
});

test("rule 4: every public function checks a per-address limit first", () => {
  const all = MIGRATIONS.map((f) => strip(read(`${MDIR}/${f}`))).join("\n");
  for (const n of PUBLIC) {
    if (C.readGuardExempt.includes(n)) continue;
    const defs = [...all.matchAll(new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${n}\\s*\\([\\s\\S]*?\\$\\$[\\s\\S]*?\\$\\$`, "gi"))];
    assert.ok(defs.length, `${n} is defined in ${MDIR}`);
    const body = defs.at(-1)[0];
    assert.ok(C.readGuards.some((g) => body.includes(g)), `${n} must call one of ${C.readGuards.join(", ")}`);
  }
});

test("rule 5: no code takes a visitor's address from x-forwarded-for", () => {
  const files = [];
  const walk = (d) => { if (!existsSync(join(ROOT, d))) return; for (const n of readdirSync(join(ROOT, d))) { const p = `${d}/${n}`; statSync(join(ROOT, p)).isDirectory() ? walk(p) : files.push(p); } };
  C.edgeCodeFolders.forEach(walk);
  for (const f of files.filter((p) => /\.(m?js|ts)$/.test(p))) assert.ok(!/headers\.get\(\s*["']x-forwarded-for["']\s*\)/i.test(read(f)), `${f} reads x-forwarded-for: use cf-connecting-ip`);
  // In SQL, only the newest definition of each function counts: an older migration that a later one replaced is history.
  const latest = new Map();
  for (const f of MIGRATIONS) for (const m of strip(read(`${MDIR}/${f}`)).matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\([\s\S]*?\$\$([\s\S]*?)\$\$/gi)) latest.set(m[1], { f, body: m[2] });
  for (const [name, { f, body }] of latest) assert.ok(!/x-forwarded-for/i.test(body), `${name} (newest in ${f}) reads x-forwarded-for: use cf-connecting-ip`);
});

test("rule 13: no secrets in the repository", () => {
  const skip = /^(\.git|node_modules|dist|assets)$/, files = [];
  const walk = (d) => { for (const n of readdirSync(join(ROOT, d || "."))) { if (skip.test(n)) continue; const p = d ? `${d}/${n}` : n; statSync(join(ROOT, p)).isDirectory() ? walk(p) : files.push(p); } };
  walk("");
  const patterns = [
    [/sb_secret_[A-Za-z0-9_-]{10,}/, "a Supabase secret key"],
    [/eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./, "a JWT (a service-role key?)"],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key"],
    [/\bre_[A-Za-z0-9]{24,}\b/, "a Resend API key"],
    [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/, "a GitHub token"],
    [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key"],
    [/\bsk_live_[A-Za-z0-9]{20,}\b/, "a Stripe live key"],
  ];
  const self = "tests/baseline.test.mjs";
  for (const f of files.filter((p) => p !== self && !/\.(png|jpe?g|webp|gif|ico|woff2?|pdf|zip)$/i.test(p))) {
    if (/(^|\/)\.env(\.|$)/.test(f)) assert.fail(`${f}: .env files never go in the repository`);
    const text = read(f);
    for (const [re, what] of patterns) assert.ok(!re.test(text), `${f} looks like it contains ${what}`);
  }
  assert.ok(existsSync(join(ROOT, ".gitignore")) && read(".gitignore").includes(".env"), ".gitignore lists .env");
});
