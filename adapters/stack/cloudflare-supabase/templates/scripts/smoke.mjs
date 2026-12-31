#!/usr/bin/env node
// Smoke test starter (playbook: core/process/ci-standard.md and the release skill). It opens a deployed
// site in a real browser and checks what a visitor depends on, tied to ONE exact commit: it waits until the site
// says it was built from this checkout's commit, so a pass means "this commit works there", which Release can rely on.
//
//   node scripts/smoke.mjs --env staging|production [--no-wait] [--wait 900]
//
// Needs Playwright, installed by the workflow only from tools/browser's lockfile: npm ci --prefix tools/browser --ignore-scripts,
// ln -s tools/browser/node_modules node_modules, npx --no-install playwright install chromium
// Staging behind Cloudflare Access: set CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET (a service token). They are
// sent to the staging host ONLY, never to the database, fonts or anything else the page loads.
// The browser sends Global Privacy Control, so the app never counts the test as a visit.
import { execSync } from "node:child_process";
import { missingHeaders } from "./site-headers.mjs";

const ENVS = { production: "https://example.com", staging: "https://staging.example.com" };   // edit
const NAME = "Example";                                                                      // in every <title>
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const env = arg("--env", "staging"), base = ENVS[env];
const waitS = process.argv.includes("--no-wait") ? 0 : Number(arg("--wait", 900));
if (!base) { console.error(`--env must be one of ${Object.keys(ENVS).join(", ")}`); process.exit(2); }

// The commit the page should come from: `build.mjs --site` writes it in as <meta name="build-commit" content="…">.
const REV = execSync("git rev-parse --short=8 HEAD").toString().trim();
const revOf = (html) => (/<meta name="build-commit" content="([0-9a-f]{8})[0-9a-f]*">/.exec(html) || [])[1];

const { chromium } = await import("playwright");
const browser = await chromium.launch();
const host = new URL(base).host;
const ctx = await browser.newContext({ extraHTTPHeaders: { "Sec-GPC": "1" } });
if (process.env.CF_ACCESS_CLIENT_ID) {
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.host !== host) return route.continue();
    return route.continue({ headers: { ...route.request().headers(), "CF-Access-Client-Id": process.env.CF_ACCESS_CLIENT_ID, "CF-Access-Client-Secret": process.env.CF_ACCESS_CLIENT_SECRET } });
  });
}
const page = await ctx.newPage();
const fail = async (msg) => { console.error(`✗ ${env}: ${msg}`); await browser.close(); process.exit(1); };
const ok = (msg) => console.log(`✓ ${msg}`);

// 1. Wait until the site serves this commit (stop at once on an Access page: the token is missing or wrong).
const until = Date.now() + waitS * 1000;
for (;;) {
  const r = await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  const html = await page.content();
  if (/Cloudflare Access/i.test(await page.title())) await fail("shows a Cloudflare Access sign-in page (check the service token in the environment)");
  if (r && r.ok() && (waitS === 0 || revOf(html) === REV)) break;
  if (Date.now() > until) await fail(`still serving ${revOf(html) || "an unknown build"}, not ${REV}, after ${waitS}s`);
  await new Promise((s) => setTimeout(s, 20000));
}
ok(`serves ${REV}`);

// 2. The pages a visitor depends on, each with its security headers. Edit the list for the project; an admin page is
// ["/admin/", NAME, { admin: true }].
for (const [path, must, kind] of [["/", NAME] /*, ["/about/", NAME] */]) {
  const r = await page.goto(base + path, { waitUntil: "networkidle" });
  if (!r || !r.ok()) await fail(`${path}: HTTP ${r && r.status()}`);
  if (!(await page.title()).includes(must)) await fail(`${path}: title "${await page.title()}"`);
  const missing = missingHeaders(await r.allHeaders(), kind);
  if (missing.length) await fail(`${path}: missing or weakened header: ${missing.join("; ")}`);
  ok(path);
}
const nf = await page.goto(base + "/no-such-page-" + Date.now());
if (!nf || nf.status() !== 404) await fail(`a missing page answers ${nf && nf.status()}, not 404`);
ok("404");

// 3. A real flow, leaving nothing behind (example: save an item, find it, remove it). Fill in for the project.
// await page.click('[data-save]'); await page.goto(base + "/my-list/"); ...; await page.click('[data-remove]');

await browser.close();
console.log(`${env} passed the smoke test for ${REV}`);
