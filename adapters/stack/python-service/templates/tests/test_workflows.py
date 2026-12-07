"""Workflow guard (core/process/ci-standard.md): read-only by default, every action pinned to a commit SHA with its
version, no pull_request_target, nothing that can push or holds a secret on a pull request, a timeout on every job,
and Check skipping drafts and cancelling superseded runs."""
import os
import re
import unittest

from tests import playbook_config as C

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, ".github/workflows")
FILES = sorted(f for f in os.listdir(D) if f.endswith((".yml", ".yaml"))) if os.path.isdir(D) else []


def no_comments(y):
    return "\n".join(re.sub(r"(^|\s)#.*$", "", line) for line in y.split("\n"))


def jobs(y):
    out, name = {}, None
    after = y.split("\njobs:\n", 1)[1] if "\njobs:\n" in y else ""
    for line in after.split("\n"):
        m = re.match(r"^  ([\w-]+):\s*$", line)
        if m:
            name = m.group(1)
            out[name] = ""
        elif name and (line.startswith("    ") or not line.strip()):
            out[name] += line + "\n"
        elif line and not line.startswith(" "):
            break
    return out


class Workflows(unittest.TestCase):
    def test_guard_workflows_each_workflow(self):
        for f in FILES:
            raw = open(os.path.join(D, f)).read()
            y = no_comments(raw)
            with self.subTest(workflow=f):
                self.assertRegex(y.split("\njobs:")[0], r"(?m)^permissions:\s*(\{\}|\n\s+contents:\s*read)", "start from permissions: contents: read")
                for line in raw.split("\n"):
                    if re.match(r"^\s*-?\s*uses:\s*[^.\s]", line):
                        self.assertRegex(line, r"uses:\s*[\w./-]+@[0-9a-f]{40}\s+#\s*v?\d", f"pin to a SHA with '# vX.Y.Z': {line.strip()}")
                self.assertNotIn("pull_request_target", y)
                for name, body in jobs(y).items():
                    self.assertRegex(body, r"timeout-minutes:\s*\d+", f"job {name} sets timeout-minutes")
                    if "pull_request" in y:
                        self.assertNotRegex(body, r"contents:\s*write|\$\{\{[^}]*\bsecrets\.(?!GITHUB_TOKEN)", f"job {name} on a pull request can push or holds a secret")

    @unittest.skipUnless("ci.yml" in FILES, "no ci.yml")
    def test_check_skips_drafts_and_cancels_superseded_runs(self):
        y = no_comments(open(os.path.join(D, "ci.yml")).read())
        self.assertIn("ready_for_review", y)
        self.assertIn("pull_request.draft", y)
        self.assertIn("cancel-in-progress:", y)
        self.assertNotRegex(y.split("\npermissions:")[0], r"\bpaths(-ignore)?\s*:", "never filter Check by path")
        if C.BOT_ACTOR:
            self.assertIn(C.BOT_ACTOR, y, "skip the bot's own pushes")

    MUST_RUN = ["tests.test_baseline", "tests.test_workflows", "tests.test_opt_in", "tests.test_control_files"]

    @staticmethod
    def missing_guard_runs(y, mods):
        check = jobs(no_comments(y)).get("check", "")
        runs = re.findall(r"^\s*(?:-\s*)?run:\s*(.+)$", check, re.M)
        return [m for m in mods if not any(m in r.split() for r in runs)]

    def test_the_guard_run_checker_reads_the_check_jobs_run_lines(self):
        y = "on: push\njobs:\n  check:\n    steps:\n      - run: python3 -m unittest tests.a tests.b\n      # - run: python3 -m unittest tests.c\n"
        self.assertEqual(self.missing_guard_runs(y, ["tests.a", "tests.b", "tests.c"]), ["tests.c"])

    @unittest.skipUnless("ci.yml" in FILES, "no ci.yml")
    def test_guard_workflows_the_required_job_runs_the_guards_no_check_script_can_drop(self):
        missing = self.missing_guard_runs(open(os.path.join(D, "ci.yml")).read(), self.MUST_RUN)
        p = os.path.join(ROOT, ".playbook.json")
        pending = os.path.exists(p) and ".github/workflows/ci.yml" in ((__import__("json").load(open(p)).get("pending") or {}).get("files") or [])
        if pending and missing:
            print(f"guard:workflows (warning, ci.yml is pending an upgrade): the check job doesn't run {', '.join(missing)}")
            return
        self.assertEqual(missing, [], "run each of these by name in the check job (the playbook's ci.yml does)")

    def test_the_job_reader_finds_jobs(self):
        self.assertEqual(sorted(jobs("on: push\njobs:\n  a:\n    runs-on: x\n  b:\n    runs-on: y\n")), ["a", "b"])
