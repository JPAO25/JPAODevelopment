"""guard:control-files (core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rule 11). Every control
file (scripts/playbook_guards.py lists them) is covered by .github/CODEOWNERS, so a change to a guard, a workflow or a
record a gate reads needs the owner's review. It fails once optIns.controlFiles is true, and warns until then."""
import importlib.util
import json
import os
import subprocess
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location("playbook_guards", os.path.join(ROOT, "scripts/playbook_guards.py"))
G = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(G)


class ControlFiles(unittest.TestCase):
    def test_the_codeowners_reader_reads_comments_and_the_last_matching_line(self):
        self.assertTrue(G.covers("/tests/", "tests/"))
        self.assertTrue(G.covers("/.github/", ".github/workflows/"))
        self.assertTrue(G.covers("docs/security/", "docs/security/risk-register.md"))
        self.assertFalse(G.covers("/src/", "tests/"))
        self.assertFalse(G.covers("/tests/", "tests-old/"))
        with tempfile.TemporaryDirectory() as d:
            for sub in (".github", "tests", "docs", "db"):
                os.makedirs(os.path.join(d, sub))
            for f in ("pyproject.toml", "tests/test_opt_in.py", "pip.conf", "a.json"):
                open(os.path.join(d, f), "w").write("")
            open(os.path.join(d, ".github/CODEOWNERS"), "w").write("\n".join([
                "*                     @owner", "/tests/               @owner", "/tests/test_opt_in.py",
                "/docs/                # @owner", "/db/                  @someone-else", "/**                   @owner",
                "/pip.conf             @owner"]) + "\n")
            self.assertEqual(G.uncovered(d, ["tests/", "tests/test_opt_in.py", "docs/", "db/", "pyproject.toml", "pip.conf", "a.json"], "owner"),
                             ["tests/", "tests/test_opt_in.py", "docs/", "db/", "pyproject.toml", "a.json"])
            open(os.path.join(d, ".github/CODEOWNERS"), "w").write("/pyproject.toml @{" + "{OWNER}}\n")   # a placeholder nobody filled in
            self.assertEqual(G.uncovered(d, ["pyproject.toml"], None), ["pyproject.toml"])

    def test_the_change_summary_names_a_control_file_moved_away_and_changed_opt_ins(self):
        with tempfile.TemporaryDirectory() as d:
            git = lambda *a: subprocess.run(["git", *a], cwd=d, check=True, capture_output=True, text=True)
            git("init", "-q")
            os.makedirs(os.path.join(d, ".github/workflows"))
            open(os.path.join(d, ".github/workflows/ci.yml"), "w").write("name: Check\n")
            json.dump({"optIns": {"controlFiles": True}}, open(os.path.join(d, ".playbook.json"), "w"))
            git("add", "-A"); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "base")
            git("mv", ".github/workflows/ci.yml", ".github/ci.yml.bak")
            json.dump({"optIns": {"controlFiles": False}}, open(os.path.join(d, ".playbook.json"), "w"))
            git("add", "-A"); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "head")
            out = G.summary(d, "HEAD^1")
            self.assertIn("`.github/workflows/ci.yml`", out)
            self.assertIn("`.playbook.json`", out)
            self.assertIn("`controlFiles`: true → false", out)

    def test_a_control_file_that_came_with_a_newer_guard_only_warns_until_its_key_is_set(self):
        self.assertEqual({p: G.CONTROL_FILE_KEYS.get(p) for p in ("config/architecture.json", "scripts/layers.py", "scripts/review_dates.py")},
                         {"config/architecture.json": "layers", "scripts/layers.py": "layers", "scripts/review_dates.py": "techStack"})
        for path, key in G.CONTROL_FILE_KEYS.items():
            self.assertIn(path, G.CONTROL_FILES)
            self.assertEqual(G.split_uncovered([path, "tests/"], {}), (["tests/"], [path]), "off: it warns")
            if key:
                self.assertEqual(G.split_uncovered([path], {key: True}), ([path], []), f"{key} on: it fails")

    def test_guard_control_files_every_control_file_is_owned_by_the_owner(self):
        p = os.path.join(ROOT, ".playbook.json")
        record = json.load(open(p)) if os.path.exists(p) else {}
        missing = G.uncovered(ROOT, None, (record.get("values") or {}).get("OWNER"),
                              G.agent_limits.AGENT_CONTROL_FILES if (record.get("optIns") or {}).get("agentLimits") is True else ())
        if (record.get("optIns") or {}).get("controlFiles") is not True:
            if missing:
                print(f"guard:control-files (warning, until optIns.controlFiles is true): CODEOWNERS doesn't give the owner its own line for {', '.join(missing)}")
            return
        fail, waits = G.split_uncovered(missing, record.get("optIns"))
        if waits:
            print(f"guard:control-files (warning, until its guard's key is set): give the owner its own line in CODEOWNERS for {', '.join(waits)}")
        self.assertEqual(fail, [], "give each its own line in .github/CODEOWNERS naming the owner, after any broader line (the last matching line wins)")


if __name__ == "__main__":
    unittest.main()
