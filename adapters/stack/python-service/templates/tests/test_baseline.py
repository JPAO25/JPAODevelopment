"""Security baseline guards (core/security/security-baseline.md).

guard:secrets (rule 13): no keys, tokens or .env files in the repository, and .gitignore keeps .env out. It skips .git,
__pycache__, node_modules and dist at any depth, and a virtual environment (.venv or venv) only at the root and only when
.gitignore lists it. The patterns are the Node stacks' (tests/secrets.test.mjs), written so this file doesn't match
itself, so nothing is exempt. A file that isn't valid UTF-8 is still read. A false positive is fixed in the pattern, with
a reason, never by skipping the test.
guard:client-address (rule 5): no service code takes a caller's address from X-Forwarded-For, whose first entry the
caller chooses.
"""
import os
import re
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_ANYWHERE = {".git", "__pycache__", "node_modules", "dist", "assets"}
VENVS = {".venv", "venv"}
BINARY = re.compile(r"\.(png|jpe?g|webp|gif|ico|woff2?|pdf|zip|pyc)$", re.I)
# (pattern, what it is, a sample built in pieces so this file never contains one)
PATTERNS = [
    (re.compile(r"sb_secret_[A-Za-z0-9_-]{10,}"), "a Supabase secret key", "sb_" + "secret_" + "a" * 12),
    (re.compile(r"eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\."), "a JWT (a service-role key?)", "eyJhbGciOi" + "J" * 20 + "." + "k" * 20 + ".s"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "a private key", "-----BEGIN " + "RSA PRIVATE KEY" + "-----"),
    (re.compile(r"\bre_[A-Za-z0-9]{24,}\b"), "a Resend API key", "re" + "_" + "R" * 24),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"), "a GitHub token", "gh" + "p_" + "A" * 36),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "an AWS access key", "AK" + "IA" + "Z" * 16),
    (re.compile(r"\bsk_live_[A-Za-z0-9]{20,}\b"), "a Stripe live key", "sk_" + "live_" + "s" * 20),
    (re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{20,}\b"), "a Slack token", "xo" + "xb-" + "1" * 20),
    (re.compile(r"\bsk-(ant|proj|svcacct|admin|or)-(?=[A-Za-z_-]*[0-9])[A-Za-z0-9_-]{20,}"), "an AI model supplier's key", "sk" + "-ant-1" + "m" * 24),
    (re.compile(r"\bsk-[A-Za-z0-9]{20}T3Blbk[A-Za-z0-9]{20,}\b"), "an AI model supplier's older key", "sk" + "-" + "m" * 20 + "T3Blbk" + "m" * 22),
    (re.compile(r"\bhf_[A-Za-z0-9]{30,}\b"), "a model hub token", "hf" + "_" + "m" * 34),
]


def secret_findings(root):
    gi = os.path.join(root, ".gitignore")
    ignored = {l.strip().strip("/") for l in open(gi)} if os.path.exists(gi) else set()
    found = []
    for d, dirs, files in os.walk(root):
        top = os.path.abspath(d) == os.path.abspath(root)
        dirs[:] = [x for x in dirs if x not in SKIP_ANYWHERE and not (top and x in VENVS and x in ignored)]
        for f in files:
            rel = os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/")
            if BINARY.search(f):
                continue
            if re.search(r"(^|/)\.env(\.|$)", rel):
                found.append(f"{rel}: .env files never go in the repository")
                continue
            text = open(os.path.join(d, f), encoding="utf-8", errors="replace").read()
            found += [f"{rel} looks like it contains {what}" for rx, what, _ in PATTERNS if rx.search(text)]
    return found


class Baseline(unittest.TestCase):
    def test_the_secret_scanner_finds_every_pattern_and_skips_only_an_ignored_root_venv(self):
        with tempfile.TemporaryDirectory() as d:
            for sub in ("src", ".venv", "src/.venv", "venv"):
                os.makedirs(os.path.join(d, sub))
            open(os.path.join(d, ".gitignore"), "w").write(".env\n.venv/\n")
            for i, (_, _, sample) in enumerate(PATTERNS):
                open(os.path.join(d, "src", f"f{i}.txt"), "w").write(f'value = "{sample}"\n')
            open(os.path.join(d, ".env"), "w").write("X=1\n")
            key = PATTERNS[4][2]
            open(os.path.join(d, ".venv", "vendored.py"), "w").write(f'T = "{key}"\n')
            open(os.path.join(d, "src", ".venv", "hidden.py"), "w").write(f'T = "{key}"\n')
            open(os.path.join(d, "venv", "not_ignored.py"), "w").write(f'T = "{key}"\n')
            open(os.path.join(d, "src", "latin1.cfg"), "wb").write(b"\xe9 " + key.encode())
            found = secret_findings(d)
            for i, (_, what, _) in enumerate(PATTERNS):
                self.assertTrue(any(f.startswith(f"src/f{i}.txt") and what in f for f in found), f"missed {what}")
            for must in (".env:", "src/.venv/hidden.py", "venv/not_ignored.py", "src/latin1.cfg"):
                self.assertTrue(any(f.startswith(must) for f in found), f"missed {must}")
            self.assertFalse(any(f.startswith(".venv/") for f in found), "the ignored root .venv is skipped")

    def test_guard_secrets_no_secrets_in_the_repository(self):
        self.assertEqual(secret_findings(ROOT), [])
        gi = os.path.join(ROOT, ".gitignore")
        self.assertTrue(os.path.exists(gi) and ".env" in open(gi).read(), ".gitignore lists .env")

    def test_guard_client_address_never_from_x_forwarded_for(self):
        bad = []
        for d, dirs, files in os.walk(os.path.join(ROOT, "src")):
            dirs[:] = [x for x in dirs if x not in SKIP_ANYWHERE | VENVS]
            for f in files:
                if f.endswith(".py") and re.search(r"x[-_]forwarded[-_]for", open(os.path.join(d, f)).read(), re.I):
                    bad.append(os.path.relpath(os.path.join(d, f), ROOT))
        self.assertEqual(bad, [], "take the caller's address from the server (REMOTE_ADDR), never X-Forwarded-For")


if __name__ == "__main__":
    unittest.main()
