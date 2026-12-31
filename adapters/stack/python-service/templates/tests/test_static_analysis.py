"""guard:static-analysis (playbook: ADR-0004 rule 9). What the code scan's report means, how it's installed, and where CI
runs it. The scan itself runs in CI's check job (scripts/static_analysis.py --scan). The cases are shared with the Node
stacks: static-analysis-cases.json."""
import contextlib
import datetime
import io
import json
import os
import re
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import dependencies as dep  # noqa: E402
import sbom  # noqa: E402
import static_analysis as sast  # noqa: E402

with open(os.path.join(ROOT, "tests", "static-analysis-cases.json"), encoding="utf-8") as h:
    CASES = json.load(h)

# A stand-in for Python: it writes down what it was called with. Downloads fail as often as told.
STUB = r"""#!/usr/bin/env bash
here="$(dirname "$(readlink -f "$0")")"
echo "$* | PIP_INDEX_URL=${PIP_INDEX_URL:-} PIP_CONFIG_FILE=${PIP_CONFIG_FILE:-}" >> "$here/log"
case "$*" in
  *"-m venv "*) mkdir -p "${!#}/bin"; ln -s "$here/python" "${!#}/bin/python" ;;
  *" pip "*" download "*) n=$(cat "$here/fails"); if [ "$n" -gt 0 ]; then echo $((n - 1)) > "$here/fails"; echo "ERROR: no route" >&2; exit 1; fi; touch "$here/got" ;;
  *" pip "*" install "*) [ -e "$here/got" ] || exit 1 ;;
esac
"""
SCANNER = """#!%s
import json, os, sys
a = sys.argv[1:]
out, t = next(x for x in a if x.startswith("--output="))[9:], a[a.index("--config") + 2:]
json.dump({"a": a, "env": dict(os.environ)}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "seen"), "w"))
json.dump({"results": [{"check_id": "x.js-eval", "path": t[1], "start": {"line": 1}}], "errors": [], "paths": {"scanned": t}}, open(out, "w"))
"""


def write(folder, name, text, mode=0o644):
    p = os.path.join(folder, name)
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)
    os.chmod(p, mode)


def here(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


class StaticAnalysis(unittest.TestCase):
    def test_guard_static_analysis_a_finding_a_file_not_read_and_a_bare_suppression_each_fail(self):
        for c in CASES["judge"]:
            with self.subTest(c["why"]):
                problems, suppressed = sast.judge(c["report"], c["status"], c["files"])
                self.assertEqual(len(problems), len(c["problems"]), problems)
                for want in c["problems"]:
                    self.assertTrue(any(p.startswith(want) for p in problems), (want, problems))
                self.assertEqual(len(suppressed), c.get("suppressed", 0))

    def test_guard_static_analysis_the_summary_names_every_new_suppression(self):
        n = CASES["new"]
        found = sast.marks(n["path"], n["head"])
        fresh = sast.new_ones(found, lambda p: n["base"])
        self.assertEqual([m[1] for m in fresh], n["lines"])
        self.assertEqual(len(sast.new_ones(found, lambda p: None)), 3, "no base: all are new")
        for why, was, now, line, end, is_new in CASES["changed"]["cases"]:
            result = {"check_id": CASES["changed"]["rule"], "path": "a.js", "start": {"line": line}, "end": {"line": end}}
            problems, used = sast.judge({"results": [result], "errors": [], "paths": {"scanned": ["a.js"]}}, 0, {"a.js": now})
            self.assertEqual((problems, len(sast.new_ones(used, lambda p, b=was: b))), ([], int(is_new)), why)
        text = sast.summary(found, fresh)
        self.assertIn("2 finding(s) newly suppressed", text)
        self.assertIn("a.js:3", text)
        self.assertNotIn("](http", text, "no markup from a reason")
        self.assertIn("No finding is newly suppressed", sast.summary(found, []))

    def test_guard_dependencies_the_code_scans_lockfile(self):
        for good in CASES["lock"]["good"]:
            self.assertEqual(dep.scan_lock_problems(good), [], good)
        for why, text, problem in CASES["lock"]["bad"]:
            self.assertTrue(any(problem in p for p in dep.scan_lock_problems(text)), (why, dep.scan_lock_problems(text)))
        self.assertEqual(len(dep.scan_lock_problems(None)), 1)
        if sast.opt_in():
            self.assertEqual(dep.scan_lock_problems(here(sast.LOCK)), [])

    def test_guard_dependency_age_a_new_or_changed_package_of_the_code_scan(self):
        c, now = CASES["lock"]["changes"], datetime.datetime(2027, 1, 30, tzinfo=datetime.timezone.utc)
        pins = dep.new_pins(c["head"], c["base"])
        self.assertEqual([f"{n}@{v}" for n, v in pins], c["new"])

        def meta(*days):
            return lambda n, v: {"urls": [{"packagetype": "bdist_wheel", "upload_time_iso_8601": (now - datetime.timedelta(days=d)).isoformat()} for d in days]}

        def down(n, v):
            raise OSError("HTTP 503")
        self.assertEqual(dep.age_problems(pins, meta(15, 40), now), [])
        self.assertEqual(len(dep.age_problems(pins, meta(40, 13), now)), 2, "one file of an old release is new")
        self.assertEqual(dep.age_problems(pins, meta(13), now, c["new"]), [], "an exception that hasn't expired")
        self.assertEqual(len(dep.age_problems(pins, meta(), now)), 2, "no upload time")
        self.assertEqual(len(dep.age_problems(pins, lambda n, v: {"urls": [{"upload_time_iso_8601": "soon"}]}, now)), 2, "an upload time that can't be read")
        self.assertEqual(len(dep.age_problems(pins, lambda n, v: {"urls": [{"upload_time_iso_8601": "2026-01-01T00:00:00Z"}, {}]}, now)), 2, "one file with no upload time")
        self.assertEqual(len(dep.age_problems(pins, down, now)), 2, "the index can't be reached")

    def test_guard_sbom_the_code_scans_packages_are_listed(self):
        self.assertEqual([c["purl"] for c in sbom.scan_packages(CASES["lock"]["changes"]["head"])], ["pkg:pypi/a@1.0", "pkg:pypi/b@1.0", "pkg:pypi/c@2.0"])

    def test_guard_workflows_the_code_scan_runs_before_the_projects_own_code_and_cant_be_skipped(self):
        def put(s):
            for k, v in (("{{DIRECT}}", "python3 -m unittest tests.test_secrets"), ("tests/mine", "tests.test_mine"), ("{{SELF}}", "tests.test_static_analysis"),
                         ("{{AGE}}", "python3 -IB scripts/dependencies.py --age"), ("{{SCAN}}", "python3 -IB scripts/static_analysis.py --scan")):
                s = s.replace(k, v)
            return s
        o = CASES["order"]
        self.assertEqual(sast.order_problems(put(o["yaml"])), [])
        for why, old, new in o["good"]:
            self.assertEqual(sast.order_problems(put(o["yaml"]).replace(old, new)), [], why)
        for why, old, new, problem in o["bad"]:
            self.assertIn(old, o["yaml"], why)
            got = sast.order_problems(put(o["yaml"].replace(old, new, 1)))
            self.assertTrue(any(problem in p for p in got), (why, got))
        for file, text, bad in o["names"]:
            self.assertEqual(len(sast.name_problems(file, text)), 1 if bad else 0, text)
        for line in o["installs"]["good"]:
            self.assertEqual(sast.install_problems(line), [], line)
        for line in o["installs"]["bad"]:
            self.assertEqual(len(sast.install_problems(line)), 1, line)
        if sast.opt_in():
            d = ".github/workflows"
            files = [f for f in os.listdir(os.path.join(ROOT, d)) if f.endswith((".yml", ".yaml"))]
            self.assertEqual([f"{f}: {p}" for f in files for p in sast.install_problems(here(f"{d}/{f}"))] + [p for f in files for p in sast.name_problems(f, here(f"{d}/{f}"))], [])
            self.assertEqual(sast.order_problems(here(f"{d}/ci.yml")), [])

    def test_guard_static_analysis_the_install_checks_every_hash_uses_one_index_and_tries_it_twice(self):
        def run(fails, got=False):
            with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"PIP_INDEX_URL": "https://x.example/simple"}), contextlib.redirect_stderr(io.StringIO()):
                write(d, "python", STUB, 0o755)
                write(d, "fails", str(fails))
                if got:
                    write(d, "got", "")
                try:
                    result = sast.install(os.path.join(d, "python"), d, "L", wait=0)
                except RuntimeError as e:
                    result = str(e)
                with open(os.path.join(d, "log")) as f:
                    return result, f.read().strip().split("\n")
        for fails, got, downloads, want in ((0, True, 0, "sast/bin/semgrep"), (0, False, 1, "sast/bin/semgrep"), (1, False, 2, "sast/bin/semgrep"), (9, False, 2, "couldn't install the scanner")):
            result, log = run(fails, got)
            self.assertIn(want, result)
            self.assertEqual(sum(" download " in l for l in log), downloads, log)
            for l in (x for x in log if " pip " in x):
                self.assertTrue("--isolated" in l and "--require-hashes --only-binary :all: -r L" in l, l)
                self.assertIn("--index-url https://pypi.org/simple " if " download " in l else "--no-index ", l)
                self.assertTrue(l.endswith("PIP_INDEX_URL= PIP_CONFIG_FILE=/dev/null"), l)

    def test_guard_static_analysis_the_scan_contacts_nobody_ignores_no_file_and_names_each_as_the_project_does(self):
        files = {"a.js": "", "b.mts": "eval(x)", "tool": "#!/usr/bin/env python3\n", "tests/c.test.js": ""}
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"SOME_TOKEN": "t"}):
            write(d, "semgrep", SCANNER % sys.executable, 0o755)
            for f in ("a.js", "b.mts", "tool"):
                write(d, f, files[f])
            report, _ = sast.scan(os.path.join(d, "semgrep"), d, files, d, rules="R")
            with open(os.path.join(d, "seen")) as f:
                seen = json.load(f)
        self.assertEqual(report["paths"]["scanned"], list(files))
        self.assertEqual(report["results"][0]["path"], "b.mts")
        self.assertLessEqual({"--metrics=off", "--disable-version-check", "--disable-nosem", "--max-target-bytes=0", "--json"}, set(seen["a"]))
        self.assertEqual([seen["env"].get(k) for k in ("SEMGREP_SEND_METRICS", "SEMGREP_ENABLE_VERSION_CHECK", "SOME_TOKEN")], ["off", "0", None])
        self.assertTrue(any(x.endswith("b.mts.ts") for x in seen["a"]) and any(x.endswith("tool.py") for x in seen["a"]), seen["a"])

    def test_guard_static_analysis_the_project_has_its_rules_and_lockfile_and_says_where_the_scan_runs(self):
        if not sast.opt_in():
            self.skipTest("optIns.staticAnalysis isn't set in .playbook.json")
        self.assertGreaterEqual(len(re.findall(r"(?m)^  - id: ", here(sast.RULES))), 15, "the playbook's rules")
        self.assertTrue(os.path.exists(os.path.join(ROOT, sast.LOCK)))
        if not os.environ.get("GITHUB_ACTIONS"):
            print(sast.NOT_HERE)
