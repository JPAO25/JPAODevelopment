#!/usr/bin/env node
// Release's database check (playbook: runbooks/release-and-rollback.md): staging and production must have the
// same schema fingerprint before production is released. Each database answers its private fingerprint only
// through health() with its own token (HEALTH_TOKEN, STAGING_HEALTH_TOKEN). It shows the two databases match each
// other; scripts/fn-fingerprint.mjs shows each matches the repository.
//
// The database side (a migration): a security-definer function, revoked from anon/authenticated, returning
//   jsonb_build_object('fingerprint', md5(string_agg(proname || md5(prosrc) || proacl::text, ',' order by proname)), 'items', count(*))
// over public functions, which health(p_token) includes when the token matches (compared by digest).
import { readFileSync } from "node:fs";

const env = JSON.parse(readFileSync(new URL("../config/environments.json", import.meta.url), "utf8"));
async function fingerprint(name, token) {
  const e = env[name];
  if (!token) throw new Error(`no health token for ${name}`);
  const r = await fetch(`${e.database}/rest/v1/rpc/health`, { method: "POST",
    headers: { apikey: e.publicKey, authorization: `Bearer ${e.publicKey}`, "content-type": "application/json" },
    body: JSON.stringify({ p_token: token }) });
  if (!r.ok) throw new Error(`${name} health(): HTTP ${r.status}`);
  const j = await r.json();
  if (!j.schema?.fingerprint) throw new Error(`${name} health() gave no schema fingerprint (is the fingerprint migration applied?)`);
  return j.schema;
}
const [p, s] = await Promise.all([fingerprint("production", process.env.HEALTH_TOKEN), fingerprint("staging", process.env.STAGING_HEALTH_TOKEN)]);
if (p.fingerprint !== s.fingerprint) {
  console.error(`The databases differ: production ${p.fingerprint} (${p.items} items), staging ${s.fingerprint} (${s.items} items).`);
  if (p.functions && s.functions) for (const k of new Set([...Object.keys(p.functions), ...Object.keys(s.functions)])) if (p.functions[k] !== s.functions[k]) console.error(`  differs: ${k}`);
  console.error("Usually a migration is on staging and not production yet: apply it to production, then run Release again.");
  process.exit(1);
}
console.log(`The databases match (${p.items} items, fingerprint ${p.fingerprint.slice(0, 8)}…).`);
