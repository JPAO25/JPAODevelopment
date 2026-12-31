#!/usr/bin/env node
// Builds the one self-contained page from src/ (playbook: the stack adapter's tech-stack.md).
//
//   node scripts/build.mjs           src/ → index.html (the committed copy, always production)
//   node scripts/build.mjs --check   fail if index.html isn't what src/ builds (npm run check, CI)
//   node scripts/build.mjs --site    index.html → dist/ for the hosting platform (SITE_ENV=staging for staging)
//
// The page's Content-Security-Policy allows exactly one inline script, by its hash, and only the hosts listed in
// HOSTS. Adding a host is a security decision: say why in the pull request.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const HOSTS = { connect: [], font: ["https://fonts.gstatic.com"], style: ["https://fonts.googleapis.com"], script: [] };

export const csp = (scriptHash) => [
  "default-src 'self'",
  `script-src 'self' 'sha256-${scriptHash}' ${HOSTS.script.join(" ")}`.trim(),
  `style-src 'self' 'unsafe-inline' ${HOSTS.style.join(" ")}`.trim(),
  `font-src 'self' ${HOSTS.font.join(" ")}`.trim(),
  `connect-src 'self' ${HOSTS.connect.join(" ")}`.trim(),
  "img-src 'self' data: https:", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join("; ");

// The theme's variables go before base.css; anything below /* @after-base */ goes after it.
export function readTheme(name = "default") {
  const t = read(`src/themes/${name}.css`), [vars, after = ""] = t.split("/* @after-base */");
  return { vars, after, fonts: (/@fonts (\S+)/.exec(t) || [])[1] };
}

export function build() {
  const theme = readTheme();
  const rev = createHash("sha256").update(["src/index.html", "src/core.js", "src/app.js", "src/styles/base.css", "src/themes/default.css"].map(read).join("\0")).digest("hex").slice(0, 8);
  const js = read("src/core.js") + "\n" + read("src/app.js").replace('const BUILD_INFO = { rev: "" }', `const BUILD_INFO={rev:"${rev}"}`);
  const hash = createHash("sha256").update(js).digest("base64");
  const fonts = theme.fonts ? `<link rel="stylesheet" href="${theme.fonts}">\n` : "";
  return read("src/index.html")
    .replace("<!--BUILD:CSP-->", () => `<meta http-equiv="Content-Security-Policy" content="${csp(hash)}">\n${fonts}`.trim())
    .replace("/*BUILD:CSS*/", () => theme.vars + "\n" + read("src/styles/base.css") + "\n" + theme.after)
    .replace("/*BUILD:JS*/", () => js);
}

// The commit being built, for the smoke test (scripts/smoke.mjs waits until the site serves it). The page's own rev is
// a hash of src/, so it can't tell two commits apart that differ only elsewhere. The build service's own variable is
// the fallback, for a checkout with no git.
export function builtCommit(env = process.env) {
  let sha = "";
  try { sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { sha = env.WORKERS_CI_COMMIT_SHA ?? ""; }
  return /^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 8) : "";
}

export const HEADERS = ["/*", "  X-Content-Type-Options: nosniff", "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
  "  Content-Security-Policy: frame-ancestors 'self'", "  Referrer-Policy: strict-origin-when-cross-origin",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()", ""].join("\n");

// SL_ENV is the setting's older name: a hosting build that still sets it must not come out as production.
export const siteEnv = (e = process.env) => e.SITE_ENV || e.SL_ENV || "production";

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = build();
  if (process.argv.includes("--check")) {
    const ok = existsSync(join(ROOT, "index.html")) && read("index.html") === out;
    if (!ok) { console.error("index.html is not what src/ builds: run node scripts/build.mjs and commit it"); process.exit(1); }
    console.log("index.html is up to date");
  } else if (process.argv.includes("--site")) {
    const env = siteEnv(), dist = join(ROOT, "dist");
    mkdirSync(dist, { recursive: true });
    let page = out;
    const commit = builtCommit();
    if (commit) page = page.replace("<title>", `<meta name="build-commit" content="${commit}">\n<title>`);
    else console.error("Warning: no commit to write into the page, so the smoke test can't recognise this build");
    if (env !== "production") page = page.replace("<title>", `<meta name="robots" content="noindex">\n<title>[${env[0].toUpperCase() + env.slice(1)}] `);
    writeFileSync(join(dist, "index.html"), page);
    writeFileSync(join(dist, "404.html"), page.replace(/<h1>[^<]*<\/h1>/, "<h1>Not found</h1>"));
    writeFileSync(join(dist, "_headers"), HEADERS);
    writeFileSync(join(dist, "robots.txt"), env === "production" ? "User-agent: *\nAllow: /\n" : "User-agent: *\nDisallow: /\n");
    console.log(`dist/ built for ${env}`);
  } else {
    writeFileSync(join(ROOT, "index.html"), out);
    console.log("index.html built");
  }
}
