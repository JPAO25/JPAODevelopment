"""guard:quarantine and guard:test-timeout (core/validation.md; ADR-0001 rule 10).

- QUARANTINE in tests/playbook_config.py holds at most five tests, each with an owner, a reason and an expiry; an
  expired entry fails, and warns from 14 days ahead; a playbook guard test can't be in it.
- scripts/check.sh runs every test through scripts/run_tests.py, which gives each a time limit and fails it by name.
"""
import ast
import datetime
import importlib.util
import os
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_QUARANTINE, WARN_DAYS, MAX_DAYS = 5, 14, 7   # at most five tests, each for at most a week (five working days)
GUARD_MODULES = {"tests.test_baseline", "tests.test_workflows", "tests.test_opt_in", "tests.test_control_files", "tests.test_dependencies", "tests.test_quarantine"}
spec = importlib.util.spec_from_file_location("run_tests", os.path.join(ROOT, "scripts", "run_tests.py"))
rt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rt)


def read(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(path, text):
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def has_method(src, cls, method):
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return False
    return any(isinstance(n, ast.ClassDef) and n.name == cls and any(isinstance(f, (ast.FunctionDef, ast.AsyncFunctionDef)) and f.name == method for f in n.body) for n in tree.body)


def quarantine_problems(entries, today, read=read, guard_modules=()):
    """guard_modules: the playbook's synced test modules (scripts/run_tests.py, synced_tests), never quarantined."""
    problems, warnings = [], []
    if not isinstance(entries, list):
        return ["QUARANTINE is a list"], warnings
    if len(entries) > MAX_QUARANTINE:
        problems.append(f"{len(entries)} tests are quarantined, more than {MAX_QUARANTINE}: fix or delete some first")
    for i, e in enumerate(entries):
        at = f"QUARANTINE[{i}]" + (f" ({e.get('test')})" if isinstance(e, dict) and e.get("test") else "")
        for k in ("test", "owner", "reason", "expires"):
            if not isinstance(e, dict) or not isinstance(e.get(k), str) or not e[k].strip():
                problems.append(f"{at}: {k} is missing")
        if not isinstance(e, dict):
            continue
        exp = e.get("expires")
        if isinstance(exp, str):
            try:
                d = datetime.date.fromisoformat(exp)
                if exp < today:
                    problems.append(f"{at}: expired on {exp}: fix the test or delete it")
                elif (d - datetime.date.fromisoformat(today)).days > MAX_DAYS:
                    problems.append(f"{at}: expires more than {MAX_DAYS} days out: a quarantine is for days, then fix the test or delete it")
                elif (d - datetime.date.fromisoformat(today)).days <= WARN_DAYS:
                    warnings.append(f"{at} expires on {exp}")
            except ValueError:
                problems.append(f"{at}: expires is a date, YYYY-MM-DD")
        tid = e.get("test")
        if not isinstance(tid, str):
            continue
        m = re.fullmatch(r"(tests\.\w+)\.(\w+)\.(test\w+)", tid)
        if not m:
            problems.append(f"{at}: test is a unittest id, tests.<module>.<Class>.<test_method>")
            continue
        module, cls, method = m.groups()
        if module in GUARD_MODULES or module in set(guard_modules) or "guard" in method.lower():
            problems.append(f"{at}: a playbook guard test can't be quarantined")
            continue
        src = read(module.replace(".", "/") + ".py")
        if src is None:
            problems.append(f"{at}: {module} doesn't exist")
        elif not has_method(src, cls, method):
            problems.append(f"{at}: {module} has no {cls}.{method}")
    return problems, warnings


class Quarantine(unittest.TestCase):
    def test_guard_quarantine_this_projects_list(self):
        sys.path.insert(0, os.path.join(ROOT, "tests"))
        try:
            import playbook_config
            entries = list(getattr(playbook_config, "QUARANTINE", []) or [])
        finally:
            sys.path.pop(0)
        problems, warnings = quarantine_problems(entries, datetime.date.today().isoformat(), guard_modules=rt.synced_tests())
        for w in warnings:
            print(f"- guard:quarantine warning: {w}")
        self.assertEqual(problems, [])

    def test_guard_quarantine_six_entries_expired_guard_and_missing_fail(self):
        files = {"tests/test_site.py": "class Site:\n    def test_map_loads(self): pass\n"}
        r = lambda rel: files.get(rel)
        e = lambda **o: {"test": "tests.test_site.Site.test_map_loads", "owner": "o", "reason": "issue #1", "expires": "2027-01-15", **o}
        t = "2027-01-10"
        self.assertEqual(quarantine_problems([e()], t, r), ([], ["QUARANTINE[0] (tests.test_site.Site.test_map_loads) expires on 2027-01-15"]))
        self.assertTrue(quarantine_problems([e(expires="2099-12-31")], t, r)[0], "more than a week out")
        self.assertTrue(quarantine_problems([e()], t, r, guard_modules={"tests.test_site"})[0], "a test in a synced (playbook) module")
        files["tests/test_two.py"] = "class A:\n    def test_x(self): pass\nclass B:\n    def test_y(self): pass\n"
        self.assertTrue(quarantine_problems([e(test="tests.test_two.A.test_y")], t, r)[0], "a method from a later class")
        self.assertTrue(quarantine_problems([e(test="tests.test_site.Site.test_Guard_x")], t, r)[0], "a guard test in any case")
        self.assertTrue(quarantine_problems([e()] * 6, t, r)[0], "six entries")
        self.assertTrue(quarantine_problems([e(expires="2027-01-09")], t, r)[0], "expired")
        self.assertTrue(quarantine_problems([e(test="tests.test_baseline.Baseline.test_anything")], t, r)[0], "a required guard module")
        self.assertTrue(quarantine_problems([e(test="tests.test_site.Site.test_guard_x")], t, r)[0], "a guard test")
        self.assertTrue(quarantine_problems([e(test="tests.test_site.Site.test_gone")], t, r)[0], "a test that doesn't exist")
        self.assertEqual(rt.active([e(expires="2027-01-09")], t), {}, "an expired entry skips nothing")

    def run_fixture(self, body, *names, quarantine="[]", limit="1"):
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, "tests"))
            os.makedirs(os.path.join(d, "scripts"))
            write(os.path.join(d, "tests", "__init__.py"), "")
            write(os.path.join(d, "tests", "playbook_config.py"), f"QUARANTINE = {quarantine}\n")
            write(os.path.join(d, "tests", "test_hang.py"), "import signal, threading, time, unittest\n" + body)
            write(os.path.join(d, "tests", "test_quarantine.py"), read("tests/test_quarantine.py"))
            write(os.path.join(d, "scripts", "run_tests.py"), read("scripts/run_tests.py"))
            # Only the fixture module: this guard's own copy (there for the runner to check the list) mustn't run again.
            return subprocess.run([sys.executable, "scripts/run_tests.py", *(names or ()), "tests.test_hang"], cwd=d, capture_output=True, text=True, timeout=60, env={**os.environ, "TEST_TIMEOUT": limit})

    def test_guard_test_timeout_a_hanging_test_fails_by_name(self):
        r = self.run_fixture("class Hang(unittest.TestCase):\n    def test_fine(self): pass\n    def test_this_hangs(self): time.sleep(60)\n")
        self.assertNotEqual(r.returncode, 0, "the run fails")
        self.assertIn("tests.test_hang.Hang.test_this_hangs timed out after 1s", r.stderr, "and names the test")

    def test_guard_test_timeout_cant_be_swallowed_ignored_or_dodged(self):
        cases = {
            "except Exception": "class T(unittest.TestCase):\n    def test_x(self):\n        try:\n            time.sleep(30)\n        except Exception:\n            pass\n",
            "a retry loop": "class T(unittest.TestCase):\n    def test_x(self):\n        for _ in range(30):\n            try:\n                time.sleep(1)\n            except Exception:\n                continue\n",
            "the alarm ignored": "class T(unittest.TestCase):\n    def test_x(self):\n        signal.signal(signal.SIGALRM, signal.SIG_IGN)\n        time.sleep(30)\n",
            "setUpClass": "class T(unittest.TestCase):\n    @classmethod\n    def setUpClass(cls): time.sleep(30)\n    def test_x(self): pass\n",
            "a leftover thread": "class T(unittest.TestCase):\n    def test_x(self): threading.Thread(target=time.sleep, args=(30,)).start()\n",
        }
        for why, body in cases.items():
            r = self.run_fixture(body)
            self.assertNotEqual(r.returncode, 0, f"{why}: {r.stderr[-300:]}")
        self.assertNotEqual(subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "run_tests.py")], capture_output=True, text=True, env={**os.environ, "TEST_TIMEOUT": "0"}).returncode, 0, "TEST_TIMEOUT=0 is refused")

    def test_guard_quarantine_the_runner_never_skips_a_refused_entry(self):
        body = "class T(unittest.TestCase):\n    def test_guard_flaky(self): self.fail('ran')\n"
        q = '[{"test": "tests.test_hang.T.test_guard_flaky", "owner": "o", "reason": "r", "expires": "%s"}]' % (datetime.date.today() + datetime.timedelta(days=3)).isoformat()
        r = self.run_fixture(body, quarantine=q)
        self.assertNotEqual(r.returncode, 0, "a guard test on the list still runs")

    def test_guard_test_timeout_check_sh_options_still_work(self):
        r = self.run_fixture("class T(unittest.TestCase):\n    def test_a(self): pass\n    def test_b(self): pass\n", "-v", "-k", "test_a")
        self.assertIn("Ran 1 test", r.stderr)
        self.assertEqual(r.returncode, 0, r.stderr[-300:])
        self.assertIn("test_a", r.stderr)
        self.assertNotIn("test_b", r.stderr)

    def test_guard_test_timeout_check_sh_runs_the_timed_runner(self):
        sh = read("scripts/check.sh") or ""
        self.assertRegex(sh, r"(?m)^[^#\n]*python3 scripts/run_tests\.py", "scripts/check.sh runs scripts/run_tests.py")
        self.assertNotRegex(sh, r"(?m)^[^#\n]*-m unittest", "and not plain unittest, which has no time limit")


if __name__ == "__main__":
    unittest.main()
