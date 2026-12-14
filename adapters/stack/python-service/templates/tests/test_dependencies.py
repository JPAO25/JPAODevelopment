"""guard:dependencies and guard:dependency-age (core/security/supply-chain.md; ADR-0001 rule 8, D1). From
optIns.dependencyGuard on: pyproject.toml is pinned, requirements.txt is a hashed lock on the one index, and each
direct dependency has a tech-stack row. The age rule runs in CI (scripts/dependencies.py --age); here it's proved on
stubbed index answers."""
import datetime
import importlib.util
import os
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("dependencies", os.path.join(ROOT, "scripts", "dependencies.py"))
dep = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dep)

H = "--hash=sha256:" + "a" * 64
GOOD = {"project": {"dependencies": ["requests==2.32.3"]}}
LOCK = f"requests==2.32.3 \\\n    {H}\n"
NOW = datetime.datetime(2027, 1, 30, tzinfo=datetime.timezone.utc)


def meta(days, wheel=True):
    t = (NOW - datetime.timedelta(days=days)).isoformat()
    return lambda n, v: {"urls": [{"upload_time_iso_8601": t, "packagetype": "bdist_wheel" if wheel else "sdist"}]}


class Dependencies(unittest.TestCase):
    def test_guard_dependencies_this_projects_dependencies(self):
        p = dep.project()
        if not p["on"]:
            self.skipTest("optIns.dependencyGuard isn't set in .playbook.json")
        self.assertEqual(dep.offline_problems(p["pyproject"], p["requirements"], p["tech_stack"]) + dep.tool_problems(p["tools"]), [])

    def test_guard_dependencies_a_tools_npm_lock(self):
        url = "https://registry.npmjs.org/@scope/ui/-/ui-1.0.0.tgz"
        good = ("tools/x/", {"dependencies": {"@scope/ui": "1.0.0"}}, {"packages": {"": {}, "node_modules/@scope/ui": {"version": "1.0.0", "resolved": url, "integrity": "sha512-AAAA"}}})
        self.assertEqual(dep.tool_problems([good]), [])
        self.assertEqual(len(dep.tool_problems(dep.tools_here())), 0, "the playbook's own tools")
        for bad, why in (({"dependencies": {"@scope/ui": "^1.0.0"}}, "a range"),):
            self.assertTrue(dep.tool_problems([(good[0], bad, good[2])]), why)
        evil = {"packages": {"node_modules/@scope/ui": {"version": "1.0.0", "resolved": "https://evil.example/ui.tgz", "integrity": "sha512-AAAA"}}}
        self.assertTrue(dep.tool_problems([(good[0], good[1], evil)]), "another registry")
        nohash = {"packages": {"node_modules/@scope/ui": {"version": "1.0.0", "resolved": url}}}
        self.assertTrue(dep.tool_problems([(good[0], good[1], nohash)]), "no integrity")
        self.assertTrue(dep.tool_problems([(good[0], good[1], None)]), "no lock")

    def test_guard_dependencies_each_bad_specifier_index_and_hash_fails(self):
        self.assertEqual(dep.offline_problems(GOOD, LOCK, None), [])
        for s in ["requests>=2", "requests~=2.32", "requests", "requests @ https://x.example/r.whl", "git+https://github.com/a/b"]:
            self.assertTrue(dep.offline_problems({"project": {"dependencies": [s]}}, LOCK, None), s)
        self.assertTrue(dep.offline_problems(GOOD, None, None), "no lock")
        self.assertTrue(dep.offline_problems(GOOD, "requests==2.32.3\n", None), "no hash")
        self.assertTrue(dep.offline_problems(GOOD, "--extra-index-url https://evil.example/simple\n" + LOCK, None), "--extra-index-url to another host")
        self.assertTrue(dep.offline_problems(GOOD, "--index-url https://pypi.org.evil.example/simple\n" + LOCK, None), "a look-alike index")
        self.assertEqual(dep.offline_problems(GOOD, "--index-url https://pypi.org/simple\n" + LOCK, None), [], "the one index may be named")
        self.assertTrue(dep.offline_problems(GOOD, "--find-links ./wheels\n" + LOCK, None), "--find-links")
        self.assertTrue(dep.offline_problems(GOOD, "-e ./local\n" + LOCK, None), "an editable path")
        self.assertTrue(dep.offline_problems(GOOD, f"other==1.0.0 {H}\n", None), "a direct dependency missing from the lock")
        self.assertTrue(dep.offline_problems(GOOD, "--index-url https://pypi.org/simple --extra-index-url https://evil.example/simple\n" + LOCK, None), "a second index on the same line")
        self.assertTrue(dep.offline_problems(GOOD, f"requests==2.32.3\t# {H}\n", None), "a hash inside a tab-started comment")

    def test_guard_dependencies_tech_stack_rows(self):
        self.assertEqual(dep.offline_problems(GOOD, LOCK, "| Package | For |\n|---|---|\n| `requests` | HTTP |\n"), [])
        self.assertTrue(dep.offline_problems(GOOD, LOCK, "| other | uses requests |\n"))

    def test_guard_dependency_age_young_old_no_wheel_network_error_and_exception(self):
        one = [("requests", "2.32.3")]
        self.assertEqual(dep.age_problems(one, meta(20), NOW), [])
        self.assertEqual(len(dep.age_problems(one, meta(3), NOW)), 1)
        self.assertEqual(len(dep.age_problems(one, meta(20, wheel=False), NOW)), 1, "no wheel: 30 days")

        def down(n, v):
            raise OSError("ECONNRESET")
        self.assertEqual(len(dep.age_problems(one, down, NOW)), 1, "a network error fails")
        self.assertEqual(dep.age_problems(one, meta(3), NOW, {"requests@2.32.3"}), [], "a young pin with an exception passes")
        old_and_new = lambda n, v: {"urls": [{"upload_time_iso_8601": "2020-01-01T00:00:00Z", "packagetype": "sdist"}, {"upload_time_iso_8601": (NOW - datetime.timedelta(days=1)).isoformat(), "packagetype": "bdist_wheel"}]}
        self.assertEqual(len(dep.age_problems(one, old_and_new, NOW)), 1, "a new file on an old release counts from the new file")

    def test_guard_dependency_age_reads_pins_new_against_the_base(self):
        self.assertEqual(dep.pins(f"--index-url https://pypi.org/simple\nRequests==2.32.3 \\\n    {H}\nidna==3.7 {H}\n"), [("requests", "2.32.3"), ("idna", "3.7")])


if __name__ == "__main__":
    unittest.main()
