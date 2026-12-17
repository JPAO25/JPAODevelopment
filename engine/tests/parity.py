"""Offline comparison against the ADR-0006 Python reference. Synthetic inputs only."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ENGINE = Path(__file__).resolve().parents[1]
ROOT = ENGINE.parent
BINARY = ENGINE / "target/debug/jpao-assess"
REFERENCE = "782e3c9dcbe64b1ad6c9e9b26ac68f0ca6deb05ecd37fdffa8b56dd985255a0c"
FIELDS = """components declared current recommended selected confidence reasons questions
limits sensitive kept conflicts obligations deferred ci policy version changes""".split()
MATCH = "declared recommended selected confidence reasons questions".split()
sys.path.insert(0, str(ROOT / "scripts/portable"))
import check
import project


def run_rust(**options):
    request = dict(schema=1, policy=1, description="", declared=[], observed=[], incomplete=False)
    request.update(options)
    result = subprocess.run([BINARY], input=json.dumps(request).encode(), capture_output=True,
                            timeout=5, env={})
    reply = json.loads(result.stdout)
    if result.returncode != (2 if "error" in reply else 0) or reply.get("preview_only") is not True:
        raise AssertionError("Unexpected process status or output")
    return reply


def fixtures(target, name):
    if name == "unknown":
        (target / "source.custom").write_text("hello")
    if name == "mixed":
        (target / "package.json").write_text('{"name":"accounts"}')
        (target / "backend").mkdir()
        (target / "backend/Cargo.toml").write_text('# payments')
    if name == "sensitive":
        (target / ".env").write_text("synthetic")
    if name == "incomplete":
        (target / "link").symlink_to("missing")
    if name in ("higher", "seed", "conflict"):
        fd = os.open(target, check.DIR_FLAGS)
        try:
            files, _, _ = project.plan_files(fd, {}, 2, False, [])
        finally:
            os.close(fd)
        for path, data in files.items():
            dest = target / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            dest.chmod(0o600)
        if name == "seed":
            (target / "AGENTS.md").write_text("Owner edit")
        if name == "conflict":
            (target / ".playbook/check.py").write_text("# local change")


CASES = {"blank": "", "unknown": "", "mixed": "offline prototype",
         "sensitive": "", "incomplete": "accounts", "higher": "offline",
         "seed": "", "conflict": "", "service": "public service with accounts",
         "payments": "PAYMENTS", "lower": "static site"}


def snapshot():
    result = {}
    for name, description in CASES.items():
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder).resolve()
            fixtures(target, name)
            ref = subprocess.run([ROOT / "jpao", "recommend", target, "--json",
                                  "--description", description], check=True,
                                 capture_output=True, timeout=10)
            data = json.loads(ref.stdout)
            result[name] = {key: data[key] for key in FIELDS}
    return result


class Parity(unittest.TestCase):
    def test_frozen_reference(self):
        # Pinned full allowlist digests detect changes outside the first Rust slice too.
        frozen = json.loads(Path(__file__).with_name("reference.json").read_text())
        self.assertEqual(frozen["commit"], REFERENCE)
        results = snapshot()
        self.assertEqual(frozen["digests"], {k: hashlib.sha256(check.encode(v)).hexdigest()
                                              for k, v in results.items()})
        for name, ref in results.items():
            with self.subTest(name=name):
                observed = sorted({fact for c in ref["components"].values() for fact in c["observed"]})
                reply = run_rust(description=CASES[name], current=ref["current"],
                                 incomplete=bool(ref["limits"]), observed=observed)
                self.assertEqual({k: reply[k] for k in MATCH}, {k: ref[k] for k in MATCH})

    def test_policy_and_facts(self):
        self.assertEqual(json.loads((ENGINE / "rules.json").read_text()),
                         json.loads(json.dumps(check.RULES)))
        for fact in check.RULES:
            with self.subTest(fact=fact):
                for declared, observed in [([fact], []), (["low-risk"], [fact]),
                                           ([], [fact]), ([], ["low-risk", fact]),
                                           ([fact], ["low-risk"])]:
                    inv = {"components": {".": {"observed": dict.fromkeys(observed)}}, "limits": []}
                    ref = check.assess(inv, declared)
                    result = run_rust(declared=declared, observed=observed)
                    for field in MATCH:
                        self.assertEqual(result[field], ref.get(field, ref["recommended"]))

    def test_unicode_cannot_silently_lower_risk(self):
        for text in ("STRİPE", "STRıPE", "PAYMENTS\u0301"):
            self.assertIn("money", check.facts(text))
            reply = run_rust(description=text)
            self.assertIn("error", reply)
            self.assertNotIn("recommended", reply)

    def test_tiers(self):
        for current in check.NAMES:
            for requested in check.NAMES:
                reply = run_rust(current=current, requested=requested)
                if check.NAMES.index(current) > check.NAMES.index(requested):
                    self.assertEqual(reply["error"], "below minimum")
                else:
                    self.assertEqual(reply["selected"], requested)


if __name__ == "__main__":
    unittest.main()
