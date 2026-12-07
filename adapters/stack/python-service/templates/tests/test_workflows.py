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
                        self.assertNotRegex(body, r"contents:\s*write|\$\{\{(?:(?!\}\}).)*\bsecrets\b|^\s*secrets:\s*inherit", f"job {name} on a pull request can push or holds a secret")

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
    def missing_guard_runs(y, mods, command=r"^python3 -m unittest "):
        """The guards no stack may drop run by name in one step of the check job that runs the test command itself:
        no if:, no continue-on-error, nothing after ||."""
        body = jobs(no_comments(y)).get("check", "")
        for step in [s for s in re.split(r"\n(?=\s*- )", body) if re.match(r"^\s*- ", s)]:
            m = re.search(r"^\s*(?:- )?run:\s*\|?\s*\n?([\s\S]*?)(?=\n\s*[\w-]+:|$)", step, re.M)
            run = re.sub(r"\s*\n\s*", " ", m.group(1).strip()) if m else ""
            if not all(x in run.split() for x in mods):
                continue
            if not re.match(command, run) or re.search(r"\|\||;|&", run) or re.search(r"^\s*(?:- )?(if|continue-on-error):", step, re.M):
                return ["the step must run the test command itself, unconditionally"]
            return []
        return list(mods)

    def test_the_guard_run_checker_wants_the_real_command_always_on(self):
        job = lambda step: "on: push\njobs:\n  check:\n    steps:\n" + step
        mods = ["tests.a", "tests.b"]
        self.assertEqual(self.missing_guard_runs(job("      - name: x\n        run: python3 -m unittest tests.a tests.b\n"), mods), [])
        self.assertEqual(self.missing_guard_runs(job("      - run: python3 -m unittest tests.a\n      # - run: python3 -m unittest tests.b\n"), mods), mods)
        for bad in ("      - run: echo tests.a tests.b\n", "      - run: python3 -m unittest tests.a tests.b || true\n",
                    "      - if: false\n        run: python3 -m unittest tests.a tests.b\n", "      - continue-on-error: true\n        run: python3 -m unittest tests.a tests.b\n"):
            self.assertEqual(len(self.missing_guard_runs(job(bad), mods)), 1, bad)
        self.assertEqual(self.missing_guard_runs(job("      - name: x\n        run: |\n          python3 -m unittest tests.a tests.b\n"), mods), [])

    @unittest.skipUnless("ci.yml" in FILES, "no ci.yml")
    def test_guard_workflows_the_required_job_runs_the_guards_no_check_script_can_drop(self):
        y = open(os.path.join(D, "ci.yml")).read()
        self.assertEqual(self.missing_guard_runs(y, self.MUST_RUN), [], "run each of these by name in one unconditional step of the check job (the playbook's ci.yml does)")
        self.assertRegex(jobs(no_comments(y)).get("check", ""), r"PLAYBOOK_BASE:\s*\$\{\{\s*github\.event_name == 'pull_request' && 'HEAD\^1' \|\| '' \}\}", "the check job gives the opt-in ratchet the pull request's base")

    def test_the_job_reader_finds_jobs(self):
        self.assertEqual(sorted(jobs("on: push\njobs:\n  a:\n    runs-on: x\n  b:\n    runs-on: y\n")), ["a", "b"])
