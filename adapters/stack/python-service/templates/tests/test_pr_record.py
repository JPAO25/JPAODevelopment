"""guard:pr-record (playbook: ADR-0002 rule 5; arrives with optIns.prRecord). The check itself is one script for every
stack, scripts/pr-record.mjs, so its tests are too: this runs them. It needs Node, like the upgrade script does."""
import os
import shutil
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class PrRecord(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "guard:pr-record did not run: it needs Node")
    def test_guard_pr_record_the_shared_tests_pass(self):
        r = subprocess.run(["node", "--test", "tests/pr-record.test.mjs"], cwd=ROOT, capture_output=True, text=True, timeout=90)
        self.assertEqual(r.returncode, 0, r.stdout[-4000:] + r.stderr[-1000:])


if __name__ == "__main__":
    unittest.main()
