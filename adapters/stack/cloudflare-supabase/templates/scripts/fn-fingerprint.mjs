#!/usr/bin/env node
// (Playbook: runbooks/migrations.md.) What a database's functions should look like, from the repository: for each function, the newest migration
// that defines it and the md5 of its body as Postgres stores it (pg_proc.prosrc). Compare with the live database
// after applying a migration (docs/runbooks/migrations.md):
//
//   node scripts/fn-fingerprint.mjs track_event read_items
//   select proname, md5(prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
//    where n.nspname = 'public' and proname in ('track_event', 'read_items') order by 1;
//
// Equal md5s mean the database runs exactly the repository's text, comments included. A different md5 means
// the migration wasn't applied, an older one was, or the text was changed on the way in.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MIGRATION_FILE } from "./migration-rules.mjs";
import { lex } from "./release-check.mjs";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");

// The body between the dollar quotes of `create or replace function public.<name>(...)`, as prosrc keeps it.
export function bodyOf(sql, name) {
  // The lexer keeps dollar-quoted bodies byte-for-byte and skips SQL comments.
  // Match only fixed syntax and compare the requested name as data.
  const identifier = (s) => s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s.toLowerCase();
  const wanted = identifier(name);
  let last = null;
  for (const { text, bodies } of lex(sql)) {
    const header = /^create or replace function public\.("[\w$]+"|[\w$]+)\s*\(/i.exec(text);
    if (!header || identifier(header[1]) !== wanted) continue;
    const body = /\bas\s+\$\$/i.exec(text);
    if (!body) continue;
    const defaults = text.slice(0, body.index).split("$$").length - 1;
    if (bodies[defaults] !== undefined) last = bodies[defaults];
  }
  return last;
}

// For each name: the newest migration that defines it, its body's md5 and length.
export function fingerprints(names, dir = DIR) {
  const files = readdirSync(dir).filter((f) => MIGRATION_FILE.test(f)).sort();
  return names.map((name) => {
    let from = null, body = null;
    for (const f of files) { const b = bodyOf(readFileSync(join(dir, f), "utf8"), name); if (b != null) { from = f; body = b; } }
    return body == null ? { name, from: null, md5: null, len: 0 }
      // nosemgrep: js-weak-hash -- it must equal the database's own md5(prosrc); nothing trusts it as a signature
      : { name, from, md5: createHash("md5").update(body).digest("hex"), len: body.length };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2);
  if (!names.length) { console.log("Usage: node scripts/fn-fingerprint.mjs <function> [<function> ...]"); process.exit(1); }
  for (const r of fingerprints(names)) console.log(r.from ? `${r.name}\t${r.md5}\t${r.len}\t${r.from}` : `${r.name}\tnot defined in db/migrations`);
}
