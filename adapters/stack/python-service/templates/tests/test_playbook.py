"""The playbook record (.playbook.json): version, profile, adapters, exceptions, and AGENTS.md saying the same version.
Drift itself is the consistency sweep's job: node scripts/playbook-drift.mjs --playbook <stack adapter dir> (Node 20+)."""
import datetime
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, ".playbook.json")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from review_dates import adr_reviews, read_adrs, review_date  # noqa: E402


def exception_problems(items, today=None):
    today = today or datetime.date.today().isoformat()
    problems, ids = [], set()
    for i, e in enumerate(items or []):
        at = f"exceptions[{i}] ({e.get('id', '?')})"
        for k in ("id", "rule", "owner", "reason", "expires"):
            if not isinstance(e.get(k), str) or not e[k].strip():
                problems.append(f"{at}: {k} is missing")
        if e.get("id") in ids:
            problems.append(f"{at}: id is used twice")
        ids.add(e.get("id"))
        exp = e.get("expires", "")
        if isinstance(exp, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", exp) and exp < today:
            problems.append(f"{at}: expired on {exp}; renew it with a new reason and date, or remove it and follow the rule")
    return problems


def exception_warnings(items, today=None):
    """An exception coming up on its expiry warns from 14 days ahead (ADR-0001 rule 12)."""
    today = datetime.date.fromisoformat(today or datetime.date.today().isoformat())
    out = []
    for e in items or []:
        exp = e.get("expires", "") if isinstance(e, dict) else ""
        if isinstance(exp, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", exp):
            left = (datetime.date.fromisoformat(exp) - today).days
            if 0 <= left <= 14:
                out.append(f"exception {e.get('id')} ({e.get('rule')}) expires on {exp}, in {left} days: renew it with a new reason, or follow the rule")
    return out


@unittest.skipUnless(os.path.exists(P), "no .playbook.json")
class PlaybookRecord(unittest.TestCase):
    def setUp(self):
        self.m = json.load(open(P))

    def test_version_and_files(self):
        self.assertRegex(self.m["playbook"], r"^\d+\.\d+\.\d+$")
        for dest, f in self.m["files"].items():
            self.assertIn(f["mode"], ("sync", "seed"), dest)
            self.assertRegex(f["base"], r"^[0-9a-f]{64}$", dest)

    def test_profile_and_adapters(self):
        fix = "run node scripts/playbook-drift.mjs --playbook <stack adapter dir> --apply once more"
        self.assertIn(self.m.get("profile"), ("lightweight", "standard", "advanced"), fix)
        for k in ("stack", "ci", "ai"):
            self.assertRegex((self.m.get("adapters") or {}).get(k, ""), r"^[a-z0-9-]+$", fix)

    def test_guard_exceptions_have_owner_reason_and_unexpired_date(self):
        self.assertEqual(exception_problems(self.m.get("exceptions")), [])

    def test_advanced_has_its_team_files(self):
        if self.m.get("profile") == "advanced":
            for f in ("docs/team/raci.md", ".github/CODEOWNERS"):
                self.assertTrue(os.path.exists(os.path.join(ROOT, f)), f"{f} exists")

    def test_agents_names_the_same_version(self):
        said = re.search(r"project playbook v(\d+\.\d+\.\d+)", open(os.path.join(ROOT, "AGENTS.md")).read())
        self.assertEqual(said and said.group(1), self.m["playbook"], "AGENTS.md and .playbook.json agree")


class Dated(unittest.TestCase):
    def test_guard_dated_exceptions_expiring_within_14_days_warn(self):
        """This stack has no Health or Release, so dated guards only warn."""
        ok = {"id": "EX-1", "rule": "r", "owner": "o", "reason": "r"}
        self.assertEqual(len(exception_warnings([{**ok, "expires": "2027-01-11"}], "2027-01-10")), 1)
        self.assertEqual(exception_warnings([{**ok, "expires": "2027-03-01"}], "2027-01-10"), [])
        self.assertEqual(exception_warnings([{**ok, "expires": "2027-01-09"}], "2027-01-10"), [])
        if os.path.exists(P):
            for w in exception_warnings(json.load(open(P)).get("exceptions")):
                print(f"- guard:dated warning: {w}")

    def test_guard_dated_a_decisions_review_date_warns_and_never_fails_once_it_can_be_read(self):
        """A passed date is listed in the status report (ADR-0004 rule 4). One that can't be read fails."""
        def adr(status, by, when="**Revisit when:** x\n"):
            return adr_reviews([("docs/adr/0002-x.md", f"# ADR-0002: x\n\n**Status:** {status}\n{when}" + ("" if by is None else f"**Review by:** {by}\n"))], "2027-01-10")
        self.assertEqual(adr("Accepted (2027-01-01)", "2027-06-01"), ([], []))
        for d in ("2027-01-09", "2020-01-01", "2027-01-10", "2027-01-24"):
            problems, warnings = adr("Implemented (merged 2027-01-01)", d)
            self.assertEqual((problems, len(warnings)), ([], 1), d)
            self.assertIn("0002-x.md", warnings[0])
        self.assertEqual(adr("Accepted", "2027-01-25")[1], [])
        for d in ("", " ", "2027-02-30", "2027-1-1", "next year", "none", "none:", "none: {{why it never needs one}}", "2027-06-011", "YYYY-MM-DD"):
            self.assertEqual(len(adr("Accepted", d)[0]), 1, d)
        self.assertEqual(review_date("none: a public standard", "2027-01-10"), (None, None))
        self.assertEqual(review_date("2027-06-01 (after the season)", "2027-01-10"), (None, None))
        for s in ("Proposed", "Rejected (2027-01-01: too costly)", "Superseded by ADR-0003"):
            self.assertEqual(adr(s, "2020-01-01"), ([], []), f"{s} isn't in force")
        self.assertEqual(len(adr("Deprecated (built 2026-01-01)", "2020-01-01")[1]), 1, "a deprecated one still is")
        self.assertEqual(adr("Accepted", None), ([], []), "one from before the template had the line")
        self.assertEqual([len(x) for x in adr("Accepted", "Q3", "")], [0, 1], "a date line of the project's own, from before the template had one, only warns")
        problems, warnings = adr_reviews(read_adrs(ROOT))
        for w in warnings:
            print(f"- guard:dated warning: {w}")
        self.assertEqual(problems, [])


class Checker(unittest.TestCase):
    def test_the_exception_checker_catches_what_it_should(self):
        ok = {"id": "EX-1", "rule": "r", "owner": "o", "reason": "r", "expires": "2999-01-01"}
        self.assertEqual(exception_problems([ok]), [])
        self.assertEqual(len(exception_problems([{**ok, "expires": "2000-01-01"}])), 1)
        self.assertEqual(len(exception_problems([{**ok, "owner": ""}])), 1)
        self.assertEqual(len(exception_problems([ok, ok])), 1)
