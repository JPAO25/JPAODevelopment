// Secret guard, guard:secrets (playbook: security/security-baseline.md, rule 13). No keys, tokens or .env files in
// the repository, and .gitignore keeps .env out. It skips .git, node_modules, dist and assets at any depth (as before),
// and a virtual environment (.venv or venv) only at the root and only when .gitignore lists it. The patterns are
// written so this file doesn't match itself, so nothing is exempt. tests/test_baseline.py on the Python stack uses the
// same patterns. A false positive is fixed in the pattern, with a reason, never by skipping the test.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_ANYWHERE = /^(\.git|node_modules|dist|assets)$/;
const VENVS = new Set([".venv", "venv"]);
const BINARY = /\.(png|jpe?g|webp|gif|ico|woff2?|pdf|zip)$/i;
// [pattern, what it is, a sample built in pieces so this file never contains one]
const PATTERNS = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, "a Supabase secret key", "sb_" + "secret_" + "a".repeat(12)],
  [/eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./, "a JWT (a service-role key?)", "eyJhbGciOi" + "J".repeat(20) + "." + "k".repeat(20) + ".s"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key", "-----BEGIN " + "RSA PRIVATE KEY" + "-----"],
  [/\bre_[A-Za-z0-9]{24,}\b/, "a Resend API key", "re" + "_" + "R".repeat(24)],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/, "a GitHub token", "gh" + "p_" + "A".repeat(36)],
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key", "AK" + "IA" + "Z".repeat(16)],
  [/\bsk_live_[A-Za-z0-9]{20,}\b/, "a Stripe live key", "sk_" + "live_" + "s".repeat(20)],
  [/\bxox[baprs]-[A-Za-z0-9-]{20,}\b/, "a Slack token", "xo" + "xb-" + "1".repeat(20)],
  [/\bsk-(ant|proj|svcacct|admin|or)-(?=[A-Za-z_-]*[0-9])[A-Za-z0-9_-]{20,}/, "an AI model supplier's key", "sk" + "-ant-1" + "m".repeat(24)],
  [/\bsk-[A-Za-z0-9]{20}T3Blbk[A-Za-z0-9]{20,}\b/, "an AI model supplier's older key", "sk" + "-" + "m".repeat(20) + "T3Blbk" + "m".repeat(22)],
  [/\bhf_[A-Za-z0-9]{30,}\b/, "a model hub token", "hf" + "_" + "m".repeat(34)],
];

// Every problem in the tree under root: a .env file, or a file that looks like it holds a secret.
export function secretFindings(root) {
  const ignored = existsSync(join(root, ".gitignore")) ? readFileSync(join(root, ".gitignore"), "utf8").split("\n").map((l) => l.trim().replace(/^\/|\/$/g, "")) : [];
  const files = [], found = [];
  const walk = (d) => {
    for (const n of readdirSync(join(root, d || "."))) {
      if (SKIP_ANYWHERE.test(n) || (!d && VENVS.has(n) && ignored.includes(n))) continue;
      const p = d ? `${d}/${n}` : n;
      statSync(join(root, p)).isDirectory() ? walk(p) : files.push(p);
    }
  };
  walk("");
  for (const f of files.filter((p) => !BINARY.test(p))) {
    if (/(^|\/)\.env(\.|$)/.test(f)) { found.push(`${f}: .env files never go in the repository`); continue; }
    const text = readFileSync(join(root, f), "utf8");
    for (const [re, what] of PATTERNS) if (re.test(text)) found.push(`${f} looks like it contains ${what}`);
  }
  return found;
}

test("the secret scanner finds every pattern and a .env file, and skips only an ignored root virtual environment", () => {
  const dir = mkdtempSync(join(tmpdir(), "secrets-"));
  try {
    for (const d of ["src", ".venv", "src/.venv", "venv"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, ".gitignore"), ".env\n.venv/\n");
    PATTERNS.forEach(([, , sample], i) => writeFileSync(join(dir, "src", `f${i}.txt`), `value = "${sample}"\n`));
    writeFileSync(join(dir, ".env"), "X=1\n");
    writeFileSync(join(dir, ".venv", "vendored.py"), `T = "${PATTERNS[4][2]}"\n`);
    writeFileSync(join(dir, "src", ".venv", "hidden.js"), `const t = "${PATTERNS[4][2]}";\n`);
    writeFileSync(join(dir, "venv", "not-ignored.py"), `T = "${PATTERNS[4][2]}"\n`);
    const found = secretFindings(dir);
    PATTERNS.forEach(([, what], i) => assert.ok(found.some((f) => f.startsWith(`src/f${i}.txt`) && f.includes(what)), `missed ${what}`));
    assert.ok(found.some((f) => f.startsWith(".env:")), "missed the .env file");
    assert.ok(found.some((f) => f.startsWith("src/.venv/hidden.js")), "a .venv below the root must be scanned");
    assert.ok(found.some((f) => f.startsWith("venv/not-ignored.py")), "a venv .gitignore doesn't list must be scanned");
    assert.ok(!found.some((f) => f.startsWith(".venv/")), "the ignored root .venv is skipped");
    assert.equal(secretFindings(join(dir, "src")).length, 0 + PATTERNS.length + 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("guard:secrets: no secrets in the repository, and .gitignore keeps .env out", () => {
  assert.deepEqual(secretFindings(ROOT), []);
  assert.ok(existsSync(join(ROOT, ".gitignore")) && readFileSync(join(ROOT, ".gitignore"), "utf8").includes(".env"), ".gitignore lists .env");
});
