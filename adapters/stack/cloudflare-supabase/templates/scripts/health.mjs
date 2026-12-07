#!/usr/bin/env node
// Health check (playbook: runbooks/live-site-check.md). For the hourly Health workflow, and for a person.
//
//   node scripts/health.mjs            print a report; exit 1 if anything is wrong
//   node scripts/health.mjs --json     the same, as JSON
//
// It checks that each live address answers 200 with the real page (its <title> names the product), that the key
// data file parses, that none of them is a Cloudflare Access / SSO sign-in page, and, when HEALTH_URL is set,
// asks the database's own health() report (with HEALTH_TOKEN for the detail).
// Set SITE, NAME and DATA_PATH below, or pass them as environment variables.

const SITE = process.env.SITE || "https://example.com";
const NAME = process.env.NAME || "Example";              // what the page title must contain
const DATA_PATH = process.env.DATA_PATH || "";             // e.g. /data/index.json; empty skips the data check
const HEALTH_URL = process.env.HEALTH_URL || "";          // e.g. https://<ref>.supabase.co/rest/v1/rpc/health
const PUBLIC_KEY = process.env.PUBLIC_KEY || "";          // the publishable key (public by design)
const TOKEN = process.env.HEALTH_TOKEN || "";
// Every fetch has a time limit (fail loud: a hanging server is a failure, not a wait).
const LIMIT = Number(process.env.FETCH_TIMEOUT_MS) || 20000;
const timed = (opts = {}) => ({ ...opts, signal: AbortSignal.timeout(LIMIT) });

const www = SITE.replace("://", "://www.");
export const isAccessPage = (html) => /cloudflareaccess\.com|Sign in ・ Cloudflare Access|Sign in · Cloudflare Access|cf-access/i.test(html);
export const titleOf = (html) => (/<title[^>]*>([^<]*)<\/title>/i.exec(html) || [])[1]?.trim() || "";

async function page(url) {
  try {
    const r = await fetch(url, timed({ redirect: "follow", headers: { "user-agent": "health-check" } }));
    const body = await r.text();
    if (isAccessPage(body)) return `${url}: shows a Cloudflare Access sign-in page. An Access app is on the live domain: delete it or fix its Subdomain`;
    if (!r.ok) return `${url}: HTTP ${r.status}`;
    if (!titleOf(body).includes(NAME)) return `${url}: the page title "${titleOf(body).slice(0, 60)}" isn't ${NAME}`;
    return null;
  } catch (e) { return `${url}: ${e.message}`; }
}

async function data(url) {
  try {
    const r = await fetch(url, timed());
    const body = await r.text();
    if (isAccessPage(body)) return `${url}: shows a Cloudflare Access sign-in page`;
    if (!r.ok) return `${url}: HTTP ${r.status}`;
    JSON.parse(body);
    return null;
  } catch (e) { return `${url}: ${e.message}`; }
}

async function database() {
  if (!HEALTH_URL) return [];
  try {
    const r = await fetch(HEALTH_URL, timed({ method: "POST", headers: { apikey: PUBLIC_KEY, authorization: `Bearer ${PUBLIC_KEY}`, "content-type": "application/json" }, body: JSON.stringify(TOKEN ? { p_token: TOKEN } : {}) }));
    const j = await r.json();
    if (!r.ok) return [`database health(): HTTP ${r.status}`];
    return j.ok ? [] : (j.problems || ["database health() is not ok"]).map((p) => `database: ${p}`);
  } catch (e) { return [`database health(): ${e.message}`]; }
}

export async function report() {
  const problems = [await page(SITE + "/"), await page(www + "/"), DATA_PATH ? await data(SITE + DATA_PATH) : null, ...(await database())].filter(Boolean);
  return { ok: problems.length === 0, at: new Date().toISOString(), problems };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await report();
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 2));
  else console.log(r.ok ? `${NAME} is healthy (${r.at})` : `${NAME} has problems:\n- ${r.problems.join("\n- ")}`);
  process.exit(r.ok ? 0 : 1);
}
