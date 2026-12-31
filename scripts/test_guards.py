"""Fixtures for scripts/guards.py (ADR-0001, REQ-001 AC-1): the registries and the "Enforced by" grammar catch what
they should. Run by scripts/selftest.sh as guard:guard-checks."""
import json
import os
import sys
import tempfile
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


class Templates(unittest.TestCase):
    """REQ-007 AC-15: an AI adapter's templates are held to the same rules as a stack's, also in its opt-in list."""

    def problems(self, files):
        with tempfile.TemporaryDirectory() as d:
            for path, text in files.items():
                os.makedirs(os.path.dirname(os.path.join(d, path)), exist_ok=True)
                with open(os.path.join(d, path), "w", encoding="utf-8") as f:
                    f.write(text if isinstance(text, str) else json.dumps(text))
            return "\n".join(guards.template_problems(d))

    def test_each_adapter_lists_exactly_its_templates_once(self):
        one = lambda src, mode="sync": {"src": src, "dest": src, "mode": mode}
        wait = lambda src: {**one(src), "optIn": "agentLimits"}
        ok = {"adapters/ai/x/files.json": {"files": [one("a")], "optInFiles": [wait("b"), wait("../../../common/templates/c")]}, "adapters/ai/x/templates/a": "1",
              "adapters/ai/x/templates/b": "2", "adapters/common/templates/c": "3", "adapters/ai/only-text/README.md": "x", "adapters/stack/s/files.json": {"files": []}}
        self.assertEqual(self.problems(ok), "")
        for name, change, want in [
                ("a missing template", {"adapters/ai/x/files.json": {"files": [one("a"), one("gone")], "optInFiles": ok["adapters/ai/x/files.json"]["optInFiles"]}}, "no template gone"),
                ("a missing template in the opt-in list", {"adapters/ai/x/files.json": {"files": [one("a")], "optInFiles": [*ok["adapters/ai/x/files.json"]["optInFiles"], wait("gone")]}}, "no template gone"),
                ("a duplicate of a stack's template", {"adapters/stack/s/files.json": {"files": [one("z")]}, "adapters/stack/s/templates/z": "1"}, "duplicate templates"),
                ("a duplicate in the opt-in list", {"adapters/common/templates/c": "2"}, "duplicate templates"),
                ("a template nobody lists", {"adapters/ai/x/templates/.d": "4"}, "not listed"),
                ("templates with no files.json", {"adapters/ai/y/templates/e": "5"}, "not listed"),
                ("a files.json that isn't JSON", {"adapters/ai/x/files.json": "{"}, "x/files.json: can't be read"),
                ("an entry with no src", {"adapters/ai/x/files.json": {"files": [{"dest": "a", "mode": "sync"}]}}, "needs a src"),
                ("an entry that is only a name", {"adapters/ai/x/files.json": {"files": ["a"]}}, "needs a src"),
                ("an unknown mode", {"adapters/ai/x/files.json": {"files": [one("a", "copy")], "optInFiles": ok["adapters/ai/x/files.json"]["optInFiles"]}}, "mode copy"),
                ("a path in the stack's list and the adapter's", {"adapters/stack/s/files.json": {"files": [{**one("z"), "dest": "b"}]}, "adapters/stack/s/templates/z": "7"}, "b is in both adapters/stack/s/files.json and adapters/ai/x/files.json"),
                ("a path listed twice", {"adapters/ai/x/files.json": {"files": [one("a"), one("a")], "optInFiles": ok["adapters/ai/x/files.json"]["optInFiles"]}}, "a is listed twice"),
                ("a waiting file in the list older scripts read", {"adapters/ai/x/files.json": {"files": [one("a"), wait("b")], "optInFiles": [wait("../../../common/templates/c")]}}, "belongs in optInFiles"),
                ("a shared template nobody uses", {"adapters/common/templates/f": "6"}, "no adapter's files.json")]:
            with self.subTest(name):
                self.assertIn(want, self.problems({**ok, **change}))


class Registries(unittest.TestCase):
    def test_warn_only_is_allowed_only_beside_a_file_with_a_known_reason(self):
        sync, files = {"tests/secrets.test.mjs": "tests/secrets.test.mjs"}, {"tests/secrets.test.mjs": NODE_TEST}
        dated = 'test("guard:dated: x", () => {});\n'
        ok = {"a": stack({"guard:dated": {"file": "tests/d.test.mjs", "warnOnly": "no Health or Release"}}, {"tests/d.test.mjs": "tests/d.test.mjs"}, {"tests/d.test.mjs": dated})}
        self.assertEqual(run(ok), [])
        bad = {"a": stack({"guard:dated": {"file": "tests/d.test.mjs", "warnOnly": "too busy"}}, {"tests/d.test.mjs": "tests/d.test.mjs"}, {"tests/d.test.mjs": dated})}
        self.assertEqual(len(run(bad)), 1)
        other = {"a": stack({"guard:secrets": {"file": "tests/secrets.test.mjs", "warnOnly": "no Health or Release"}}, sync, files)}
        self.assertEqual(len(run(other)), 1, "only dated guards may only warn")
        alone = {"a": stack({"guard:x": {"none": "no database", "warnOnly": "no Health or Release"}})}
        self.assertEqual(len(run(alone)), 1)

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
        errors = []
        guards.schema_check({"id": "stack/x", "about": "x", "defaults": {"profile": "standard", "adapters": {"stack": "x", "ci": "c", "ai": "a"}},
                             "guards": {"guard:secrets": 5}, "controlFiles": ["tests/"], "optIns": {}}, schema, schema, "adapter.json", errors)
        self.assertTrue(any("guard:secrets" in e and "expected object" in e for e in errors), errors)
        errors = []
        guards.schema_check({"id": "stack/x", "about": "x", "defaults": {"profile": "standard", "adapters": {"stack": "x", "ci": "c", "ai": "a"}},
                             "guards": {"guard:secrets": {"file": "tests/x.test.mjs"}}, "controlFiles": ["tests/"], "optIns": {},
                             "agentLimits": {"deployCommands": [], "checkHosts": ["registry.example"]}}, schema, schema, "adapter.json", errors)
        self.assertEqual(errors, [])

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
        self.assertIsNotNone(guards.VENDORS.search("(stack: cloudflare-supabase)"))

    def test_bold_with_colon_plain_lead_and_header_variants_are_read(self):
        md = ("**Enforced by:** the stack's test does it\n\nEnforced by: nobody\n\n| Rule | **Enforced By (test)** |\n|---|---|\n| x | a test |\n\n"
              "## Enforced by\n\n`guard:secrets`: first line.\n\nand a second line that names nothing\n")
        self.assertEqual(len(guards.grammar_problems("x.md", md)), 4)

    def test_a_malformed_id_passes_neither_check(self):
        md = "| # | Rule | Enforced by |\n|---|---|---|\n| 1 | x | `guard:made-up-` |\n"
        self.assertEqual(len(guards.grammar_problems("x.md", md)), 1)
        self.assertTrue(any("isn't a well-formed guard ID" in e for e in run(GOOD, citations=[("x.md:3", g, None) for _, g in guards.cited(md)])))


class Names(unittest.TestCase):
    def test_commented_skipped_and_prefix_tests_dont_count(self):
        self.assertFalse(guards.names_test("guard:x", "t.test.mjs", '// test("guard:x: y", () => {});'))
        self.assertFalse(guards.names_test("guard:x", "t.test.mjs", 'test("guard:x: y", { skip: true }, () => {});'))
        self.assertFalse(guards.names_test("guard:x", "t.test.mjs", 'test.skip("guard:x: y", () => {});'))
        self.assertFalse(guards.names_test("guard:db-grants", "t.test.mjs", 'test("guard:db-grants-old: y", () => {});'))
        self.assertTrue(guards.names_test("guard:x", "t.test.mjs", 'test("guard:x: y", { skip: !hasSite }, () => {});'))
        self.assertFalse(guards.names_test("guard:db", "t.py", "    def test_guard_dbx(self):"))
        self.assertFalse(guards.names_test("guard:x", "t.py", "    @unittest.skip('later')\n    def test_guard_x_y(self):"))
        self.assertFalse(guards.names_test("guard:x", "t.py", "    # def test_guard_x_y(self):"))
        self.assertFalse(guards.prints_id("guard:trace", 'echo "✓ guard:trace-off"'))
        self.assertFalse(guards.prints_id("guard:trace", '# echo "✓ guard:trace"'))
        self.assertTrue(guards.prints_id("guard:trace", '  echo "✓ guard:trace docs"'))


class Citations(unittest.TestCase):
    def test_a_stack_scoped_citation_needs_that_stack_to_ship_it(self):
        two = dict(GOOD, b=stack({"guard:secrets": {"file": "tests/secrets.test.mjs"}}, {"tests/secrets.test.mjs": "tests/secrets.test.mjs"},
                                 {"tests/secrets.test.mjs": NODE_TEST}))
        self.assertEqual(run(two, citations=[("adr.md:5", "guard:secrets", "b")]), [])
        nodb = {"a": stack({"guard:db-grants": {"none": "no database"}})}
        self.assertTrue(any("isn't a guard this stack ships" in e for e in run(nodb, citations=[("adr.md:5", "guard:db-grants", "a")])))

    def test_core_cannot_cite_a_guard_every_stack_sets_to_none(self):
        nodb = {"a": stack({"guard:db-grants": {"none": "no database"}})}
        self.assertTrue(any("isn't shipped by any stack" in e for e in run(nodb, citations=[("core/s.md:1", "guard:db-grants", None)])))

    def test_one_id_in_both_registries_fails(self):
        out = run(GOOD, {"guard:secrets": "scripts/selftest.sh"}, scripts={"scripts/selftest.sh": 'echo "guard:secrets"\n'})
        self.assertTrue(any("also a project guard" in e for e in out), out)

    def test_a_none_reason_that_contradicts_a_shipped_guard_fails(self):
        a = {"a": stack({"guard:fetch-allowlist": {"file": "t.test.mjs"}, "guard:fetch-budget": {"none": "no outbound fetch"}},
                        {"t.test.mjs": "t.test.mjs"}, {"t.test.mjs": 'test("guard:fetch-allowlist: x", () => {});'})}
        self.assertTrue(any("contradicts" in e for e in run(a)))



class ProductionSwitch(unittest.TestCase):
    """guard:production-switch: each skill as it is passes; without any one step, or with one emptied, it fails."""

    def test_each_skill_keeps_its_three_steps(self):
        for sid in guards.SWITCH_SKILLS:
            md = open(os.path.join(ROOT, "skills", sid, "SKILL.md"), encoding="utf-8").read()
            self.assertEqual(guards.switch_problems(sid, md), [])
            for label in guards.SWITCH_STEPS:
                with self.subTest(skill=sid, step=label):
                    line = next(l for l in md.split("\n") if f"**{label}.**" in l)
                    self.assertTrue(guards.switch_problems(sid, md.replace(line, "")), "the step removed")
                    self.assertTrue(guards.switch_problems(sid, md.replace(line, f"- **{label}.** As usual.")), "the step emptied")
                    self.assertTrue(guards.switch_problems(sid, md.replace(line, f"<!-- {line} -->")), "the step commented out")
                    self.assertTrue(guards.switch_problems(sid, md + "\n" + line), "two versions of it")
                    self.assertTrue(guards.switch_problems(sid, md + f"\n  **{label}:** when there's time."), "a second, looser one")
                    self.assertTrue(guards.switch_problems(sid, md.replace(line, f"~~~\n{line}\n~~~")), "the step in a code block")
                    self.assertTrue(guards.switch_problems(sid, md.replace(line, f"````text\n{line}\n````")), "the step in a four-mark code block")
                    self.assertTrue(guards.switch_problems(sid, md + "\n__Switch off.__ Optional.\n"), "a second step in the other bold")
            for a, b in (("never has it", "never needs to ask for it"), ("never with a real change", "with any change"), (" at the account or revokes the credential", " in this thread")):
                self.assertIn(a, md)
                self.assertTrue(guards.switch_problems(sid, md.replace(a, b)), a)

    def test_off_comes_after_on(self):
        md = open(os.path.join(ROOT, "skills/release/SKILL.md"), encoding="utf-8").read()
        on, off = (next(l for l in md.split("\n") if f"**{x}.**" in l) for x in ("Switch on", "Switch off"))
        self.assertTrue(guards.switch_problems("release", md.replace(on, "@@").replace(off, on).replace("@@", off)))


class OwnCheck(unittest.TestCase):
    """This repository's Check and the three templates decide on a draft the same way (core/process/ci-standard.md)."""
    def step(self, path, job):
        text = open(os.path.join(ROOT, path)).read()
        body = text[text.index(f"\n  {job}:\n"):]
        head, _, after = body.partition("    steps:\n")
        self.assertNotRegex(head, r"(?m)^    if:.*(draft|false)|^    needs:", f"{path}: a skipped required check counts as passed")
        lines = [line for line in after.split("\n") if not line.strip().startswith("#")]
        end = next(n for n, line in enumerate(lines) if n and line.startswith("      - "))
        return lines[:end]

    def test_the_required_job_is_never_skipped_for_a_draft_and_its_first_step_is_the_templates(self):
        own = self.step(".github/workflows/check.yml", "selftest")
        self.assertIn("Still a draft?", own[0])
        for s in ("cloudflare-supabase", "agent-bot", "python-service"):
            self.assertEqual(self.step(f"adapters/stack/{s}/templates/github/workflows/ci.yml", "check"), own, s)


if __name__ == "__main__":
    unittest.main()
