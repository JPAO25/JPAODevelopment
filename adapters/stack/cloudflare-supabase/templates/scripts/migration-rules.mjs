// How a migration is read by the migration guards (playbook: the data-evolution standard; ADR-0001 rules 4 to 6):
// guard:migration-contract (tests/migrations.test.mjs), guard:rls, and the ledger line each migration ends with.
// The SQL is read the way Postgres reads it (scripts/release-check.mjs, lex): strings, comments and dollar-quoted
// bodies can't hide a statement or fake one. Statements inside a DO block, or inside a function the same migration
// creates and then calls, count as the migration's own; DDL run through EXECUTE counts as a contract.
import { lex } from "./release-check.mjs";

export const MIGRATION_FILE = /^(\d{3,})_[a-z0-9_]+\.sql$/;
const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
const objName = (s) => s.replace(/"/g, "").toLowerCase().replace(/^public\./, "");
const NAME = String.raw`((?:"?public"?\.)?"?[\w$]+"?)`;
// plpgsql control words before a statement inside a body.
const inner = (t) => { let x = t, y; do { y = x; x = x.replace(/^(begin|then|else|loop|declare\b.*?\bbegin|if\b.*?\bthen|elsif\b.*?\bthen|end if|end loop|for\b.*?\bloop|exception when\b.*?\bthen)\s*/, ""); } while (x !== y); return x; };

// A function's argument types, as a key: "f(int,text)".
export function signature(name, args) {
  const types = args.split(",").map((a) => a.replace(/\b(default\b|=).*$/is, "").trim()).filter(Boolean).map((a) => {
    const w = a.replace(/^(in|out|inout|variadic)\s+/i, "").split(/\s+/);
    return (w.length > 1 ? w.slice(1).join(" ") : w[0]).toLowerCase().replace(/^integer$|^int4$/, "int").replace(/^character varying$/, "varchar");
  });
  return `${objName(name)}(${types.join(",")})`;
}
const FN = new RegExp(String.raw`^create (?:or replace )?function ${NAME}\s*\(([^)]*)\)`, "i");
const created = (sql) => lex(sql).map((s) => ({ ...s, fn: FN.exec(s.text) })).filter((s) => s.fn);
export function functionsIn(sql) { return created(sql).map((s) => signature(s.fn[1], s.fn[2])); }

// Every statement the migration runs: its own, plus those inside DO blocks and inside functions it creates and calls.
export function statements(sql) {
  const top = lex(sql), out = top.map((s) => ({ text: norm(s.text), bodies: s.bodies }));
  // Extract call identifiers once. Dollar signs and other name characters
  // have no pattern semantics in this lookup.
  const calls = new Set();
  for (const { text } of top) {
    if (!/^(select|perform|call)\b/i.test(text)) continue;
    let previous = "";
    for (const token of text.match(/"[^"]*"|[\w$]+|[^\s]/g) ?? []) {
      if (token === "(" && previous) calls.add(objName(previous));
      previous = token;
    }
  }
  const bodies = [
    ...top.filter((s) => /^do\b/i.test(s.text)).flatMap((s) => s.bodies),
    ...created(sql).filter((s) => calls.has(objName(s.fn[1]))).flatMap((s) => s.bodies),
  ];
  for (const b of bodies) for (const s of lex(b)) { const t = inner(norm(s.text)); if (t) out.push({ text: t, bodies: s.bodies }); }
  return out;
}

// EXECUTE in a DO block or a function this migration creates. The one pattern allowed: revoking or granting EXECUTE
// on a function (the baseline's loop over new functions), which guard:db-grants checks.
function dynamicDdl(sql) {
  const top = lex(sql);
  const bodies = [...top.filter((s) => /^do\b/i.test(s.text)).flatMap((s) => s.bodies), ...created(sql).flatMap((s) => s.bodies)];
  for (const b of bodies) for (const m of b.matchAll(/\bexecute\b\s*(?:format\s*\()?\s*('(?:[^']|'')*')?/gi)) {
    if (m[1] && /^'\s*(revoke|grant) execute on function\b/i.test(m[1])) continue;
    return ["DDL run through EXECUTE"];
  }
  return [];
}

// The statements that may break the previous release, so they need a contract header. earlier: the function
// signatures earlier migrations define. A drop of something made in the same file (without CASCADE) is not one; neither
// is a revoke on it. An index the previous release may rely on (a unique one, for ON CONFLICT) can't be told apart by
// its drop, so dropping an index made in another migration counts.
export function flagged(sql, earlier = []) {
  const st = statements(sql), out = [];
  const made = (re) => new Set(st.flatMap((s) => [...s.text.matchAll(re)].map((m) => objName(m[1]))));
  const madeHere = {
    function: new Set(functionsIn(sql)),
    view: made(new RegExp(String.raw`^create (?:or replace )?(?:temp(?:orary)? )?(?:recursive )?(?:materialized )?view (?:if not exists )?${NAME}`, "g")),
    trigger: made(/^create (?:or replace )?(?:constraint )?trigger ("?[\w$]+"?)/g),
    table: made(new RegExp(String.raw`^create (?:unlogged )?table (?:if not exists )?${NAME}`, "g")),
    index: made(new RegExp(String.raw`^create (?:unique )?index (?:concurrently )?(?:if not exists )?${NAME}`, "g")),
    policy: new Set(st.flatMap((s) => [...s.text.matchAll(new RegExp(String.raw`^create policy ("?[^"]+"?|\S+) on ${NAME}`, "g"))].map((m) => `${objName(m[1])} on ${objName(m[2])}`))),
  };
  const sameFile = (t) => {
    let m;
    if ((m = new RegExp(String.raw`^drop function (?:if exists )?${NAME}\s*\(([^)]*)\)`).exec(t))) return madeHere.function.has(signature(m[1], m[2]));
    if ((m = new RegExp(String.raw`^drop (?:materialized )?view (?:if exists )?${NAME}`).exec(t))) return madeHere.view.has(objName(m[1]));
    if ((m = /^drop trigger (?:if exists )?("?[\w$]+"?)/.exec(t))) return madeHere.trigger.has(objName(m[1]));
    if ((m = new RegExp(String.raw`^drop index (?:concurrently )?(?:if exists )?${NAME}`).exec(t))) return madeHere.index.has(objName(m[1]));
    if ((m = new RegExp(String.raw`^drop policy (?:if exists )?("?[^"]+"?|\S+) on ${NAME}`).exec(t))) return madeHere.policy.has(`${objName(m[1])} on ${objName(m[2])}`);
    if ((m = new RegExp(String.raw`^drop table (?:if exists )?${NAME}`).exec(t))) return madeHere.table.has(objName(m[1]));
    return false;
  };
  for (const { text: s } of st) {
    const cascade = /\bcascade\b/.test(s), cut = s.slice(0, 80);
    if (/^drop\b/.test(s)) { if (cascade || !sameFile(s)) out.push(`drop: ${cut}`); continue; }
    let m;
    if ((m = new RegExp(String.raw`^revoke .* on (?:(?:table|function|sequence) )?${NAME}`).exec(s)) && /\bfrom\b.*\b(public|anon|authenticated)\b/.test(s)) {
      const t = objName(m[1]);
      const here = madeHere.table.has(t) || madeHere.view.has(t) || [...madeHere.function].some((f) => f.startsWith(`${t}(`));
      if (!here || cascade) out.push(`revoke from a public role: ${cut}`);
      continue;
    }
    if (/^alter\b.*\bdrop\b(?! not null)/.test(s) && !/^alter (type|table)\b.*\bdrop (value|attribute)\b/.test(s)) out.push(`drop: ${cut}`);
    else if (/^alter\b.*\brename\b/.test(s)) out.push(`rename: ${cut}`);
    else if (/^alter\b.*\bset schema\b/.test(s)) out.push(`moved to another schema: ${cut}`);
    else if (/^alter table\b.*\balter (?:column )?("?[\w$]+"?) (?:set data )?type\b/.test(s)) out.push(`column type change: ${cut}`);
    else if (/^alter table\b.*\bset not null\b/.test(s)) out.push(`set not null: ${cut}`);
    else if (/^alter table\b.*\badd (constraint|primary key|unique|check|foreign key|exclude)\b/.test(s)) out.push(`add constraint: ${cut}`);
    else if (/^alter table\b.*\badd (?:column )?(?:if not exists )?("?[\w$]+"?) .*\bnot null\b/.test(s) && !/\bdefault\b/.test(s)) out.push(`add column not null without a default: ${cut}`);
    else if (/^alter type\b.*\b(drop|rename) (value|attribute)\b/.test(s)) out.push(`type change: ${cut}`);
    else if (/^truncate\b/.test(s)) out.push(`truncate: ${cut}`);
    else if (cascade) out.push(`cascade: ${cut}`);
  }
  out.push(...dynamicDdl(sql));
  const earlierByName = new Map();
  for (const sig of earlier) { const n = sig.split("(")[0]; earlierByName.set(n, [...(earlierByName.get(n) ?? []), sig]); }
  for (const sig of madeHere.function) {
    const was = earlierByName.get(sig.split("(")[0]) ?? [];
    if (was.length && !was.includes(sig)) out.push(`function signature changes: ${was.join(", ")} → ${sig}`);
  }
  return out;
}

// Row-level security cases (baseline rule 3). allowedPolicies: "policy on table" names the project allows.
export function rlsProblems(sql, allowedPolicies = []) {
  const st = statements(sql).map((s) => s.text), out = [];
  const enabled = new Set(st.flatMap((s) => [...s.matchAll(new RegExp(String.raw`^alter table (?:if exists )?(?:only )?${NAME} enable row level security`, "g"))].map((m) => objName(m[1]))));
  const revokedFrom = (name, role) => st.some((s) => new RegExp(String.raw`^revoke .* on (?:table )?(?:"?public"?\.)?"?${name}"? from .*\b${role}\b`).test(s));
  for (const s of st) {
    let m;
    if ((m = new RegExp(String.raw`^create (?:unlogged )?table (?:if not exists )?${NAME}`).exec(s)) && !enabled.has(objName(m[1]))) out.push(`table ${objName(m[1])} without row-level security in the same file`);
    if ((m = new RegExp(String.raw`^select\b(?:(?!\bfrom\b).)*?\binto (?!temp\b|temporary\b)(?:unlogged )?(?:table )?${NAME}`).exec(s)) && !enabled.has(objName(m[1]))) out.push(`table ${objName(m[1])} (select … into) without row-level security in the same file`);
    if (/\bdisable row level security\b/.test(s)) out.push(`row-level security turned off: ${s.slice(0, 70)}`);
    if (/\bno force row level security\b/.test(s)) out.push(`row-level security no longer forced: ${s.slice(0, 70)}`);
    if (/^alter\b.*\bowner to (anon|authenticated|public)\b/.test(s)) out.push(`a public role made an owner (an owner skips row-level security): ${s.slice(0, 70)}`);
    if ((m = new RegExp(String.raw`^(?:create|alter) policy ("?[^"]+"?|\S+) on ${NAME}`).exec(s)) && !allowedPolicies.includes(`${objName(m[1])} on ${objName(m[2])}`)) out.push(`policy ${objName(m[1])} on ${objName(m[2])} isn't on the allowlist (tables keep row-level security with no policies)`);
    if ((m = new RegExp(String.raw`^create (?:or replace )?(?:temp(?:orary)? )?(?:recursive )?view ${NAME}(?: \([^)]*\))?(?: with \(([^)]*)\))?`).exec(s)) && !/^create (or replace )?temp/.test(s)
      && !/(^|,)\s*security_invoker\s*(=\s*(true|on|1|yes)\s*)?(,|$)/.test(m[2] ?? "")) out.push(`view ${objName(m[1])} without security_invoker = true in its with (…) clause (it would read the tables as its owner)`);
    if (/^alter view .* set \(.*security_invoker\s*=\s*(false|off|0|no)\b/.test(s) || /^alter view .* reset \(.*security_invoker/.test(s)) out.push(`a view switched to run as its owner: ${s.slice(0, 70)}`);
    if ((m = new RegExp(String.raw`^create materialized view (?:if not exists )?${NAME}`).exec(s))) {
      const n = objName(m[1]);
      if (!revokedFrom(n, "anon") || !revokedFrom(n, "authenticated")) out.push(`materialized view ${n} isn't revoked from anon and authenticated in the same file (it can't have row-level security)`);
    }
  }
  return out;
}

// The ledger line every migration from the cutoff on ends with: the guard, then the insert, as its last two statements.
export function ledgerLine(n, file, contract) {
  return [
    "do $$ begin if to_regclass('public.migration_ledger') is null then raise exception 'apply db/schema-fingerprint.sql first'; end if; end $$;",
    `insert into public.migration_ledger (n, file, contract) values (${n}, '${file}', ${contract ? `'${contract}'` : "null"})`,
    "  on conflict (n) do update set file = excluded.file, contract = excluded.contract;",
  ].join("\n");
}
// The last two statements as written (comments dropped, spaces collapsed), split where lex splits them.
function lastTwo(sql) {
  const parts = [];
  let rest = sql;
  for (const s of lex(sql).slice(-2).reverse()) {
    const words = s.text.split(" ")[0];
    const at = rest.toLowerCase().lastIndexOf(words.toLowerCase());
    parts.unshift(rest.slice(at)); rest = rest.slice(0, at);
  }
  return parts.map((p) => norm(p.replace(/--[^\n]*/g, "")).replace(/;\s*$/, ""));
}
export function ledgerProblemsIn(sql, n, file, header) {
  const contract = header ? `${header.expand} after v${header.release}` : null;
  const line = ledgerLine(n, file, contract);
  const want = lastTwo(line), have = lastTwo(sql);
  return have.length === 2 && have[0] === want[0] && have[1] === want[1] ? [] : [`${file} must end with its ledger line, guard first:\n${line}`];
}
