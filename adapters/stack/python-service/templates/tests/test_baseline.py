"""Security baseline guards (core/security/security-baseline.md).

guard:secrets (rule 13): no keys, tokens or .env files in the repository, and .gitignore keeps .env out. It skips only
what git never holds (.git, __pycache__) and virtual environments (.venv, venv). A false positive is fixed in the
pattern, with a reason, never by skipping the test.
guard:client-address (rule 5): no service code takes a caller's address from X-Forwarded-For, whose first entry the
caller chooses.
"""
import os
import re
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {".git", "__pycache__", ".venv", "venv", "node_modules", "dist"}
BINARY = re.compile(r"\.(png|jpe?g|webp|gif|ico|woff2?|pdf|zip|pyc)$", re.I)
SELF = "tests/test_baseline.py"
PATTERNS = [
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "a private key"),
    (re.compile(r"eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\."), "a JWT"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"), "a GitHub token"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "an AWS access key"),
    (re.compile(r"\bsk_live_[A-Za-z0-9]{20,}\b"), "a Stripe live key"),
    (re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{20,}\b"), "a Slack token"),
]


def secret_findings(root):
    found = []
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if x not in SKIP]
        for f in files:
            rel = os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/")
            if rel == SELF or BINARY.search(f):
                continue
            if re.search(r"(^|/)\.env(\.|$)", rel):
                found.append(f"{rel}: .env files never go in the repository")
                continue
            try:
                text = open(os.path.join(d, f), encoding="utf-8").read()
            except UnicodeDecodeError:
                continue
            found += [f"{rel} looks like it contains {what}" for rx, what in PATTERNS if rx.search(text)]
    return found


class Baseline(unittest.TestCase):
    def test_the_secret_scanner_finds_a_planted_key_and_skips_virtual_environments(self):
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, "src"))
            os.makedirs(os.path.join(d, ".venv"))
            key = "gh" + "p_" + "A" * 36
            open(os.path.join(d, "src", "config.py"), "w").write(f'TOKEN = "{key}"\n')
            open(os.path.join(d, ".venv", "vendored.py"), "w").write(f'TOKEN = "{key}"\n')
            found = secret_findings(d)
            self.assertEqual(len(found), 1, found)
            self.assertTrue(found[0].startswith("src/config.py"))

    def test_guard_secrets_no_secrets_in_the_repository(self):
        self.assertEqual(secret_findings(ROOT), [])
        gi = os.path.join(ROOT, ".gitignore")
        self.assertTrue(os.path.exists(gi) and ".env" in open(gi).read(), ".gitignore lists .env")

    def test_guard_client_address_never_from_x_forwarded_for(self):
        bad = []
        for d, dirs, files in os.walk(os.path.join(ROOT, "src")):
            dirs[:] = [x for x in dirs if x not in SKIP]
            for f in files:
                if f.endswith(".py") and re.search(r"x[-_]forwarded[-_]for", open(os.path.join(d, f)).read(), re.I):
                    bad.append(os.path.relpath(os.path.join(d, f), ROOT))
        self.assertEqual(bad, [], "take the caller's address from the server (REMOTE_ADDR), never X-Forwarded-For")


if __name__ == "__main__":
    unittest.main()
