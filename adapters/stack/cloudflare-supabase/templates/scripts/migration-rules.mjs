// How a migration is read by the migration guards (playbook: the data-evolution standard; ADR-0001 rules 4 to 6):
// guard:migration-contract (tests/migrations.test.mjs), guard:rls, and the ledger line each migration ends with.
// Comments and dollar-quoted bodies are set aside before statements are read, except that a DO block's body is
// searched for DDL run through EXECUTE.
import { withoutBodies } from "./release-check.mjs";

export const MIGRATION_FILE = /^(\d{3,})_[a-z0-9_]+\.sql$/;
const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
const objName = (s) => s.replace(/"/g, "").toLowerCase().replace(/^public\./, "");

// Statements, lower-cased, with comments and bodies removed.
export function statements(sql) {
  return withoutBodies(sql).replace(/--.*$/gm, "").split(";").map(norm).filter(Boolean);
}
const doBodies = (sql) => [...sql.matchAll(/\bdo\s+\$([A-Za-z_]*)\$([\s\S]*?)\$\1\$/gi)].map((m) => m[2]);

// A function's argument types, as a key: "f(int,text)".
export function signature(name, args) {
  const types = args.split(",").map((a) => a.replace(/\b(default\b|=).*$/is, "").trim()).filter(Boolean).map((a) => {
    const w = a.replace(/^(in|out|inout|variadic)\s+/i, "").split(/\s+/);
    return (w.length > 1 ? w.slice(1).join(" ") : w[0]).toLowerCase().replace(/^integer$|^int4$/, "int").replace(/^character varying$/, "varchar");
  });
  return `${objName(name)}(${types.join(",")})`;
}
export function functionsIn(sql) {
  return [...withoutBodies(sql).replace(/--.*$/gm, "").matchAll(/create\s+(?:or\s+replace\s+)?function\s+((?:public\.)?"?[a-z_0-9]+"?)\s*\(([^)]*)\)/gi)].map((m) => signature(m[1], m[2]));
}

// The statements that may break the previous release, so they need a contract header. earlier: the function
// signatures earlier migrations define.
export function flagged(sql, earlier = []) {
  const st = statements(sql), out = [];
  const created = {
    function: new Set(functionsIn(sql)),
    view: new Set(st.flatMap((s) => [...s.matchAll(/^create (?:or replace )?view ([\w."]+)/g)].map((m) => objName(m[1])))),
    trigger: new Set(st.flatMap((s) => [...s.matchAll(/^create (?:or replace )?(?:constraint )?trigger ([\w"]+)/g)].map((m) => objName(m[1])))),
    policy: new Set(st.flatMap((s) => [...s.matchAll(/^create policy ("?[^"]+"?|\S+) on ([\w."]+)/g)].map((m) => `${objName(m[1])} on ${objName(m[2])}`))),
    table: new Set(st.flatMap((s) => [...s.matchAll(/^create (?:unlogged )?table (?:if not exists )?([\w."]+)/g)].map((m) => objName(m[1])))),
  };
  for (const s of st) {
    const cascade = /\bcascade\b/.test(s);
    let m;
    if ((m = /^drop function (?:if exists )?([\w."]+)\s*\(([^)]*)\)/.exec(s))) {
      if (!cascade && created.function.has(signature(m[1], m[2]))) continue;
    } else if ((m = /^drop view (?:if exists )?([\w."]+)/.exec(s))) {
      if (!cascade && created.view.has(objName(m[1]))) continue;
    } else if ((m = /^drop trigger (?:if exists )?([\w"]+)/.exec(s))) {
      if (!cascade && created.trigger.has(objName(m[1]))) continue;
    } else if ((m = /^drop policy (?:if exists )?("?[^"]+"?|\S+) on ([\w."]+)/.exec(s))) {
      if (!cascade && created.policy.has(`${objName(m[1])} on ${objName(m[2])}`)) continue;
    }
    if ((m = /^revoke .* on (?:(?:table|function) )?([\w."]+)/.exec(s)) && /\bfrom\b.*\b(public|anon|authenticated)\b/.test(s)) {
      const target = objName(m[1]);
      const madeHere = created.table.has(target) || [...created.function].some((f) => f.startsWith(`${target}(`) || f === target) || created.view.has(target);
      if (madeHere && !cascade) continue;
      out.push(`revoke from a public role: ${s.slice(0, 80)}`); continue;
    }
    if (/\bdrop\b/.test(s)) out.push(`drop: ${s.slice(0, 80)}`);
    else if (/\brename (to|column)\b/.test(s)) out.push(`rename: ${s.slice(0, 80)}`);
    else if (/\balter column \S+ (set data )?type\b/.test(s)) out.push(`column type change: ${s.slice(0, 80)}`);
    else if (/\bset not null\b/.test(s)) out.push(`set not null: ${s.slice(0, 80)}`);
    else if (/\badd column\b.*\bnot null\b/.test(s) && !/\bdefault\b/.test(s)) out.push(`add column not null without a default: ${s.slice(0, 80)}`);
    else if (/\badd constraint\b/.test(s)) out.push(`add constraint: ${s.slice(0, 80)}`);
    else if (/^truncate\b/.test(s)) out.push(`truncate: ${s.slice(0, 80)}`);
    else if (cascade) out.push(`cascade: ${s.slice(0, 80)}`);
  }
  for (const b of doBodies(sql)) if (/\bexecute\b/i.test(b)) out.push("DDL run through EXECUTE in a DO block");
  const earlierByName = new Map();
  for (const sig of earlier) { const n = sig.split("(")[0]; earlierByName.set(n, [...(earlierByName.get(n) ?? []), sig]); }
  for (const sig of created.function) {
    const was = earlierByName.get(sig.split("(")[0]) ?? [];
    if (was.length && !was.includes(sig)) out.push(`function signature changes: ${was.join(", ")} → ${sig}`);
  }
  return out;
}

// Row-level security cases (baseline rule 3). allowedPolicies: "policy on table" names the project allows.
export function rlsProblems(sql, allowedPolicies = []) {
  const st = statements(sql), out = [];
  const enabled = new Set(st.flatMap((s) => [...s.matchAll(/^alter table (?:if exists )?(?:only )?([\w."]+) enable row level security/g)].map((m) => objName(m[1]))));
  const revokedFrom = (name, role) => st.some((s) => new RegExp(`^revoke .* on (?:table )?(?:public\\.)?"?${name}"? from .*\\b${role}\\b`).test(s));
  for (const s of st) {
    let m;
    if ((m = /^create (?:unlogged |temporary |temp )?table (?:if not exists )?([\w."]+)/.exec(s)) && !/^create temp/.test(s) && !enabled.has(objName(m[1]))) out.push(`table ${objName(m[1])} without row-level security in the same file`);
    if (/\bdisable row level security\b/.test(s)) out.push(`row-level security turned off: ${s.slice(0, 70)}`);
    if (/\bno force row level security\b/.test(s)) out.push(`row-level security no longer forced: ${s.slice(0, 70)}`);
    if ((m = /^create policy ("?[^"]+"?|\S+) on ([\w."]+)/.exec(s)) && !allowedPolicies.includes(`${objName(m[1])} on ${objName(m[2])}`)) out.push(`policy ${objName(m[1])} on ${objName(m[2])} isn't on the allowlist (tables keep row-level security with no policies)`);
    if ((m = /^create (?:or replace )?view ([\w."]+)/.exec(s)) && !/security_invoker\s*=\s*(true|on)\b/.test(s)) out.push(`view ${objName(m[1])} without security_invoker = true (it would read the tables as its owner)`);
    if (/^alter view .* set \(.*security_invoker\s*=\s*(false|off)\b/.test(s)) out.push(`a view switched to run as its owner: ${s.slice(0, 70)}`);
    if ((m = /^create materialized view (?:if not exists )?([\w."]+)/.exec(s))) {
      const n = objName(m[1]);
      if (!revokedFrom(n, "anon") || !revokedFrom(n, "authenticated")) out.push(`materialized view ${n} isn't revoked from anon and authenticated in the same file (it can't have row-level security)`);
    }
  }
  return out;
}

// The ledger line every migration from the cutoff on ends with, and the guard before it.
export function ledgerLine(n, file, contract) {
  return [
    "do $$ begin if to_regclass('public.migration_ledger') is null then raise exception 'apply db/schema-fingerprint.sql first'; end if; end $$;",
    `insert into public.migration_ledger (n, file, contract) values (${n}, '${file}', ${contract ? `'${contract}'` : "null"})`,
    "  on conflict (n) do update set file = excluded.file, contract = excluded.contract;",
  ].join("\n");
}
export function ledgerProblemsIn(sql, n, file, header) {
  const st = statements(sql);
  const last = st.at(-1) ?? "";
  const want = norm(`insert into public.migration_ledger (n, file, contract) values (${n}, '${file}', ${header ? `'${header.expand} after v${header.release}'` : "null"}) on conflict (n) do update set file = excluded.file, contract = excluded.contract`);
  const problems = [];
  if (last !== want) problems.push(`${file} must end with its ledger line:\n${ledgerLine(n, file, header ? `${header.expand} after v${header.release}` : null)}`);
  if (!/apply db\/schema-fingerprint\.sql first/.test(sql)) problems.push(`${file}: the ledger line needs its guard (raise 'apply db/schema-fingerprint.sql first' when the ledger is missing)`);
  return problems;
}
