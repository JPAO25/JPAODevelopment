"""The test runner scripts/check.sh calls (playbook: core/validation.md; ADR-0001 rule 10).

- Every test has a time limit (TEST_TIMEOUT seconds, 60 by default, 1 to 300) and fails by name when it's over: a
  hang can't stall the suite. The limit is an alarm a test can't catch (it isn't an Exception), backed by a watchdog
  outside Python's signal handling that stops the whole run, with every thread's stack, if the alarm is ignored or a
  class fixture, a module fixture or a leftover thread hangs.
- A test on the quarantine list (QUARANTINE in tests/playbook_config.py) is skipped, with its reason, until its entry
  expires, and only if guard:quarantine accepts the entry: a playbook guard test is never skipped.

  python3 scripts/run_tests.py [-v] [-f] [-k PATTERN]... [tests.test_x ...]
"""
import argparse
import datetime
import faulthandler
import importlib.util
import json
import os
import signal
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))



def grace(limit):
    """Seconds the watchdog waits past the alarm."""
    return max(1, min(5, limit))


def time_limit():
    raw = os.environ.get("TEST_TIMEOUT", "60")
    if not raw.isdigit() or not 1 <= int(raw) <= 300:
        sys.exit(f"TEST_TIMEOUT={raw!r}: a whole number of seconds from 1 to 300")
    return int(raw)


class TestTimeout(BaseException):
    """Over the time limit. A BaseException, so `except Exception` in a test can't swallow it."""


def quarantine_list():
    sys.path.insert(0, os.path.join(ROOT, "tests"))
    try:
        import playbook_config
        return list(getattr(playbook_config, "QUARANTINE", []) or [])
    except ImportError:
        return []
    finally:
        sys.path.pop(0)


def synced_tests():
    """The test modules the playbook ships (sync files): its guards, never quarantined."""
    p = os.path.join(ROOT, ".playbook.json")
    files = json.load(open(p)).get("files", {}) if os.path.exists(p) else {}
    return {d[:-3].replace("/", ".") for d, f in files.items() if f.get("mode") == "sync" and d.startswith("tests/test_") and d.endswith(".py")}


def active(entries, today=None, refuse=lambda e: False):
    """{test id: why it's skipped} for the entries that haven't expired and that guard:quarantine accepts."""
    today = today or datetime.date.today().isoformat()
    return {e["test"]: f"quarantined until {e['expires']} ({e.get('owner')}): {e.get('reason')}"
            for e in entries if isinstance(e, dict) and isinstance(e.get("expires"), str) and e["expires"] >= today
            and isinstance(e.get("test"), str) and not refuse(e)}


def each(suite):
    for t in suite:
        if isinstance(t, unittest.TestSuite):
            yield from each(t)
        else:
            yield t


def skip_quarantined(suite, why):
    for t in each(suite):
        reason = why.get(t.id())
        name = getattr(t, "_testMethodName", None)
        if reason and name:
            setattr(t, name, unittest.skip(reason)(getattr(t, name)))
    return suite


def make_result(limit):
    def over(signum, frame):
        raise TestTimeout(f"timed out after {limit}s")

    class TimedResult(unittest.TextTestResult):
        def startTest(self, test):
            self._current = test.id()
            signal.signal(signal.SIGALRM, over)
            signal.alarm(limit)
            faulthandler.dump_traceback_later(limit + grace(limit), exit=True)
            super().startTest(test)

        def stopTest(self, test):
            signal.alarm(0)
            faulthandler.dump_traceback_later(limit + grace(limit), exit=True)   # class and module fixtures run between tests
            super().stopTest(test)

        def addError(self, test, err):
            if err[0] is TestTimeout:
                err = (TestTimeout, TestTimeout(f"{test.id()} timed out after {limit}s"), err[2])
            super().addError(test, err)

    return TimedResult


def main(argv):
    limit = time_limit()
    ap = argparse.ArgumentParser(prog="run_tests.py")
    ap.add_argument("-v", "--verbose", action="store_true")
    ap.add_argument("-f", "--failfast", action="store_true")
    ap.add_argument("-k", dest="patterns", action="append", default=None, help="only tests matching this pattern")
    ap.add_argument("names", nargs="*", help="dotted test names (tests.test_x, tests.test_x.Class.test_y)")
    args = ap.parse_args(argv)
    os.chdir(ROOT)
    sys.path.insert(0, ROOT)
    faulthandler.dump_traceback_later(limit + grace(limit), exit=True)   # importing the tests is timed too
    loader = unittest.TestLoader()
    if args.patterns:
        loader.testNamePatterns = [p if "*" in p else f"*{p}*" for p in args.patterns]
    suite = loader.loadTestsFromNames(args.names) if args.names else loader.discover("tests", top_level_dir=".")
    guard = synced_tests()
    tq = os.path.join(ROOT, "tests", "test_quarantine.py")
    if os.path.exists(tq):
        spec = importlib.util.spec_from_file_location("_quarantine_guard", tq)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        refuse = lambda e: bool(mod.quarantine_problems([e], datetime.date.today().isoformat(), guard_modules=guard)[0])
    else:
        refuse = lambda e: True   # no guard to check the list: skip nothing
    skip_quarantined(suite, active(quarantine_list(), refuse=refuse))
    result = unittest.TextTestRunner(resultclass=make_result(limit), verbosity=2 if args.verbose else 1, failfast=args.failfast).run(suite)
    faulthandler.dump_traceback_later(limit + grace(limit), exit=True)   # a thread a test left running can't hold the exit
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
