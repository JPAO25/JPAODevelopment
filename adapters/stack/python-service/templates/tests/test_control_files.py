"""guard:control-files (core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rule 11). Every control
file (scripts/playbook_guards.py lists them) is covered by .github/CODEOWNERS, so a change to a guard, a workflow or a
record a gate reads needs the owner's review. It fails once optIns.controlFiles is true, and warns until then."""
import importlib.util
import json
import os
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location("playbook_guards", os.path.join(ROOT, "scripts/playbook_guards.py"))
G = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(G)


class ControlFiles(unittest.TestCase):
    def test_the_codeowners_reader_matches_the_patterns_projects_use(self):
        self.assertFalse(G.covers("*", "tests/"), "a catch-all doesn't count")
        self.assertTrue(G.covers("/.github/", ".github/workflows/"))
        self.assertTrue(G.covers("docs/security/", "docs/security/risk-register.md"))
        self.assertTrue(G.covers("*.toml", "pyproject.toml"))
        self.assertFalse(G.covers("/src/", "tests/"))
        self.assertFalse(G.covers("/tests/", "tests-old/"))
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, ".github"))
            os.makedirs(os.path.join(d, "tests"))
            open(os.path.join(d, "pyproject.toml"), "w").write("")
            open(os.path.join(d, ".github/CODEOWNERS"), "w").write("/tests/ @owner\n# /pyproject.toml @owner\n/docs/\n")
            self.assertEqual(G.uncovered(d, ["tests/", "pyproject.toml", "docs/"]), ["pyproject.toml"])

    def test_guard_control_files_every_control_file_is_covered_by_codeowners(self):
        p = os.path.join(ROOT, ".playbook.json")
        on = os.path.exists(p) and (json.load(open(p)).get("optIns") or {}).get("controlFiles") is True
        missing = G.uncovered(ROOT)
        if not on:
            if missing:
                print(f"guard:control-files (warning, until optIns.controlFiles is true): CODEOWNERS doesn't cover {', '.join(missing)}")
            return
        self.assertEqual(missing, [], "add these paths to .github/CODEOWNERS with the owner, so a change to them needs the owner's review")


if __name__ == "__main__":
    unittest.main()
