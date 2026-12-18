"""Rust engine against the Python reference, field by field. Synthetic inputs only.

Every command runs through both engines on the same tree. Outputs must match
except the engine identity (`bundle`) and what is derived from it: plan IDs,
release candidates and audit records. Installs run on twin trees and must
leave identical files, modes and receipts.
"""
import json
import os
import re
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest

ENGINE = Path(__file__).resolve().parents[1]
ROOT = ENGINE.parent
RUST = Path(os.environ.get("JPAO_RUST", ENGINE / "target/debug/jpao"))
PYTHON = Path(os.environ.get("JPAO_PYTHON", ROOT / "jpao"))
DERIVED = {"bundle", "approval", "candidate", "audit"}


def normalize(report, *pairs):
    text = json.dumps({k: v for k, v in report.items() if k not in DERIVED}, sort_keys=True)
    # Automatic receipts are named after the target and its identity.
    text = re.sub(r"/receipts/[0-9a-f]{16}-", "/receipts/<stem>-", text)
    candidate = report.get("candidate")
    if candidate:
        text = text.replace(candidate, "<candidate>")
    for old, new in pairs:
        text = text.replace(old, new)
    return json.loads(text)


def fixtures(target, name):
    files = {
        "unknown": {"source.custom": "hello"},
        "mixed": {"package.json": '{"name":"accounts"}', "backend/Cargo.toml": "# payments",
                  "docs/README.md": "API with database", "db/migrations/001.sql": "create table t();"},
        "sensitive": {".env": "synthetic", "README.md": "api_key=" + "x" * 24},
        "unicode": {"README.md": "İnternal LOGIN for patiénts, health records", "app/go.mod": "module x"},
        "deploy": {"Dockerfile": "FROM scratch", "infra/main.tf": "", "wrangler.toml": ""},
        "git": {".git/HEAD": "ref: refs/heads/main\n", ".git/refs/heads/main": "a" * 40 + "\n"},
        "packed": {".git/HEAD": "ref: refs/heads/main\n", ".git/packed-refs": "b" * 40 + " refs/heads/main\n"},
        "large": {"README.md": "payments " + "x" * 70000},
        "risks": {".playbook/risk.md": "malformed"},
    }.get(name, {})
    for path, data in files.items():
        dest = target / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(data)
    if name == "incomplete":
        (target / "link").symlink_to("missing")
    if name == "worktree":
        (target / ".git").write_text("gitdir: /elsewhere")


CASES = {"blank": "", "unknown": "", "mixed": "offline prototype", "sensitive": "",
         "incomplete": "accounts", "unicode": "", "deploy": "", "git": "public service with accounts",
         "packed": "PAYMENTS", "large": "", "risks": "", "worktree": "static site"}


class Parity(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.home = self.tmp / "home"
        self.home.mkdir(mode=0o700)

    def run_engine(self, engine, command, target, *args):
        result = subprocess.run([engine, command, target, "--json", *args], capture_output=True, text=True,
                                timeout=20, env=dict(os.environ, HOME=str(self.home)))
        return result.returncode, json.loads(result.stdout)

    def same(self, command, target, *args):
        py_code, py = self.run_engine(PYTHON, command, target, *args)
        rs_code, rs = self.run_engine(RUST, command, target, *args)
        self.assertEqual(py_code, rs_code, (command, args, py.get("errors"), rs.get("errors")))
        self.assertEqual(normalize(py), normalize(rs), (command, args))
        return py, rs

    def test_previews(self):
        for name, description in CASES.items():
            with self.subTest(fixture=name):
                target = self.tmp / name
                target.mkdir()
                fixtures(target, name)
                for command, args in [("discover", []), ("recommend", ["--description", description]),
                                      ("init", ["--description", description, "--show-files"]),
                                      ("init", ["--github", "--tier", "advanced", "--fact", "agent"]),
                                      ("reassess", []), ("status", []), ("check", []),
                                      ("upgrade", []), ("init", ["--tier", "foundation", "--description", "payments"])]:
                    self.same(command, target, *args)

    def install(self, engine, target, *args):
        _, plan = self.run_engine(engine, "init", target, *args)
        code, done = self.run_engine(engine, "init", target, *args, "--approve", plan["approval"])
        self.assertEqual(code, 0, done.get("errors"))
        return done

    def tree(self, target):
        out = {}
        for path in sorted(target.rglob("*")):
            if path.is_file():
                out[str(path.relative_to(target))] = (path.read_bytes(), stat.S_IMODE(path.stat().st_mode))
        return out

    def test_install_status_and_rollback(self):
        for args in [["--github", "--description", "service with user accounts and a database"],
                     ["--tier", "advanced"], []]:
            with self.subTest(args=args):
                py_t, rs_t = self.tmp / "py", self.tmp / "rs"
                for t in (py_t, rs_t):
                    shutil.rmtree(t, ignore_errors=True)
                    t.mkdir()
                    (t / "README.md").write_text("Notes")
                py = self.install(PYTHON, py_t, *args)
                rs = self.install(RUST, rs_t, *args)
                pairs = [(str(py_t), "<t>"), (str(rs_t), "<t>"), (py["identity"], "<id>"), (rs["identity"], "<id>")]
                receipts = [(py["receipt"], "<r>"), (rs["receipt"], "<r>")]
                self.assertEqual(normalize(py, *pairs, *receipts), normalize(rs, *pairs, *receipts))
                self.assertEqual(self.tree(py_t), self.tree(rs_t))
                py_r = json.loads(Path(py["receipt"]).read_text())
                rs_r = json.loads(Path(rs["receipt"]).read_text())
                self.assertEqual(py_r["contents"], rs_r["contents"])
                for command in ("status", "check", "doctor", "upgrade"):
                    a = normalize(self.run_engine(PYTHON, command, py_t)[1], *pairs, *receipts)
                    b = normalize(self.run_engine(RUST, command, rs_t)[1], *pairs, *receipts)
                    self.assertEqual(a, b, command)
                # Each engine can undo the other's install: the receipt format is shared.
                for engine, target, receipt in ((RUST, py_t, py["receipt"]), (PYTHON, rs_t, rs["receipt"])):
                    _, undo = self.run_engine(engine, "rollback", target, "--receipt", receipt)
                    code, done = self.run_engine(engine, "rollback", target, "--receipt", receipt,
                                                 "--approve", undo["approval"])
                    self.assertEqual(code, 0, done.get("errors"))
                    # Rollback removes every file it wrote and leaves created folders in place.
                    self.assertEqual(list(self.tree(target)), ["README.md"])

    def test_refusals(self):
        target = self.tmp / "t"
        target.mkdir()
        (target / "link").symlink_to(self.tmp)
        for command, args in [("init", ["--approve", "f" * 64]), ("status", ["--github"]),
                              ("promote", []), ("init", ["--receipt", str(target / "inside")]),
                              ("rollback", []), ("init", ["--tier", "foundation", "--fact", "money"])]:
            with self.subTest(command=command, args=args):
                py = subprocess.run([PYTHON, command, target, "--json", *args], capture_output=True, timeout=20,
                                    env=dict(os.environ, HOME=str(self.home)))
                rs = subprocess.run([RUST, command, target, "--json", *args], capture_output=True, timeout=20,
                                    env=dict(os.environ, HOME=str(self.home)))
                self.assertEqual(py.returncode, rs.returncode, (py.stdout, rs.stdout, py.stderr, rs.stderr))
                if py.stdout:
                    self.assertEqual(json.loads(py.stdout), json.loads(rs.stdout))


if __name__ == "__main__":
    unittest.main()
