// guard:migration-contract and guard:rls (playbook: the data-evolution standard; ADR-0001 rules 4 to 6).
// From optIns.migrationGuardsFrom on, every migration:
//   - that may break the release before it (a drop, rename, type change, new NOT NULL, revoke from a public role,
//     changed function signature, DDL through EXECUTE) starts with "-- contract: <expand NNN> after v<release>",
//     naming an earlier migration that shipped in that release;
//   - keeps row-level security on every table it makes, adds no policy off the allowlist, makes views run as the
//     caller, and revokes materialized views from the public roles;
//   - ends with its ledger line (scripts/migration-rules.mjs, ledgerLine), so Release can compare production's
//     ledger with the commit it ships.
// Earlier migrations are history and aren't read. With the key absent the guards skip and say so.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";
import { bodyOf } from "../scripts/fn-fingerprint.mjs";
import { MIGRATION_FILE, flagged, functionsIn, rlsProblems, ledgerLine, ledgerProblemsIn } from "../scripts/migration-rules.mjs";
import { contractHeader, trustedReleases, releasedCommit } from "../scripts/release-check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MDIR = join(ROOT, C.migrationsDir || "db/migrations");
const record = existsSync(join(ROOT, ".playbook.json")) ? JSON.parse(readFileSync(join(ROOT, ".playbook.json"), "utf8")) : {};
const CUTOFF = record.optIns?.migrationGuardsFrom;
const FILES = existsSync(MDIR) ? readdirSync(MDIR).filter((f) => MIGRATION_FILE.test(f)).sort().map((f) => ({ n: Number(MIGRATION_FILE.exec(f)[1]), file: f, sql: readFileSync(join(MDIR, f), "utf8") })) : [];
const GUARDED = Number.isInteger(CUTOFF) ? FILES.filter((f) => f.n >= CUTOFF) : [];
const skip = Number.isInteger(CUTOFF) ? false : "optIns.migrationGuardsFrom isn't set in .playbook.json";
const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

// A cutoff past the next migration would switch the guards off for the ones in between.
export function cutoffProblem(cutoff, numbers) {
  const next = Math.max(0, ...numbers) + 1;
  return Number.isInteger(cutoff) && cutoff > next ? `optIns.migrationGuardsFrom is ${cutoff}, but the next migration is ${next}: set it to ${next} or less` : null;
}
test("guard:migration-contract: the cutoff is no later than the next migration", () => {
  assert.equal(cutoffProblem(4, [1, 2, 3]), null);
  assert.equal(cutoffProblem(1, []), null);
  assert.ok(cutoffProblem(5, [1, 2, 3]));
  assert.ok(cutoffProblem(999, []));
  assert.equal(cutoffProblem(CUTOFF, FILES.map((f) => f.n)), null);
});

// The problems for one migration, given the function signatures earlier migrations define and the files before it.
export function contractProblems(f, earlierFns, earlierFiles) {
  const header = contractHeader(f.sql), why = flagged(f.sql, earlierFns), out = [];
  if (why.length && !header) out.push(`${f.file} may break the release before it, so it needs "-- contract: <expand NNN> after v<release>" (${why.join("; ")})`);
  if (header && !earlierFiles.some((e) => e.n === Number(header.expand))) out.push(`${f.file}: its contract names migration ${header.expand}, which isn't an earlier migration`);
  return out;
}

// ── Fixtures: the rules themselves ─────────────────────────────────────────────────────────────────────
const sigs = ["track(int,text)"];
const flags = (sql) => flagged(sql, sigs);

test("function fingerprints match literal names and preserve the most recent body", () => {
  const sql = `create or replace function public.foo() returns int language sql as $$ select 1 $$;
    create or replace function public.foo$1() returns int language sql as $$ select 2 $$;
    create or replace function public.FOO(x text default $$hello$$) returns int language sql as $tag$
      select 3;
    $tag$;
    create or replace function public."FOO"() returns int language sql as $$ select 5 $$;
    -- create or replace function public.foo() returns int language sql as $$ select 4 $$;`;
  assert.equal(bodyOf(sql, "foo"), "\n      select 3;\n    ");
  assert.equal(bodyOf(sql, '"FOO"'), " select 5 ");
  assert.equal(bodyOf(sql, "FOO$1"), " select 2 ");
  for (const name of ["fo.", "foo(", "foo$2", "unknown"]) assert.equal(bodyOf(sql, name), null);
});

test("guard:migration-contract: calls select only the matching literal function name", () => {
  const sql = "create function public.mig$1() returns void language plpgsql as $$ begin alter table items drop column note; end $$; ";
  assert.ok(flags(sql + 'select public."mig$1"();').length);
  assert.ok(flags(sql + "call MIG$1();").length);
  assert.deepEqual(flags(sql + "select mig$10();"), []);
  assert.deepEqual(flags(sql + "select 'mig$1()';"), []);
});

test("guard:migration-contract: the statements that may break the previous release are flagged", () => {
  for (const sql of [
    "alter table public.items drop column note;",
    "drop table public.old_items;",
    "alter table public.items rename column a to b;",
    "alter table public.items rename to things;",
    "alter table public.items alter column n type bigint;",
    "alter table public.items alter column n set not null;",
    "alter table public.items add column k text not null;",
    "alter table public.items add constraint k_len check (length(k) < 9);",
    "revoke select on public.items from anon;",
    "truncate public.items;",
    "drop function public.track(int, text);",
    "create or replace function public.track(p int) returns void language sql as $$ select 1 $$;",
    "do $$ begin execute 'alter table public.items drop column note'; end $$;",
    "-- a comment\nDROP   VIEW   public.v;",
    // Written without COLUMN, through strings, comments and other dollar tags, or inside a body that runs.
    "alter table items rename a to b;",
    "alter table items alter a type bigint using a::bigint;",
    "select '$$'; alter table items drop column note; select '$$';",
    "/* -- */ alter table items drop column note;",
    "create function public.f() returns int language sql as $f1$ select 1 $f1$; alter table items drop column note;",
    "do language plpgsql $$ begin execute 'drop table t'; end $$;",
    "do $$ begin drop table public.t; end $$;",
    "create function public.mig() returns void language plpgsql as $$ begin execute 'drop table t'; end $$; select public.mig();",
    "create function public.mig() returns void language plpgsql as $$ begin alter table items drop column note; end $$; select public.mig();",
    "alter table public.items set schema archive;",
    "alter function public.track(int, text) set schema archive;",
    "alter type mood rename value 'a' to 'b';",
    "alter table public.items rename constraint a to b;",
    'create or replace function "public"."track"(p int) returns void language sql as $$ select 1 $$;',
    "drop index items_k;",
  ]) assert.ok(flags(sql).length, `flagged: ${sql}`);
});

test("guard:migration-contract: expand-only statements and same-file replacements aren't flagged", () => {
  for (const sql of [
    "create table public.t (id int primary key);\nalter table public.t enable row level security;",
    "alter table public.items add column k text;",
    "alter table public.items add column k text not null default '';",
    "create index items_k on public.items (k);",
    "create or replace function public.track(p int, q text) returns void language sql as $$ select 1 $$;",
    "create or replace function public.f() returns void language sql as $$ drop table x $$;",
    "-- drop table public.items;\ncreate index i on public.items (id);",
    "create or replace view public.v with (security_invoker = true) as select 1;\ndrop view public.v;",
    "create or replace function public.g(p text) returns void language sql as $$ select 1 $$;\nrevoke execute on function public.g(text) from public, anon;",
    "create table public.t2 (id int);\nrevoke all on public.t2 from anon, authenticated;",
    "comment on column public.items.k is 'we will drop this later; rename it too';",
    "insert into public.settings (key, value) values ('mode', 'drop');",
    "create index items_k on public.items (k);\ndrop index items_k;",
    "create or replace function public.g2() returns void language plpgsql as $$ begin end $$;\ndo $$ declare f text; begin foreach f in array array['g2'] loop execute format('revoke execute on function public.%s from anon, authenticated', f); end loop; end $$;",
  ]) assert.deepEqual(flags(sql), [], `not flagged: ${sql}`);
  assert.ok(flags("create or replace view public.v as select 1;\ndrop view public.v cascade;").length, "cascade is flagged even on its own view");
});

test("guard:migration-contract: a header must name an earlier migration, and can't hide in a function body", () => {
  const earlier = [{ n: 2, file: "002_a.sql" }];
  const f = (sql) => ({ n: 3, file: "003_b.sql", sql });
  assert.deepEqual(contractProblems(f("-- contract: 002 after v1.4.0\nalter table public.items drop column note;"), sigs, earlier), []);
  assert.equal(contractProblems(f("alter table public.items drop column note;"), sigs, earlier).length, 1);
  assert.equal(contractProblems(f("-- contract: 009 after v1.4.0\nalter table public.items drop column note;"), sigs, earlier).length, 1);
  assert.equal(contractProblems(f("create function public.h() returns void language sql as $$\n-- contract: 002 after v1.4.0\n$$;\nalter table public.items drop column note;"), sigs, earlier).length, 1);
  assert.equal(contractHeader("-- contract: 002 after v1.4"), null, "the release has three numbers");
  assert.equal(contractHeader("create index i on t (a);\n-- contract: 002 after v1.4.0"), null, "only before the first statement");
  assert.equal(contractHeader("/*\n-- contract: 002 after v1.4.0\n*/ select 1;"), null, "not inside a block comment");
  assert.equal(contractHeader("-- contract: 2 after v1.4.0"), null, "the expand migration has its three digits");
  assert.deepEqual(contractHeader("--contract: 002 after v1.4.0"), { expand: "002", release: "1.4.0" });
});

test("guard:rls: every case of baseline rule 3", () => {
  const ok = (sql, allow) => assert.deepEqual(rlsProblems(sql, allow), [], sql);
  const bad = (sql, allow) => assert.ok(rlsProblems(sql, allow).length, sql);
  ok("create table public.t (id int);\nalter table public.t enable row level security;");
  bad("create table public.t (id int);");
  bad("create table public.t (id int);\nalter table public.other enable row level security;");
  bad("alter table public.t disable row level security;");
  bad("alter table public.t no force row level security;");
  bad("create policy read_all on public.t for select using (true);");
  ok("create policy read_all on public.t for select using (true);", ["read_all on t"]);
  bad("create view public.v as select 1;");
  ok("create view public.v with (security_invoker = true) as select 1;");
  bad("alter view public.v set (security_invoker = false);");
  bad("create materialized view public.mv as select 1;");
  bad("create materialized view public.mv as select 1;\nrevoke all on public.mv from anon;");
  ok("create materialized view public.mv as select 1;\nrevoke all on public.mv from anon, authenticated;");
  ok("create temp table scratch (id int);");
  ok("create function public.f() returns void language sql as $$ create table x (id int) $$;");
  bad("select * into public.leak from auth.users;");
  ok("select * into public.copy from public.items;\nalter table public.copy enable row level security;");
  bad("do $$ begin create table public.x (id int); end $$;");
  bad("alter table public.items owner to anon;");
  bad("alter view public.v reset (security_invoker);");
  bad("create view public.v as select 'security_invoker = true' as x from public.items;");
  bad("create recursive view public.v (n) as select 1;");
  bad("alter policy p on public.t using (true);");
  ok("create view public.v with (security_invoker) as select 1;");
});

test("guard:migration-contract: the ledger line is required, exact and last", () => {
  const body = "create index i on public.items (id);\n";
  assert.deepEqual(ledgerProblemsIn(body + ledgerLine(4, "004_i.sql", null), 4, "004_i.sql", null), []);
  const h = { expand: "002", release: "1.4.0" };
  assert.deepEqual(ledgerProblemsIn(body + ledgerLine(4, "004_i.sql", "002 after v1.4.0"), 4, "004_i.sql", h), []);
  assert.ok(ledgerProblemsIn(body, 4, "004_i.sql", null).length, "missing");
  assert.ok(ledgerProblemsIn(body + ledgerLine(5, "004_i.sql", null), 4, "004_i.sql", null).length, "wrong number");
  assert.ok(ledgerProblemsIn(body + ledgerLine(4, "004_i.sql", null), 4, "004_i.sql", h).length, "contract not recorded");
  assert.ok(ledgerProblemsIn(ledgerLine(4, "004_i.sql", null) + "\n" + body, 4, "004_i.sql", null).length, "not last");
  assert.ok(ledgerProblemsIn(body + ledgerLine(4, "004_i.sql", null).split("\n").slice(1).join("\n"), 4, "004_i.sql", null).length, "no guard");
  assert.ok(ledgerProblemsIn(body + "-- apply db/schema-fingerprint.sql first\n" + ledgerLine(4, "004_i.sql", null).split("\n").slice(1).join("\n"), 4, "004_i.sql", null).length, "a comment isn't the guard");
  assert.deepEqual(ledgerProblemsIn(body + ledgerLine(4, "004_i.sql", null) + "\n-- done\n", 4, "004_i.sql", null), [], "a trailing comment is fine");
});

// ── This project's migrations ──────────────────────────────────────────────────────────────────────────
test("guard:migration-contract: each migration from the cutoff on that may break the release before it says so", { skip }, () => {
  const problems = [];
  for (const f of GUARDED) {
    const earlier = FILES.filter((e) => e.n < f.n);
    problems.push(...contractProblems(f, earlier.flatMap((e) => functionsIn(e.sql)), earlier));
    problems.push(...ledgerProblemsIn(f.sql, f.n, f.file, contractHeader(f.sql)));
  }
  assert.deepEqual(problems, []);
});

test("guard:migration-contract: a contract's expand migration shipped in the release it names", { skip }, () => {
  const contracts = GUARDED.map((f) => ({ f, h: contractHeader(f.sql) })).filter((x) => x.h);
  if (!contracts.length) return;
  let trusted = [];
  try { trusted = trustedReleases(git); } catch { /* no git: below */ }
  if (!trusted.length) { console.log("- guard:migration-contract: no release tags on origin/production here, so contract timing wasn't checked (Release and the pre-apply step check it)"); return; }
  const problems = [];
  for (const { f, h } of contracts) {
    if (!trusted.includes(h.release)) { problems.push(`${f.file}: v${h.release} isn't a release on production`); continue; }
    const expand = FILES.find((e) => e.n === Number(h.expand));
    try { git(["cat-file", "-e", `${releasedCommit(git, h.release)}:${(C.migrationsDir || "db/migrations")}/${expand.file}`]); }
    catch { problems.push(`${f.file}: its expand migration ${expand.file} didn't ship in v${h.release}`); }
  }
  assert.deepEqual(problems, []);
});

test("guard:rls: tables keep row-level security, views run as the caller", { skip }, () => {
  assert.deepEqual(GUARDED.flatMap((f) => rlsProblems(f.sql, C.allowedPolicies ?? []).map((p) => `${f.file}: ${p}`)), []);
});
