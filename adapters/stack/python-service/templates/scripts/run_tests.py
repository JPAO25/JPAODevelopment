"""The test runner scripts/check.sh calls (playbook: core/validation.md; ADR-0001 rule 10).

- Every test has a time limit (TEST_TIMEOUT seconds, 60 by default) and fails by name when it's over: a hang can't
  stall the suite.
- A test on the quarantine list (QUARANTINE in tests/playbook_config.py, checked by guard:quarantine) is skipped,
  with its reason, until its entry expires; an expired entry skips nothing.

  python3 scripts/run_tests.py                     discover every test under tests/
  python3 scripts/run_tests.py tests.test_x        run these (dotted names)
"""
import datetime
import os
import signal
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TIMEOUT = int(os.environ.get("TEST_TIMEOUT", "60"))


class TestTimeout(Exception):
    pass


def quarantine_list():
    sys.path.insert(0, os.path.join(ROOT, "tests"))
    try:
        import playbook_config
        return list(getattr(playbook_config, "QUARANTINE", []) or [])
    except ImportError:
        return []
    finally:
        sys.path.pop(0)


def active(entries, today=None):
    """{test id: why it's skipped} for the entries that haven't expired."""
    today = today or datetime.date.today().isoformat()
    return {e["test"]: f"quarantined until {e['expires']} ({e.get('owner')}): {e.get('reason')}"
            for e in entries if isinstance(e, dict) and isinstance(e.get("expires"), str) and e["expires"] >= today and isinstance(e.get("test"), str)}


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


class TimedResult(unittest.TextTestResult):
    def startTest(self, test):
        def over(signum, frame):
            raise TestTimeout(f"{test.id()} timed out after {TIMEOUT}s")
        signal.signal(signal.SIGALRM, over)
        signal.alarm(TIMEOUT)
        super().startTest(test)

    def stopTest(self, test):
        signal.alarm(0)
        super().stopTest(test)


def main(argv):
    os.chdir(ROOT)
    sys.path.insert(0, ROOT)
    loader = unittest.TestLoader()
    suite = loader.loadTestsFromNames(argv) if argv else loader.discover("tests", top_level_dir=".")
    skip_quarantined(suite, active(quarantine_list()))
    result = unittest.TextTestRunner(resultclass=TimedResult, verbosity=1).run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
