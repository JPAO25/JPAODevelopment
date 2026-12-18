"""The Rust engine against the recorded results of the Python reference engine.

`reference.json` holds what the Python engine (retired in ADR-0006 stage 2) returned for
every case below, recorded once with `--record /path/to/python/jpao`. Each run compares
the Rust engine with it, so a change in behaviour shows up as a diff to review, never
silently. Only the engine identity and what's derived from it (plan IDs, release
candidates, audit records) and per-run values (paths, inode identity, snapshot) are
left out. Synthetic inputs only.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import unittest

ENGINE = Path(__file__).resolve().parents[1]
RUST = Path(os.environ.get("JPAO_RUST", ENGINE / "target/debug/jpao"))
REFERENCE = ENGINE / "tests/reference.json"
DERIVED = {"bundle", "approval", "candidate", "audit", "snapshot", "identity", "original"}

FIXTURES = {
    "blank": {},
    "unknown": {"source.custom": "hello"},
    "mixed": {"package.json": '{"name":"accounts"}', "backend/Cargo.toml": "# payments",
              "docs/README.md": "API with database", "db/migrations/001.sql": "create table t();"},
    "sensitive": {".env": "synthetic", "README.md": "api_key=" + "x" * 24},
    "incomplete": {},
    "unicode": {"README.md": "İnternal LOGIN for patiénts, health records", "app/go.mod": "module x"},
    "deploy": {"Dockerfile": "FROM scratch", "infra/main.tf": "", "wrangler.toml": ""},
    "git": {".git/HEAD": "ref: refs/heads/main\n", ".git/refs/heads/main": "a" * 40 + "\n"},
    "packed": {".git/HEAD": "ref: refs/heads/main\n", ".git/packed-refs": "b" * 40 + " refs/heads/main\n"},
    "large": {"README.md": "payments " + "x" * 70000},
    "risks": {".playbook/risk.md": "malformed"},
    "worktree": {},
}
DESCRIPTIONS = {"mixed": "offline prototype", "incomplete": "accounts", "git": "public service with accounts",
                "packed": "PAYMENTS", "worktree": "static site"}
COMMANDS = [("discover", []), ("recommend", ["--description", "{d}"]),
            ("init", ["--description", "{d}", "--show-files"]),
            ("init", ["--github", "--tier", "advanced", "--fact", "agent"]),
            ("reassess", []), ("status", []), ("check", []), ("upgrade", []),
            ("init", ["--tier", "foundation", "--description", "payments"])]
INSTALLS = [["--github", "--description", "service with user accounts and a database"], ["--tier", "advanced"], []]
REFUSALS = [("init", ["--approve", "f" * 64]), ("promote", []), ("rollback", []),
            ("init", ["--receipt", "{t}/inside"]), ("init", ["--tier", "foundation", "--fact", "money"])]


def build(target, name):
    for path, data in FIXTURES[name].items():
        dest = target / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(data)
    if name == "incomplete":
        (target / "link").symlink_to("missing")
    if name == "worktree":
        (target / ".git").write_text("gitdir: /elsewhere")


class Runner:
    def __init__(self, engine, tmp):
        self.engine, self.tmp = engine, tmp
        self.home = tmp / "home"
        self.home.mkdir(mode=0o700, exist_ok=True)

    def run(self, command, target, *args):
        result = subprocess.run([self.engine, command, target, "--json", *args], capture_output=True, text=True,
                                timeout=20, env=dict(os.environ, HOME=str(self.home)))
        return result.returncode, json.loads(result.stdout) if result.stdout else None

    def normal(self, code, report, target):
        if report is None:
            return [code, None]
        text = json.dumps({k: v for k, v in report.items() if k not in DERIVED}, sort_keys=True)
        if report.get("candidate"):
            text = text.replace(report["candidate"], "<candidate>")
        text = text.replace(str(target), "<target>").replace(str(self.home), "<home>")
        text = re.sub(r"/receipts/[0-9a-f]{16}-", "/receipts/<stem>-", text)
        return [code, compact(json.loads(text))]


def compact(value):
    """Long text (generated files, receipt copies) is stored as its SHA-256."""
    if isinstance(value, str) and len(value) > 400:
        return "sha256:" + hashlib.sha256(value.encode()).hexdigest()
    if isinstance(value, list):
        return [compact(v) for v in value]
    if isinstance(value, dict):
        return {k: compact(v) for k, v in value.items()}
    return value


def tree(target):
    out = {}
    for path in sorted(target.rglob("*")):
        if path.is_file():
            out[str(path.relative_to(target))] = [hashlib.sha256(path.read_bytes()).hexdigest(),
                                                  stat.S_IMODE(path.stat().st_mode)]
    return out


def results(engine):
    """Every case, normalized, in a stable order."""
    out = {}
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder).resolve()
        runner = Runner(engine, tmp)
        for name in FIXTURES:
            target = tmp / name
            target.mkdir()
            build(target, name)
            description = DESCRIPTIONS.get(name, "")
            for i, (command, args) in enumerate(COMMANDS):
                args = [a.replace("{d}", description) for a in args]
                out[f"{name}/{i}/{command}"] = runner.normal(*runner.run(command, target, *args), target)
        for i, args in enumerate(INSTALLS):
            target = tmp / f"install-{i}"
            target.mkdir()
            (target / "README.md").write_text("Notes")
            _, plan = runner.run("init", target, *args)
            done = runner.run("init", target, *args, "--approve", plan["approval"])
            out[f"install-{i}/apply"] = runner.normal(*done, target)
            out[f"install-{i}/tree"] = tree(target)
            receipt = json.loads(Path(done[1]["receipt"]).read_text())
            out[f"install-{i}/receipt-contents"] = compact(receipt["contents"])
            for command in ("status", "check", "doctor", "upgrade"):
                out[f"install-{i}/{command}"] = runner.normal(*runner.run(command, target), target)
            _, undo = runner.run("rollback", target, "--receipt", done[1]["receipt"])
            undone = runner.run("rollback", target, "--receipt", done[1]["receipt"], "--approve", undo["approval"])
            out[f"install-{i}/rollback"] = runner.normal(*undone, target)
            out[f"install-{i}/after-rollback"] = tree(target)
        target = tmp / "refusals"
        target.mkdir()
        (target / "link").symlink_to(tmp)
        for i, (command, args) in enumerate(REFUSALS):
            args = [a.replace("{t}", str(target)) for a in args]
            out[f"refusal-{i}/{command}"] = runner.normal(*runner.run(command, target, *args), target)
    return out


class Reference(unittest.TestCase):
    maxDiff = None

    def test_same_as_reference(self):
        expected = json.loads(REFERENCE.read_text())
        actual = results(RUST)
        self.assertEqual(sorted(expected), sorted(actual))
        for key in expected:
            with self.subTest(case=key):
                self.assertEqual(expected[key], actual[key])


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--record":
        recorded = results(Path(sys.argv[2]).resolve())
        # One case per line: compact, and a changed case shows as one changed line.
        lines = [f"{json.dumps(k)}: {json.dumps(v, sort_keys=True, separators=(',', ':'))}" for k, v in sorted(recorded.items())]
        REFERENCE.write_text("{\n" + ",\n".join(lines) + "\n}\n")
        print("Recorded", REFERENCE)
    else:
        unittest.main()
