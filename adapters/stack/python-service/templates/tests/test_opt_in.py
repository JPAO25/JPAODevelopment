"""guard:opt-in (core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rule 3). .playbook.json holds
only known keys, every opt-in the stack requires is set (or excused), known and typed, an exception that lowers an opt-in expires within 90 days, and opt-ins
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


def fails(r, required=()):
    return G.opt_in_problems(r, TODAY, required)[0]


class OptIn(unittest.TestCase):
    def test_the_opt_in_checks_catch_unknown_keys_types_opt_ins_left_off_and_long_exceptions(self):
        self.assertEqual(fails(rec({"controlFiles": True, "migrationGuardsFrom": 2})), [])
        self.assertEqual(len(fails(rec({"migrationGuardFrom": 2}))), 1)
        self.assertEqual(len(fails(dict(rec({}), optins={}))), 1)
        self.assertEqual(len(fails(dict(rec(None), upgraded="x"))), 1, "an unknown top-level key fails without optIns too")
        self.assertEqual(len(fails(rec({"controlFiles": "yes"}))), 1)
        self.assertEqual(len(fails(rec({"migrationGuardsFrom": True}))), 1)
        self.assertEqual(len(fails(rec({"migrationGuardsFrom": 0}))), 1)
        self.assertEqual(fails(rec({"migrationGuardsFrom": 2.0})), [], "JSON 2.0 is a whole number, as in JavaScript")
        self.assertEqual(len(fails(rec({"schemaFingerprint": False}))), 1, "an opt-in left off with no exception fails")
        self.assertEqual(fails(rec({"schemaFingerprint": False}, [ex("optIns.schemaFingerprint", "2027-03-01")])), [])
        self.assertEqual(len(fails(rec({"schemaFingerprint": False}, [ex("optIns.schemaFingerprint", "2027-01-01")]))), 1)
        self.assertEqual(len(fails(rec({}, [ex("optIns.controlFiles", "2999-01-01")]))), 1)
        self.assertEqual(fails(rec({}, [ex("optIns.controlFiles", "2027-04-09")])), [])
        self.assertEqual(fails(rec({}, ["not an object"])), [], "a malformed exception is the exceptions guard's to report")

    def test_every_opt_in_the_stack_requires_is_set_or_excused(self):
        self.assertTrue(all(k in G.OPT_INS and G.HOW[k] for k in G.REQUIRED))
        two = ["controlFiles", "dependencyGuard"]
        for r in (rec(None), rec({})):
            self.assertEqual(len(fails(r, two)), 2)
            self.assertTrue(all(f"optIns.{k}" in p for k, p in zip(two, fails(r, two))))
        self.assertEqual(fails(rec({"controlFiles": True, "dependencyGuard": True}), two), [])
        off = rec({"controlFiles": True}, [ex("optIns.dependencyGuard", "2027-03-01")])
        self.assertEqual(fails(off, two), [], "a live exception excuses one")
        self.assertEqual(len(G.opt_in_problems(off, TODAY, two)[1]), 1, "and it's still named")
        for bad in ("2027-01-01", "2999-01-01"):
            self.assertEqual(len(fails(rec({"controlFiles": True}, [ex("optIns.dependencyGuard", bad)]), two)), 1, bad)

    def test_a_key_since_the_last_major_may_wait_one_may_need_another_and_a_retired_one_does_nothing(self):
        for k in G.OPT_INS:
            self.assertTrue(G.HOW.get(k), f"{k} says how to set it")
        self.assertEqual(fails(rec({k: True for k in G.REQUIRED}), G.REQUIRED), [], "only the required ones are asked for")
        needs = {"openApi": "controlFiles"}
        self.assertIn("optIns.openApi needs optIns.controlFiles", G.opt_in_problems(rec({"openApi": True}), TODAY, [], needs=needs)[0][0])
        self.assertEqual(G.opt_in_problems(rec({"openApi": True, "controlFiles": True}), TODAY, [], needs=needs)[0], [])
        self.assertTrue(all(k in G.OPT_INS for pair in G.NEEDS.items() for k in pair))
        self.assertEqual(len(fails(rec({"oldGuard": True}))), 1)
        self.assertEqual(G.opt_in_problems(rec({"oldGuard": "anything"}), TODAY, [], retired=["oldGuard"])[0], [], "a retired key is accepted")
        self.assertEqual(G.ratchet_problems(rec({"oldGuard": True}), rec({}), TODAY, ["oldGuard"]), [], "and may be removed")
        self.assertFalse(set(G.RETIRED) & set(G.OPT_INS), "a key is live or retired, not both")

    def test_the_ratchet_catches_every_way_to_lower_an_opt_in(self):
        base = rec({"controlFiles": True, "dependencyGuard": True, "migrationGuardsFrom": 2, "schemaFingerprint": True})
        self.assertEqual(G.ratchet_problems(base, base, TODAY), [])
        self.assertEqual(G.ratchet_problems(None, rec({"controlFiles": True}), TODAY), [])
        self.assertEqual(G.ratchet_problems({}, rec({"controlFiles": True}), TODAY), [], "an empty base record is still a base")
        o = base["optIns"]
        cases = {"dependencyGuard": rec({k: v for k, v in o.items() if k != "dependencyGuard"}),
                 "controlFiles": rec(dict(o, controlFiles=False)), "schemaFingerprint": rec(dict(o, schemaFingerprint=False))}
        for key, head in cases.items():
            self.assertEqual(len(G.ratchet_problems(base, head, TODAY)), 1, key)
            self.assertEqual(G.ratchet_problems(base, dict(head, exceptions=[ex(f"optIns.{key}", "2027-03-01")]), TODAY), [], key)
        up = rec(dict(o, migrationGuardsFrom=999), [ex("optIns.migrationGuardsFrom", "2027-03-01")])
        self.assertEqual(len(G.ratchet_problems(base, up, TODAY)), 1, "raising the cutoff fails, exception or not")
        self.assertEqual(G.ratchet_problems(rec({"controlFiles": False}), rec({}), TODAY), [], "removing a key that was off lowers nothing")
        self.assertEqual(len(G.ratchet_problems(base, rec(None, [ex("optIns.controlFiles", "2027-03-01")]), TODAY)), 1)
        self.assertEqual(len(G.ratchet_problems(base, None, TODAY)), 1)

    def test_guard_opt_in_the_record_holds_only_known_keys_and_typed_opt_ins(self):
        self.assertTrue(os.path.exists(P), ".playbook.json is the playbook record: restore it (git checkout -- .playbook.json)")
        problems, warnings = G.opt_in_problems(json.load(open(P)))
        for w in warnings:
            print(f"guard:opt-in (warning): {w}")
        self.assertEqual(problems, [], "\n".join(problems))

    def test_guard_opt_in_opt_ins_only_go_up_against_the_base(self):
        base = os.environ.get("PLAYBOOK_BASE")
        if not base:
            print("guard:opt-in: no PLAYBOOK_BASE (a local run): the ratchet runs in CI against the pull request's base")
            return
        git = lambda *a: subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(git("rev-parse", "--verify", f"{base}^{{commit}}").returncode, 0, f"PLAYBOOK_BASE={base} can't be read: fetch the base (a shallow checkout needs depth 2)")
        had = git("ls-tree", "--name-only", base, ".playbook.json").stdout.strip() == ".playbook.json"
        before = json.loads(git("show", f"{base}:.playbook.json").stdout) if had else None
        after = json.load(open(P)) if os.path.exists(P) else None
        self.assertEqual(G.ratchet_problems(before, after), [])


if __name__ == "__main__":
    unittest.main()
