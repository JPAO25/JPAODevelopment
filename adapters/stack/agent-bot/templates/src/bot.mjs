#!/usr/bin/env node
// {{PROJECT}}: the scheduled run. Reads config/environments.json and config/sources.json, fetches each allowlisted
// source through the guard, keeps only clean items, and writes data/items.json. Fails loudly (exit code 1) on a
// budget overrun, a refused host, or an empty result: an empty run is a failure, not a quiet success.
//
//   node src/bot.mjs [--env staging|production] [--dry-run]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { budget, chainAllowed, cleanItem, hostAllowed, killed } from "./guard.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const log = (event, fields = {}) => process.stdout.write(JSON.stringify({ at: new Date().toISOString(), event, ...fields }) + "\n");

// One run, with its outside world passed in, so the tests drive it with stand-ins.
export async function run({ config, sources, fetchJson, now = new Date() }) {
  if (killed(config, process.env)) return { status: "stopped", items: [], reason: "kill switch is on" };
  const spend = budget(config.budget);
  const items = [];
  for (const source of sources.sources) {
    spend.fetch();
    const { chain, body } = await fetchJson(source.url, sources.allowlist);
    if (!chainAllowed(chain, sources.allowlist)) throw new Error(`refused: ${source.id} redirected off the allowlist`);
    spend.bytes(JSON.stringify(body).length);
    for (const raw of Array.isArray(body?.items) ? body.items : []) { const it = cleanItem(raw); if (it) items.push({ ...it, source: source.id }); }
  }
  if (items.length === 0) throw new Error("empty run: no clean items from any source");
  return { status: "ok", items, fetchedAt: now.toISOString() };
}

// Every address is checked before it is requested: a redirect off the allowlist is never followed, not just reported.
export async function realFetch(url, allowlist, fetchFn = fetch) {
  const chain = [url], check = (u) => { if (!hostAllowed(u, allowlist)) throw new Error(`refused: ${chain[0]} redirected off the allowlist, or isn't on it`); };
  check(url);
  let res = await fetchFn(url, { redirect: "manual" });
  for (let hops = 0; res.status >= 300 && res.status < 400 && hops < 5; hops++) {
    const next = new URL(res.headers.get("location"), chain.at(-1)).href;
    check(next);
    chain.push(next);
    res = await fetchFn(next, { redirect: "manual" });
  }
  if (!res.ok) throw new Error(`fetch failed: ${res.status} ${chain.at(-1)}`);
  return { chain, body: await res.json() };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2), env = args.includes("--env") ? args[args.indexOf("--env") + 1] : "staging";
  const config = readJson("config/environments.json")[env], sources = readJson("config/sources.json");
  try {
    const out = await run({ config, sources, fetchJson: realFetch });
    if (out.status === "stopped") { log("run.stopped", { env, reason: out.reason }); process.exit(0); }
    if (!args.includes("--dry-run")) writeFileSync(join(ROOT, "data/items.json"), JSON.stringify(out, null, 2) + "\n");
    log("run.ok", { env, items: out.items.length, dryRun: args.includes("--dry-run") });
  } catch (e) {
    log("run.failed", { env, error: e.message });
    process.exit(1);
  }
}
