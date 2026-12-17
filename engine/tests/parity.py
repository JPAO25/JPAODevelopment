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
            discovery = discover(target, description=description)
            for key in DISCOVERY:
                if discovery[key] != data[key]:
                    raise AssertionError(f"{name}: discovery mismatch for {key}")
            code, rust = preview(target, "recommend", description=description)
            if code or any(rust[key] != data[key] for key in FIELDS):
                raise AssertionError(f"{name}: plan mismatch")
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
            self.assertEqual(reply["recommended"], "Advanced")

    def test_tiers(self):
        for current in check.NAMES:
            for requested in check.NAMES:
                reply = run_rust(current=current, requested=requested)
                if check.NAMES.index(current) > check.NAMES.index(requested):
                    self.assertEqual(reply["error"], "below minimum")
                else:
                    self.assertEqual(reply["selected"], requested)



def discover(target, *, refuse=False, **options):
    request = dict(schema=1, policy=1, **options)
    result = subprocess.run([BINARY, "discover", target], input=json.dumps(request).encode(),
                            timeout=15, env={}, capture_output=True)
    reply = json.loads(result.stdout)
    if result.returncode != (2 if refuse else 0) or result.stderr or not reply["preview_only"]:
        raise AssertionError(f"unexpected discovery response: {result.returncode} {reply.get('error')}")
    if "approval" in reply or "changes" in reply:
        raise AssertionError("unexpected plan")
    return reply


DISCOVERY = MATCH + ["components", "current", "limits", "sensitive", "entries", "bytesRead"]


class Discovery(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "repo"
        self.root.mkdir()

    def compare(self, description=""):
        ref = subprocess.run([ROOT / "jpao", "recommend", self.root, "--json",
                              "--description", description], capture_output=True,
                             check=True, timeout=15)
        data = json.loads(ref.stdout)
        actual = discover(self.root, description=description)
        for key in DISCOVERY:
            self.assertEqual(data[key], actual[key], key)
        self.assertEqual(actual["discovery_blocked"], bool(data["limits"] or data["sensitive"]))
        return actual

    def test_config(self):
        self.assertEqual(json.loads((ENGINE / "discovery.json").read_text()),
                         dict(manifests=check.MANIFESTS, skip=sorted(check.SKIP),
                              private=check.PRIVATE.pattern.decode(), protected=check.PROTECTED.pattern))

    def test_nested(self):
        for i, name in enumerate([*check.MANIFESTS, "lib.csproj"]):
            folder = self.root / f"app-{i}"
            folder.mkdir()
            (folder / name).write_text("accounts")
        sub = self.root / "app-0" / "nested" / "migrations"
        sub.mkdir(parents=True)
        (sub / "schema.sql").touch()
        (sub / "Dockerfile").touch()
        (self.root / "app-1" / "README.md").write_bytes(b"STR\xffIPE")
        (self.root / "node_modules").mkdir()
        (self.root / "node_modules" / "package.json").write_text("healthcare")
        report = self.compare("offline prototype")
        self.assertEqual(report["recommended"], "Advanced")
        self.assertIn("deploy", report["components"]["app-0"]["observed"])

    def test_no_traversal_or_execution(self):
        outside = self.root.parent / "outside"
        outside.mkdir()
        (outside / "README").write_text("payments")
        (self.root / "link").symlink_to(outside)
        os.mkfifo(self.root / "pipe")
        canary = self.root / "marker"
        script = self.root / "setup.py"
        script.write_text(f"#!/usr/bin/env python3\nopen({str(canary)!r},'w').close()")
        script.chmod(0o700)
        self.assertEqual(self.compare()["recommended"], "Foundation")
        self.assertFalse(canary.exists())
        alias = self.root.parent / "alias"
        alias.symlink_to(self.root)
        for path in (alias, alias / "link", self.root / ".." / "outside", Path(".")):
            discover(path, refuse=True)

    def test_secrets(self):
        token = "ghp_" + "Z"*40
        (self.root / token).touch()
        (self.root / ".env").write_text("secret")
        (self.root / "README").write_text("payments " + token)
        report = self.compare()
        self.assertEqual(len(report["sensitive"]), 3)
        self.assertNotIn(token, json.dumps(report))

    def test_limits(self):
        (self.root / "README").write_bytes(b"x"*65537)
        with (self.root / "large").open("wb") as file:
            file.truncate(check.MAX_FILE + 1)
        self.assertEqual(len(self.compare()["limits"]), 2)
        (self.root / Path(*["sub"]*25)).mkdir(parents=True)
        discover(self.root, refuse=True)

    def test_installed(self):
        fixtures(self.root, "higher")
        discover(self.root, requested="Foundation", refuse=True)
        discover(self.root, current="Foundation", refuse=True)
        discover(self.root, apply=True, refuse=True)
        record = self.root / ".playbook.json"
        data = json.loads(record.read_text())
        data["profile"] = "lightweight"
        record.write_text(json.dumps(data))
        (self.root / ".playbook/assessment.json").write_text('{"policy":1,"declared":["money"]}')
        self.assertEqual(self.compare()["selected"], "Advanced")
        record.write_text("{}")
        discover(self.root, refuse=True)
        record.unlink()
        record.symlink_to(self.root / "AGENTS.md")
        discover(self.root, refuse=True)

    def test_reserved_paths(self):
        fixtures(self.root, "higher")
        record = self.root / ".playbook.json"
        other = self.root / ".PLAYBOOK.JSON"
        record.rename(other)
        discover(self.root, refuse=True)
        other.rename(record)
        original = json.loads(record.read_text())
        for bad in (list(original.values()), dict(original, values=["1"]),
                    dict(original, adapters=["universal", "local"]),
                    dict(original, playbook="+1.0.0")):
            record.write_text(json.dumps(bad))
            discover(self.root, refuse=True)
        record.write_text(json.dumps(original))
        (self.root / ".playbook/assessment.json").write_text("[1, []]")
        discover(self.root, refuse=True)

    def test_git_metadata(self):
        git = self.root / ".git"
        git.mkdir()
        head = git / "HEAD"
        head.write_text("x"*1025)
        discover(self.root, refuse=True)
        head.unlink()
        head.symlink_to("missing")
        discover(self.root, refuse=True)
        head.unlink()
        head.write_text("ref: refs/heads/main\n")
        refs = git / "refs/heads"
        refs.mkdir(parents=True)
        (refs / "main").symlink_to("missing")
        discover(self.root, refuse=True)
        (refs / "main").unlink()
        self.compare()
        head.write_text("ref: refs/../config")
        discover(self.root, refuse=True)
        head.write_text("ref: refs/heads/main")
        (self.root / "bad\\dir").mkdir()
        discover(self.root, refuse=True)

    def test_unicode_version_floor(self):
        # U+1C89 became a letter in Unicode 16. The 3.11 reference treats it
        # as a boundary. Never miss the payment signal after a table upgrade.
        text = "payments\u1c89"
        self.assertEqual(run_rust(description=text)["selected"], "Advanced")
        (self.root / "README").write_text(text)
        self.assertEqual(discover(self.root)["selected"], "Advanced")

    def test_evidence_limits_and_worktrees(self):
        (self.root / ".git").write_text("gitdir: /ignored")
        self.assertTrue(self.compare()["discovery_blocked"])
        (self.root / ".git").unlink()
        for i in range(33):
            with (self.root / str(i)).open("wb") as f:
                f.truncate(check.MAX_FILE)
        discover(self.root, refuse=True)

    def test_unicode(self):
        for text in ["STRİPE", "STRıPE", "PAYMENTS\u0301", "ſtripe", "🍀payments",
                     "账户payments", "paymentsⅣ", "क payments!", "платежи", "signed🌐in"]:
            with self.subTest(text=text):
                self.compare(text)
        (self.root / "README.md").write_text("STRİPE")
        self.assertEqual(self.compare()["selected"], "Advanced")



def preview(target, action, **kwargs):
    request = dict(schema=1, policy=1, **kwargs)
    result = subprocess.run([BINARY, action, target], input=json.dumps(request).encode(),
                            capture_output=True, timeout=15, env={})
    data = json.loads(result.stdout)
    if (not data["preview_only"] or result.stderr
            or {"approval", "releasePlan", "candidate", "receipt", "applied"} & data.keys()):
        raise AssertionError("unsafe preview")
    return result.returncode, data


class Planning(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.target = Path(tmp.name).resolve()

    def compare(self, action, **kwargs):
        args = [ROOT / "jpao", action, self.target, "--json"]
        if kwargs.get("github"):
            args.append("--github")
        if "requested" in kwargs:
            args.extend(["--tier", kwargs["requested"]])
        for fact in kwargs.get("declared", []):
            args.extend(["--fact", fact])
        if "description" in kwargs:
            args.extend(["--description", kwargs["description"]])
        py = subprocess.run(args, capture_output=True, timeout=15)
        reference = json.loads(py.stdout)
        code, rust = preview(self.target, action, **kwargs)
        self.assertEqual(code, py.returncode, (rust.get("error"), reference.get("errors")))
        if code == 2:
            self.assertIn("error", rust)
            return rust
        fields = list(FIELDS)
        if action in ("check", "status", "doctor"):
            fields += ["controls", "errors", "installation", "release"]
            for control in reference["controls"]:
                control["evidence"] = None  # no signed candidate in preview
        for key in fields:
            if key in reference:
                self.assertEqual(reference[key], rust[key], key)
        return rust

    def test_catalog(self):
        import policy
        templates = json.loads((ENGINE / "templates.json").read_text())
        self.assertEqual(templates["gates"], [[k, *v] for k, v in policy.GATES.items()])
        seeds = [[p, data.decode()] for p, (data, mode) in project.templates(2, True, []).items()
                 if mode == "seed"]
        self.assertEqual(templates["seeds"], seeds)

    def test_first_install(self):
        for tier in check.NAMES:
            for ci in [False, True]:
                with self.subTest(tier=tier, ci=ci):
                    self.compare("init", requested=tier, github=ci, declared=["low-risk"])
                    self.assertEqual(list(self.target.iterdir()), [])
        self.compare("upgrade")
        self.compare("check")

    def test_scopes(self):
        for name in ("z", "a", "a/b", "a/c"):
            p = self.target / name
            p.mkdir(parents=True)
            (p / "package.json").write_text("payments")
        (self.target / "README").write_text("production database")
        self.compare("recommend")
        self.compare("reassess", description="payments", github=True)
        self.compare("doctor")

    def test_upgrade(self):
        fixtures(self.target, "seed")
        record = self.target / ".playbook.json"
        obj = json.loads(record.read_bytes())
        obj["values"]["project"] = "café 🐍"
        obj["exceptions"] = [{"expires": "2000-01-01"}]
        record.write_bytes(check.encode(obj))
        record.chmod(0o640)
        result = self.compare("upgrade", github=True, description="payments")
        self.assertIn("AGENTS.md", result["kept"])
        self.assertEqual(result["changes"][-1]["afterMode"], 0o640)
        self.assertIn("Expired exception", self.compare("check")["errors"])
        self.compare("promote", requested="Moderate")
        self.assertEqual(record.read_bytes(), check.encode(obj))

    def test_promotion_and_health(self):
        fd = os.open(self.target, check.DIR_FLAGS)
        try:
            files, _, _ = project.plan_files(fd, {}, 0, True, ["low-risk"])
        finally:
            os.close(fd)
        for path, data in files.items():
            dest = self.target / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            dest.chmod(0o600)
        for command in ["check", "doctor", "status"]:
            self.assertEqual(self.compare(command)["release"], "pending_review")
        (self.target / "README").write_text("medical records")
        self.assertIn("New risk requires a promotion preview", self.compare("check")["errors"])
        self.compare("promote", requested="Advanced")
        self.compare("status")

    def test_drift_and_risks(self):
        fixtures(self.target, "conflict")
        edited = self.target / ".playbook/check.py"
        self.assertTrue(self.compare("upgrade")["plan_blocked"])
        self.assertEqual(self.compare("doctor")["release"], "blocked")
        self.assertEqual(edited.read_text(), "# local change")
        edited.unlink()
        self.compare("check")
        risk = self.target / ".playbook/risk.md"
        risk.write_text(check.RISK_HEADER + "| A | High | Open | Dev | 2026-12-17 | Fix | Log |\n")
        self.assertIn("Resolve open Critical or High findings before release.", self.compare("check")["errors"])
        risk.write_text("invalid")
        self.compare("status")

    def test_splitlines(self):
        fixtures(self.target, "higher")
        risk = self.target / ".playbook/risk.md"
        for sep in ("\u2028", "\u0085", "\r", "\x1e"):
            risk.write_text(check.RISK_HEADER + f"| x{sep}y | Low | Closed | A | 2026-01-01 | Fix | OK |\n")
            self.assertIn("Missing or malformed risk register. Review every entry.",
                          self.compare("check")["errors"])

        risk.write_text(check.RISK_HEADER + "| X | Low | Closed | \x1f | 2026-01-01 | Fix | OK |\n")
        self.assertIn("Missing or malformed risk register. Review every entry.",
                      self.compare("check")["errors"])

    def test_unsupported_manifest(self):
        fixtures(self.target, "higher")
        path = self.target / ".playbook.json"
        record = json.loads(path.read_bytes())
        nested = [0] * 25000
        for _ in range(60):
            nested = [nested]
        for value in (nested, 1e-7, 2**80):
            path.write_text(json.dumps(dict(record, extra=value)))
            code, result = preview(self.target, "upgrade")
            self.assertEqual(code, 2)
            self.assertNotIn("changes", result)

    def test_deny(self):
        for action in ["host", "rollback", "resume", "host-rollback", "apply"]:
            self.assertEqual(preview(self.target, action)[0], 2)
        for opts in [dict(approve="x"), dict(proof="x"), dict(authorization="owner"),
                     dict(receipt="x"), dict(scan="x"), dict(description="offline")]:
            self.assertEqual(preview(self.target, "check", **opts)[0], 2)
        (self.target / ".github").symlink_to(self.target.parent)
        self.assertEqual(preview(self.target, "init", github=True)[0], 2)

    def test_sensitive(self):
        sentinel = "ghp_" + "x" * 40
        (self.target / "AGENTS.md").write_text(sentinel)
        p = self.compare("init")
        self.assertTrue(p["plan_blocked"])
        self.assertNotIn(sentinel, json.dumps(p))


if __name__ == "__main__":
    unittest.main()
