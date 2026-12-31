"""guard:agent-limits (playbook: ADR-0002 rule 3): the AI tool's config still holds every limit the playbook ships, and
no hook or rule answers for the owner. It runs once optIns.agentLimits is true; the checks are in
scripts/agent_limits.py, and tests/agent-limits-cases.json proves them on good and bad configs."""
import copy
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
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
                self.assertEqual(A.codex_problems(c.get("path", ".codex/config.toml"), c["own"], shipped), c["problems"])
                self.assertEqual(A.codex_differences(c.get("path", ".codex/config.toml"), c["own"], shipped), c["differences"])
        self.assertEqual(A._code("\ud800"), "`\ufffd`", "half a character can't be printed")
        for s in CASES["servers"]:
            self.assertEqual(A.servers(json.dumps(s["mcp"])), s["lines"])

    def test_the_projects_record_decides_what_is_checked_and_nothing_around_the_file_goes_unseen(self):
        on = {"controlFiles": True, "agentLimits": True}
        texts = {"claude": json.dumps(CASES["claude"]["shipped"]), "codex": CASES["codex"]["shipped"]}
        files = {c: {"base": hashlib.sha256(texts[ai].encode()).hexdigest()} for ai, pairs in A.SHIPPED.items() for c in pairs.values()}
        record = lambda ai, opt: {"adapters": {"ai": ai}, "optIns": opt, "files": files}
        with tempfile.TemporaryDirectory() as d:
            at = lambda p: os.path.join(d, p)

            def put(path, text):
                os.makedirs(os.path.dirname(at(path)) or d, exist_ok=True)
                with open(at(path), "w", encoding="utf-8", newline="") as f:
                    f.write(text)
            git = lambda *args: subprocess.run(["git", *args], cwd=d, check=True, capture_output=True, env={k: v for k, v in os.environ.items() if not k.startswith("GIT_")})
            git("init", "-q")
            self.assertEqual(A.limit_problems(d, record("claude", {"controlFiles": True})), [], "off: nothing is checked")
            self.assertEqual(A.limit_problems(d, record("generic", on)), [], "generic ships no config")
            self.assertIn("Nothing to check", A.limits_summary(d, record("generic", on)))
            self.assertIn("needs optIns.controlFiles", A.limit_problems(d, record("generic", {"agentLimits": True}))[0])
            for ai in ("other", ["claude"], None):
                self.assertIn("adapters.ai is ", A.limit_problems(d, record(ai, on))[0])
            for ai, pairs in A.SHIPPED.items():
                self.assertEqual(len(A.limit_problems(d, record(ai, on))), 2 * len(pairs), f"{ai}: each missing file is named")
                for pair in pairs.items():
                    for f in pair:
                        put(f, texts[ai])
                self.assertEqual(A.limit_problems(d, record(ai, on)), [], f"{ai}: the shipped files pass")
            claude, (own, shipped) = record("claude", on), next(iter(A.SHIPPED["claude"].items()))
            bad = lambda: "\n".join(A.limit_problems(d, claude))
            # Every other settings file, wherever it is, is listed; one with a hook that answers for the owner fails.
            for f in (".claude/settings.local.json", ".claude/agents/a.md", "src/.claude/settings.json", "src/.mcp.json"):
                put(f, "{}")
            put(".mcp.json", json.dumps(CASES["servers"][0]["mcp"]))
            git("add", "-Af")
            out = A.limits_summary(d, claude)
            for line in ("`.claude/settings.json`: the same as the playbook's.", "`.claude/settings.local.json`: not the playbook's, and not read. It outranks", "`.claude/agents/a.md`: not", "`src/.claude/settings.json`: not", "`src/.mcp.json`: not", "`.codex/config.toml`: not", "`.mcp.json`: server `a`"):
                self.assertIn(line, out)
            self.assertIn("`.claude/settings.json`: not the playbook's", A.limits_summary(d, record("generic", on)), "a file another adapter left behind")
            self.assertEqual(bad(), "")
            put(".claude/skills/go/SKILL.md", "--- \nname: go\nhooks:\n  PermissionRequest: []\n---\ntext\n")
            git("add", "-Af")
            self.assertTrue(bad().startswith(".claude/skills/go/SKILL.md: remove the PermissionRequest hook"), bad())
            for key in ("? PermissionRequest\n  ", "!!str PermissionRequest", "&a 'PermissionRequest' ", "? PermissionRequest # c\n  "):
                put(".claude/skills/go/SKILL.md", f"---\nhooks:\n  {key}: []\n---\n")
                self.assertIn("remove the PermissionRequest hook", bad(), key)
            put(".claude/skills/go/SKILL.md", "---\nname: go\ndescription: about PermissionRequest hooks\n---\nPermissionRequest: in the text is fine\n")
            self.assertEqual(bad(), "")
            os.symlink("../src", at(".claude/commands"))
            git("add", "-Af")
            self.assertTrue(bad().startswith(".claude/commands is a link"), bad())
            os.remove(at(".claude/commands"))
            git("add", "-Af")
            # The copy and the file weakened together, and a link in place of a file or its folder.
            put(own, "{}")
            put(shipped, "{}")
            self.assertIn("claude-settings.json isn't the copy the playbook shipped", bad())
            put(own, texts["claude"])
            put(shipped, texts["claude"].replace("\n", "\r\n"))
            self.assertEqual(bad(), "")
            put("elsewhere.json", texts["claude"])
            os.remove(at(own))
            os.symlink("../elsewhere.json", at(own))
            self.assertTrue(bad().startswith(".claude/settings.json is a link"), bad())
            os.remove(at(own))
            put(own, texts["claude"])
            shutil.move(at(".claude"), at("moved"))
            os.symlink("moved", at(".claude"))
            self.assertTrue(bad().startswith(".claude is a link"), bad())
            os.remove(at(".claude"))
            shutil.move(at("moved"), at(".claude"))
            shutil.move(at(".mcp.json"), at("servers.json"))
            os.symlink("servers.json", at(".mcp.json"))
            self.assertTrue(bad().startswith(".mcp.json is a link"), bad())
            os.remove(at(".mcp.json"))
            put(".mcp.json", "{")
            self.assertTrue(bad().startswith(".mcp.json: has no mcpServers"), bad())

    def test_guard_agent_limits_the_config_holds_every_limit_the_playbook_ships(self):
        p = os.path.join(ROOT, ".playbook.json")
        record = {}
        if os.path.exists(p):
            with open(p, encoding="utf-8") as f:
                record = json.load(f)
        if (record.get("optIns") or {}).get("agentLimits") is not True:
            print(f"guard:agent-limits (warning, until optIns.agentLimits is true): nothing holds your AI tool's own limits. To turn them on, set optIns.agentLimits to {A.TURN_ON}")
            return
        self.assertEqual(A.limit_problems(ROOT, record), [])
        if not A.SHIPPED[record["adapters"]["ai"]]:
            print(f"guard:agent-limits: nothing to check, the {record['adapters']['ai']} adapter ships no config")


if __name__ == "__main__":
    unittest.main()
