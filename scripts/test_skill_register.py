"""The skill register's and front matter's checks catch what they should (scripts/skill_register.py)."""
import datetime, json, os, shutil, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skill_register as sr

TODAY = datetime.date(2030, 1, 15)


class Register(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(); self.addCleanup(shutil.rmtree, self.root)
        self.put("skills/project-playbook/VERSION", "1.0.0\n")
        self.put("skills/project-playbook/SKILL.md", "v1.0.0 text"); self.put("skills/project-playbook/skill.json", {"version": "1.0.0", "guardrails": {"tier": "T3"}})
        self.put("report.md", "x")
        self.row = {"id": "project-playbook", "why": "w", "measure": "m", "verdict": "keep", "reviewed": "2030-01-10", "report": "report.md", "nextReview": "2030-07-10", "fingerprint": sr.fingerprint("project-playbook", self.root)}
        self.save()
        self.put("evals/triggers.json", {"cases": [{"id": "T-1", "request": "r", "expect": "project-playbook"}, {"id": "T-2", "request": "r", "expect": None}]})

    def put(self, path, v):
        p = os.path.join(self.root, path); os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w") as f: f.write(v if isinstance(v, str) else json.dumps(v))

    def save(self, *rows): self.put("skills/register.json", {"skills": list(rows) or [self.row]})
    def errors(self): return sr.problems(self.root, TODAY)[0]

    def test_a_good_register_passes(self): self.assertEqual(sr.problems(self.root, TODAY), ([], []))

    def test_changed_text_fails_until_recorded(self):
        self.put("skills/project-playbook/SKILL.md", "v1.0.0 other text")
        self.assertEqual(len(self.errors()), 1); self.assertIn("changed since", self.errors()[0])

    def test_a_changed_contract_or_script_fails_too(self):
        self.put("skills/project-playbook/scripts/x.py", "1"); self.assertIn("changed since", self.errors()[0])

    def test_a_release_that_only_bumps_the_version_passes(self):
        self.put("skills/project-playbook/VERSION", "2.0.0\n"); self.put("skills/project-playbook/SKILL.md", "v2.0.0 text")
        self.put("skills/project-playbook/skill.json", {"version": "2.0.0", "guardrails": {"tier": "T3"}})
        self.assertEqual(self.errors(), [])

    def test_a_skill_with_no_row_and_a_row_with_no_skill_fail(self):
        self.save({**self.row, "id": "gone"})
        self.assertTrue(any("exactly one row" in e for e in self.errors())); self.assertTrue(any("no folder" in e for e in self.errors()))

    def test_a_review_date_too_far_away_fails_and_a_passed_one_warns(self):
        self.save({**self.row, "nextReview": "2031-01-10"}); self.assertIn("more than 6 months", self.errors()[0])
        self.save({**self.row, "reviewed": "2029-06-01", "nextReview": "2029-12-01"})
        errors, warnings = sr.problems(self.root, TODAY); self.assertEqual(errors, []); self.assertEqual(len(warnings), 1)

    def test_a_report_that_does_not_exist_fails(self):
        self.save({**self.row, "report": "none.md"}); self.assertIn("doesn't exist", self.errors()[0])

    def test_cases_must_name_real_skills_and_cover_each(self):
        self.put("evals/triggers.json", {"cases": [{"id": "T-1", "request": "r", "expect": "nope"}]})
        self.assertEqual(len(self.errors()), 2)
        self.setUp(); self.put("evals/project-playbook/a/case.json", {"about": "a", "prompt": "p", "assertions": ["one"]})
        self.assertIn("at least two assertions", self.errors()[0])

    def test_dates_near_a_month_end(self):
        self.assertEqual(sr.add_months(datetime.date(2030, 8, 31), 6), datetime.date(2031, 2, 28))
        self.assertEqual(sr.add_months(datetime.date(2030, 12, 5), 12), datetime.date(2031, 12, 5))

    def test_a_list_of_skills_is_an_error_not_a_crash(self):
        self.put("evals/triggers.json", {"cases": [{"id": "T-1", "request": "r", "expect": "project-playbook"}, {"id": "T-2", "request": "r", "expect": ["project-playbook"]}]})
        self.assertEqual(len(self.errors()), 1)

class FrontMatter(unittest.TestCase):
    def of(self, description, name="a-b"): return sr.front_matter_problems("x", f"---\nname: {name}\ndescription: {description}\n---\n")

    def test_what_strict_parsers_accept(self):
        self.assertEqual(self.of('"Does this: that"'), []); self.assertEqual(self.of('"yes"'), [])

    def test_what_they_refuse(self):
        for d in ("Plain words", "yes", "Does this: that", "a #comment", "ends with:", "- a list", "'single", '"unclosed', '"bad \\q escape"'): self.assertTrue(self.of(d), d)
        self.assertTrue(self.of('"' + "x" * 1025 + '"')); self.assertTrue(self.of('""')); self.assertTrue(self.of('"x"', "A_b")); self.assertTrue(self.of('"x"', "a--b"))
        self.assertTrue(sr.front_matter_problems("x", "name: a\n"))


if __name__ == "__main__": unittest.main()
