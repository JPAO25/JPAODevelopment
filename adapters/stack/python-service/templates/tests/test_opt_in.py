"""guard:opt-in (core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rule 3). .playbook.json holds
only known keys, its opt-ins are known and typed, an exception that lowers an opt-in expires within 90 days, and opt-ins
only go up against the pull request's base (the Check workflow sets PLAYBOOK_BASE; a local run has no base and says so)."""
import importlib.util
import json
import os
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location("playbook_guards", os.path.join(ROOT, "scripts/playbook_guards.py"))
G = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(G)
P = os.path.join(ROOT, ".playbook.json")
TODAY = "2027-01-10"


def rec(opt_ins, exceptions=()):
    r = {"playbook": "2.6.0", "profile": "standard", "adapters": {}, "values": {}, "files": {}, "exceptions": list(exceptions)}
    if opt_ins is not None:
        r["optIns"] = opt_ins
    return r


def ex(rule, expires):
    return {"id": "EX-1", "rule": rule, "owner": "owner", "reason": "r", "expires": expires}


class OptIn(unittest.TestCase):
    def test_the_opt_in_checks_catch_unknown_keys_types_and_long_exceptions(self):
        self.assertEqual(G.opt_in_problems(rec({"controlFiles": True, "migrationGuardsFrom": 2}), TODAY), [])
        self.assertEqual(len(G.opt_in_problems(rec({"migrationGuardFrom": 2}), TODAY)), 1)
        self.assertEqual(len(G.opt_in_problems(dict(rec({}), optins={}), TODAY)), 1)
        self.assertEqual(len(G.opt_in_problems(rec({"controlFiles": "yes"}), TODAY)), 1)
        self.assertEqual(len(G.opt_in_problems(rec({"migrationGuardsFrom": True}), TODAY)), 1)
        self.assertEqual(len(G.opt_in_problems(rec({}, [ex("optIns.controlFiles", "2999-01-01")]), TODAY)), 1)
        self.assertEqual(G.opt_in_problems(rec({}, [ex("optIns.controlFiles", "2027-04-09")]), TODAY), [])

    def test_the_ratchet_catches_every_way_to_lower_an_opt_in(self):
        base = rec({"controlFiles": True, "dependencyGuard": True, "migrationGuardsFrom": 2})
        self.assertEqual(G.ratchet_problems(base, base, TODAY), [])
        self.assertEqual(G.ratchet_problems(None, rec({"controlFiles": True}), TODAY), [])
        cases = {"dependencyGuard": rec({"controlFiles": True, "migrationGuardsFrom": 2}),
                 "controlFiles": rec({"controlFiles": False, "dependencyGuard": True, "migrationGuardsFrom": 2}),
                 "migrationGuardsFrom": rec({"controlFiles": True, "dependencyGuard": True, "migrationGuardsFrom": 999})}
        for key, head in cases.items():
            self.assertEqual(len(G.ratchet_problems(base, head, TODAY)), 1, key)
            head = dict(head, exceptions=[ex(f"optIns.{key}", "2027-03-01")])
            self.assertEqual(G.ratchet_problems(base, head, TODAY), [], key)
        self.assertEqual(len(G.ratchet_problems(base, rec(None, [ex("optIns.controlFiles", "2027-03-01")]), TODAY)), 1)
        self.assertEqual(len(G.ratchet_problems(base, None, TODAY)), 1)

    def test_guard_opt_in_the_record_holds_only_known_keys_and_typed_opt_ins(self):
        self.assertTrue(os.path.exists(P), ".playbook.json is the playbook record: restore it (git checkout -- .playbook.json)")
        record = json.load(open(P))
        self.assertEqual(G.opt_in_problems(record), [])
        if not record.get("optIns"):
            print("guard:opt-in: no opt-ins set yet; the new guards stay off (see the changelog's After upgrading)")

    def test_guard_opt_in_opt_ins_only_go_up_against_the_base(self):
        base = os.environ.get("PLAYBOOK_BASE")
        if not base:
            print("guard:opt-in: no PLAYBOOK_BASE (a local run): the ratchet runs in CI against the pull request's base")
            return
        r = subprocess.run(["git", "show", f"{base}:.playbook.json"], cwd=ROOT, capture_output=True, text=True)
        before = json.loads(r.stdout) if r.returncode == 0 else None
        after = json.load(open(P)) if os.path.exists(P) else None
        self.assertEqual(G.ratchet_problems(before, after), [])


if __name__ == "__main__":
    unittest.main()
