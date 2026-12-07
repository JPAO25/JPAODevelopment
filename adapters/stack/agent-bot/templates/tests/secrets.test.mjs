// Secret guard, guard:secrets (playbook: security/security-baseline.md, rule 13). No keys, tokens or .env files in
// the repository, and .gitignore keeps .env out. It skips only what git never holds or the build writes (.git,
// node_modules, dist, assets) and virtual environments (.venv). A false positive is fixed in the pattern, with a
// reason, never by skipping the test.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = /^(\.git|node_modules|dist|assets|\.venv)$/;
const BINARY = /\.(png|jpe?g|webp|gif|ico|woff2?|pdf|zip)$/i;
const SELF = "tests/secrets.test.mjs";
const PATTERNS = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, "a Supabase secret key"],
  [/eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./, "a JWT (a service-role key?)"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key"],
  [/\bre_[A-Za-z0-9]{24,}\b/, "a Resend API key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/, "a GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key"],
  [/\bsk_live_[A-Za-z0-9]{20,}\b/, "a Stripe live key"],
];

// Every problem in the tree under root: a .env file, or a file that looks like it holds a secret.
export function secretFindings(root) {
  const files = [], found = [];
  const walk = (d) => {
    for (const n of readdirSync(join(root, d || "."))) {
      if (SKIP.test(n)) continue;
      const p = d ? `${d}/${n}` : n;
      statSync(join(root, p)).isDirectory() ? walk(p) : files.push(p);
    }
  };
  walk("");
  for (const f of files.filter((p) => p !== SELF && !BINARY.test(p))) {
    if (/(^|\/)\.env(\.|$)/.test(f)) { found.push(`${f}: .env files never go in the repository`); continue; }
    const text = readFileSync(join(root, f), "utf8");
    for (const [re, what] of PATTERNS) if (re.test(text)) found.push(`${f} looks like it contains ${what}`);
  }
  return found;
}

test("the secret scanner finds a planted key and skips virtual environments", () => {
  const dir = mkdtempSync(join(tmpdir(), "secrets-"));
  mkdirSync(join(dir, "src")); mkdirSync(join(dir, ".venv"));
  const key = "gh" + "p_" + "A".repeat(36);
  writeFileSync(join(dir, "src", "config.js"), `const token = "${key}";\n`);
  writeFileSync(join(dir, ".venv", "vendored.py"), `TOKEN = "${key}"\n`);
  const found = secretFindings(dir);
  assert.equal(found.length, 1, found.join("; "));
  assert.match(found[0], /^src\/config\.js/);
});

test("guard:secrets: no secrets in the repository, and .gitignore keeps .env out", () => {
  assert.deepEqual(secretFindings(ROOT), []);
  assert.ok(existsSync(join(ROOT, ".gitignore")) && readFileSync(join(ROOT, ".gitignore"), "utf8").includes(".env"), ".gitignore lists .env");
});
