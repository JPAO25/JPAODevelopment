"""guard:agent-limits (playbook: ADR-0002 rule 3): the AI tool's config still holds every limit the playbook ships, and
no hook or rule answers for the owner. It runs once optIns.agentLimits is true; the checks are in
scripts/agent_limits.py, and tests/agent-limits-cases.json proves them on good and bad configs."""
import copy
import importlib.util
import json
import os
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location("agent_limits", os.path.join(ROOT, "scripts/agent_limits.py"))
A = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(A)
with open(os.path.join(ROOT, "tests/agent-limits-cases.json"), encoding="utf-8") as _f:
    CASES = json.load(_f)


def merge(a, b):
    for k, v in b.items():
        a[k] = [*a.get(k, []), *v] if isinstance(v, list) else merge(a.get(k, {}), v) if isinstance(v, dict) else v
    return a


class AgentLimits(unittest.TestCase):
    maxDiff = None

    def test_each_bad_config_fails_for_its_own_reason_and_pasting_whats_missing_fixes_it(self):
        shipped, path = CASES["claude"]["shipped"], ".claude/settings.json"
        ship = json.dumps(shipped)
        for c in CASES["claude"]["cases"]:
            with self.subTest(c["name"]):
                own = c["own"]
                self.assertEqual(A.claude_problems(path, own if isinstance(own, str) else json.dumps(own), ship), c["problems"])
                if isinstance(own, str):
                    continue
                self.assertEqual(A.differences(own, shipped), c["differences"], "what the summary lists")
                pasted = merge(copy.deepcopy(own), A.missing_from(own, shipped))
                self.assertEqual([p for p in A.claude_problems(path, json.dumps(pasted), ship) if "a limit is missing" in p], [], "pasted")

    def test_a_codex_file_keeps_each_line_and_the_summary_says_what_wasnt_read(self):
        shipped = CASES["codex"]["shipped"]
        for c in CASES["codex"]["cases"]:
            with self.subTest(c["name"]):
                self.assertEqual(A.codex_problems(".codex/config.toml", c["own"], shipped), c["problems"])
                self.assertEqual(A.codex_differences(c["own"], shipped), c["differences"])
        for s in CASES["servers"]:
            self.assertEqual(A.servers(json.dumps(s["mcp"])), s["lines"])

    def test_the_projects_record_decides_what_is_checked(self):
        record = lambda ai, opt: {"adapters": {"ai": ai}, "optIns": opt}
        on = {"controlFiles": True, "agentLimits": True}
        with tempfile.TemporaryDirectory() as d:
            def put(path, text):
                os.makedirs(os.path.dirname(os.path.join(d, path)) or d, exist_ok=True)
                with open(os.path.join(d, path), "w", encoding="utf-8") as f:
                    f.write(text)
            self.assertEqual(A.limit_problems(d, record("claude", {"controlFiles": True})), [], "off: nothing is checked")
            self.assertEqual(A.limit_problems(d, record("generic", on)), [], "generic ships no config")
            self.assertIn("Nothing to check", A.limits_summary(d, record("generic", on)))
            self.assertIn("needs optIns.controlFiles", A.limit_problems(d, record("generic", {"agentLimits": True}))[0])
            self.assertIn('adapters.ai is "other"', A.limit_problems(d, record("other", on))[0])
            for ai, files in A.SHIPPED.items():
                self.assertEqual(len(A.limit_problems(d, record(ai, on))), 2 * len(files), f"{ai}: each missing file is named")
                text = json.dumps(CASES["claude"]["shipped"]) if ai == "claude" else CASES["codex"]["shipped"]
                for pair in files.items():
                    for f in pair:
                        put(f, text)
                self.assertEqual(A.limit_problems(d, record(ai, on)), [], f"{ai}: the shipped files pass")
            put(".codex/other.toml", "x = 1\n")
            put(".claude/settings.local.json", "{}")
            put(".mcp.json", json.dumps(CASES["servers"][0]["mcp"]))
            out = A.limits_summary(d, record("claude", on))
            for line in ("`.claude/settings.json`: the same as the playbook's.", "`.claude/settings.local.json` is in the repository", "`.codex/other.toml`: not the playbook's, and not read.", "`.mcp.json`: server `a`"):
                self.assertIn(line, out)
            put(".mcp.json", "{")
            self.assertTrue(A.limit_problems(d, record("claude", on))[0].startswith(".mcp.json: "))

    def test_guard_agent_limits_the_config_holds_every_limit_the_playbook_ships(self):
        p = os.path.join(ROOT, ".playbook.json")
        record = {}
        if os.path.exists(p):
            with open(p, encoding="utf-8") as f:
                record = json.load(f)
        if (record.get("optIns") or {}).get("agentLimits") is not True:
            print(f"guard:agent-limits (warning, until optIns.agentLimits is true): nothing holds your AI tool's own limits. To turn them on, {A.TURN_ON}")
            return
        self.assertEqual(A.limit_problems(ROOT, record), [])
        if not A.SHIPPED[record["adapters"]["ai"]]:
            print(f"guard:agent-limits: nothing to check, the {record['adapters']['ai']} adapter ships no config")


if __name__ == "__main__":
    unittest.main()
