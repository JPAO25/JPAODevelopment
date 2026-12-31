"""guard:contract-examples (playbook: core/engineering/api-design.md; ADR-0004 rule 7). Every request body and response
docs/api/openapi.json describes has an example, and every example fits its own schema. The rules are in
scripts/contract_examples.py; the cases in contract-cases.json. It waits for optIns.contractExamples."""
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from contract_examples import SCHEMAS, SPEC, WORDS, contract_problems, value_problems, word_problems  # noqa: E402

with open(os.path.join(ROOT, "tests/contract-cases.json"), encoding="utf-8") as h:
    CASES = json.load(h)
DOC = {"components": CASES["components"]}


class ContractExamples(unittest.TestCase):
    def test_each_schema_word_accepts_what_fits_and_refuses_what_does_not(self):
        for c in CASES["words"]:
            self.assertEqual(word_problems(DOC, c["schema"], "x"), [], c["word"])
            for v in c["good"]:
                self.assertEqual(value_problems(DOC, c["schema"], v), [], (c["schema"], v))
            for v in c["bad"]:
                self.assertTrue(value_problems(DOC, c["schema"], v), (c["schema"], v))
        tried = {c["word"] for c in CASES["words"] if c["bad"]}
        self.assertEqual((set(WORDS) | set(SCHEMAS)) - tried, set(), "every word has a case that fails")

    def test_a_schema_word_the_checker_does_not_know_fails_by_name(self):
        for s in CASES["unknown"]:
            self.assertRegex((word_problems(DOC, s, "x") or [""])[0], r'doesn\'t know the schema word "\w+"', s)
        for s in CASES["unreadable"]:
            self.assertRegex((word_problems(DOC, s, "x") or [""])[0], "can't be read|leads nowhere", s)

    def test_a_missing_or_false_example_fails_and_names_its_operation(self):
        for c in CASES["documents"]:
            self.assertEqual(sorted(p.replace('["a", "b"]', '["a","b"]') for p in contract_problems(c["doc"])[0]), sorted(c["problems"]), c["name"])
        self.assertEqual(len(contract_problems([])[0]), 1)

    def test_guard_contract_examples_every_documented_body_has_a_true_example(self):
        p = os.path.join(ROOT, ".playbook.json")
        if not (os.path.exists(p) and (json.load(open(p)).get("optIns") or {}).get("contractExamples") is True):
            print("- guard:contract-examples is off: optIns.contractExamples isn't set")
            return
        self.assertTrue(os.path.exists(os.path.join(ROOT, SPEC)), f"{SPEC} is missing (start it with node scripts/playbook-drift.mjs --playbook <dir> --seed {SPEC})")
        with open(os.path.join(ROOT, SPEC), encoding="utf-8") as h:
            problems, operations, examples = contract_problems(json.load(h))
        print(f"- guard:contract-examples read {examples} example(s) of {operations} operation(s)")
        self.assertEqual(problems, [])
