"""Fixtures for scripts/guards.py (ADR-0001, REQ-001 AC-1): the registries and the "Enforced by" grammar catch what
they should. Run by scripts/selftest.sh as guard:guard-checks."""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guards  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE_TEST = 'test("guard:secrets: no secrets in the repository", () => {});\n'


def stack(guard_map, sync=None, files=None):
    return {"guards": guard_map, "sync": sync or {}, "_files": files or {}}


def run(stacks, playbook=None, citations=(), scripts=None):
    def read(s, path):
        if s is None:
            return (scripts or {}).get(path)
        return stacks[s]["_files"].get(path)
    return guards.registry_problems(stacks, playbook or {}, list(citations), read)


GOOD = {"a": stack({"guard:secrets": {"file": "tests/secrets.test.mjs"}}, {"tests/secrets.test.mjs": "tests/secrets.test.mjs"},
                   {"tests/secrets.test.mjs": NODE_TEST})}


class Registries(unittest.TestCase):
    def test_a_good_registry_passes(self):
        self.assertEqual(run(GOOD, citations=[("core/x.md:3", "guard:secrets", None)]), [])

    def test_an_id_in_neither_registry_fails(self):
        out = run(GOOD, citations=[("core/x.md:3", "guard:nope", None)])
        self.assertEqual(len(out), 1)
        self.assertIn("core/x.md:3", out[0])

    def test_a_playbook_guard_cited_in_core_passes_with_no_stack_entry(self):
        out = run(GOOD, {"guard:budgets": "scripts/validate.py"}, [("core/x.md:3", "guard:budgets", None)],
                  {"scripts/validate.py": 'print("✓ guard:budgets")\n'})
        self.assertEqual(out, [])

    def test_a_number_in_place_of_a_file_fails_the_schema(self):
        schema = json.load(open(os.path.join(ROOT, "schemas/adapter.schema.json")))
        entry = schema["properties"]["guards"]["additionalProperties"]
        self.assertEqual(entry["type"], "object", "a guard entry must be an object, so 5 fails")

    def test_never_null_guards_and_reasons_off_the_list_fail(self):
        self.assertTrue(run({"a": stack({"guard:secrets": {"none": "no database"}})}))
        self.assertTrue(run({"a": stack({"guard:db-grants": {"none": "we don't want it"}})}))
        self.assertEqual(run({"a": stack({"guard:db-grants": {"none": "no database"}})}), [])

    def test_renaming_the_test_title_fails_and_names_the_id(self):
        renamed = {"a": stack(GOOD["a"]["guards"], GOOD["a"]["sync"], {"tests/secrets.test.mjs": 'test("no secrets", () => {});\n'})}
        out = run(renamed, citations=[("core/s.md:42", "guard:secrets", None)])
        self.assertTrue(any("guard:secrets" in e and "core/s.md:42" in e for e in out), out)

    def test_a_file_dropped_from_files_json_fails_and_names_the_core_line(self):
        dropped = {"a": stack(GOOD["a"]["guards"], {}, GOOD["a"]["_files"])}
        out = run(dropped, citations=[("core/security/security-baseline.md:42", "guard:secrets", None)])
        self.assertTrue(any("isn't a sync file" in e and "security-baseline.md:42" in e for e in out), out)

    def test_every_stack_lists_every_guard(self):
        two = dict(GOOD, b=stack({}))
        self.assertTrue(any("no entry for guard:secrets" in e for e in run(two)))

    def test_a_playbook_step_that_stops_printing_its_id_fails(self):
        out = run(GOOD, {"guard:trace": "scripts/selftest.sh"}, scripts={"scripts/selftest.sh": 'echo "✓ trace"\n'})
        self.assertTrue(any("guard:trace" in e for e in out), out)

    def test_python_and_workflow_names(self):
        self.assertTrue(guards.names_test("guard:db-grants", "tests/test_x.py", "    def test_guard_db_grants_rule_1(self):"))
        self.assertTrue(guards.names_test("guard:health", ".github/workflows/health.yml", "      - name: guard:health fails loud"))
        self.assertFalse(guards.names_test("guard:db-grants", "tests/x.test.mjs", 'test("guard:db-grantsx", ...)'))


class Grammar(unittest.TestCase):
    def test_all_three_forms_are_read(self):
        md = ("## Enforced by\n\nThe engineering guard does it.\n\n## Next\n\n| # | Rule | Enforced by |\n|---|---|---|\n"
              "| 1 | x | `guard:secrets` |\n| 2 | y | tests of the library |\n\n**Enforced by** review: the owner.\n")
        texts = [t for _, t in guards.enforced_by(md)]
        self.assertEqual(texts, ["The engineering guard does it.", "`guard:secrets`", "tests of the library", "review: the owner."])
        self.assertEqual(len(guards.grammar_problems("x.md", md)), 2)

    def test_code_blocks_are_skipped(self):
        self.assertEqual(guards.grammar_problems("x.md", "```\n| Enforced by |\n|---|\n| anything |\n```\n"), [])

    def test_naming_a_stack_in_core_fails_the_tool_free_check(self):
        sys.argv = [sys.argv[0]]
        src = open(os.path.join(ROOT, "scripts/validate.py")).read()
        vendors = src.split("VENDORS = ")[1].split("\n")[0]
        rx = eval(vendors, {"re": __import__("re")})  # the validator's own pattern, read from its source
        self.assertIsNotNone(rx.search("(stack: cloudflare-supabase)"))


if __name__ == "__main__":
    unittest.main()
