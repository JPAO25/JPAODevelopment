"""The AI adapters' files, through the real scaffold and drift scripts (ADR-0002 rules 2 and 3; REQ-007 AC-12 to AC-16).
Needs Node, so scripts/selftest.sh runs it with the full self-test."""
import glob
import json
import os
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STACKS = sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(os.path.join(ROOT, "adapters/stack/*/adapter.json")))
AI = sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(os.path.join(ROOT, "adapters/ai/*/README.md")))
FILES = {"claude": [".claude/settings.json", "tests/agent-limits/claude-settings.json"],
         "codex": [".codex/config.toml", ".codex/rules/playbook.rules", "tests/agent-limits/codex-config.toml", "tests/agent-limits/codex-playbook.rules"],
         "generic": []}


def run(*cmd, cwd=ROOT):
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=120)


class AgentConfig(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.p = os.path.join(self.tmp, "acme")

    def scaffold(self, stack, *extra, root=ROOT):
        return run("node", os.path.join(root, "adapters/stack", stack, "scaffold.mjs"), self.p, "--name", "Acme", "--domain", "acme.example", "--owner", "me", "--bot", "acme-bot", *extra)

    def drift(self, stack, *args):
        return run("node", "scripts/playbook-drift.mjs", "--playbook", os.path.join(ROOT, "adapters/stack", stack), *args, cwd=self.p)

    def read(self, f):
        with open(os.path.join(self.p, f), encoding="utf-8") as h:
            return h.read()

    def write(self, f, text):
        os.makedirs(os.path.dirname(os.path.join(self.p, f)) or self.p, exist_ok=True)
        with open(os.path.join(self.p, f), "w", encoding="utf-8") as h:
            h.write(text)

    def record(self, change):
        r = json.loads(self.read(".playbook.json"))
        change(r)
        self.write(".playbook.json", json.dumps(r))

    def statuses(self, stack):
        r = self.drift(stack, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        return {x["dest"]: x["status"] for x in d["rows"]}, d["pending"]

    def agent_files(self):
        found = [os.path.relpath(os.path.join(b, f), self.p) for d in (".claude", ".codex", "tests/agent-limits") for b, _, fs in os.walk(os.path.join(self.p, d)) for f in fs]
        return sorted(found)

    def guard(self):
        if os.path.exists(os.path.join(self.p, "tests/agent-limits.test.mjs")):
            return run("node", "--test", "tests/agent-limits.test.mjs", "tests/control-files.test.mjs", "tests/opt-in.test.mjs", cwd=self.p)
        return run("python3", "-B", "-m", "unittest", "tests.test_agent_limits", "tests.test_control_files", "tests.test_opt_in", cwd=self.p)

    def test_every_adapter_on_every_stack_gets_its_files_filled_in_from_the_stack(self):
        for stack in STACKS:
            with open(os.path.join(ROOT, "adapters/stack", stack, "adapter.json"), encoding="utf-8") as h:
                adapter = json.load(h)
            limits = adapter["agentLimits"]
            for ai in AI:
                with self.subTest(stack=stack, ai=ai):
                    shutil.rmtree(self.p, ignore_errors=True)
                    chosen = [] if ai == adapter["defaults"]["adapters"]["ai"] else ["--ai", ai]
                    r = self.scaffold(stack, *chosen)
                    self.assertEqual(r.returncode, 0, r.stderr)
                    self.assertEqual(self.agent_files(), FILES[ai])
                    self.assertEqual(json.loads(self.read(".playbook.json"))["adapters"]["ai"], ai)
                    for f in FILES[ai]:
                        self.assertNotIn("{{", self.read(f), f)
                    if ai == "claude":
                        c = json.loads(self.read(".claude/settings.json"))
                        self.assertEqual([x for x in limits["deployCommands"] if f"Bash({x} *)" not in c["permissions"]["ask"]], [])
                        self.assertEqual(c["sandbox"]["network"]["allowedDomains"], limits["checkHosts"])
                    if ai == "codex":
                        asked = [json.loads(m) for m in re.findall(r"^prefix_rule\(pattern = (\[.*?\]), decision = \"prompt\"", self.read(".codex/rules/playbook.rules"), re.M)]
                        self.assertEqual([x for x in limits["deployCommands"] if x.split(" ") not in asked], [])
                        self.assertIn("\nnetwork_access = false\n", self.read(".codex/config.toml"))
                    g = self.guard()
                    self.assertEqual(g.returncode, 0, g.stdout + g.stderr)
                    before = self.read(".playbook.json")
                    again = self.drift(stack, "--apply")
                    self.assertIn("Applied 0: nothing", again.stdout, again.stderr)
                    self.assertEqual(self.read(".playbook.json"), before)

    def test_the_shipped_settings_hold_every_limit(self):
        """Written out here on purpose: the project's file and the copy it's compared with both come from the template, so
        a limit dropped from the template would go unseen."""
        self.scaffold("cloudflare-supabase")
        c = json.loads(self.read(".claude/settings.json"))
        deny, ask, box = c["permissions"]["deny"], c["permissions"]["ask"], c["sandbox"]
        for r in ("Read(.env)", "Read(.env.*)", "Read(.dev.vars*)", "Read(*.pem)", "Read(*.key)", "Read(*.p12)", "Read(*.pfx)", "Read(id_rsa*)", "Read(id_ecdsa*)", "Read(id_ed25519*)", "Read(~/.ssh/id_*)",
                  "Edit(/.claude/settings.json)", "Edit(/.claude/settings.local.json)", "Edit(~/.claude/settings.json)"):
            self.assertIn(r, deny)
        self.assertEqual([r for r in deny if "(!" in r], ["Read(!.env.example)"])
        for r in ("Bash(wrangler deploy *)", "Bash(supabase db push *)", "Bash(gh workflow run *)", "Bash(gh run rerun *)", "Bash(gh api *dispatches*)", "Bash(gh api *rerun*)", "mcp__*production*", "mcp__*Production*", "mcp__*PRODUCTION*"):
            self.assertTrue(any(r == x or x.endswith(r[5:]) for x in ask), r)
        self.assertNotIn("allow", c["permissions"])
        self.assertEqual((box["enabled"], box["failIfUnavailable"], box["allowUnsandboxedCommands"]), (True, True, False))
        self.assertEqual({f["path"] for f in box["credentials"]["files"] if f["mode"] == "deny"}, {"~/.npmrc", "~/.config/gh", "~/.docker/config.json", "~/.kube"})
        self.assertEqual({v["name"] for v in box["credentials"]["envVars"] if v["mode"] == "deny"},
                         {"CLOUDFLARE_API_TOKEN", "DATABASE_URL", "GH_TOKEN", "GITHUB_TOKEN", "NODE_AUTH_TOKEN", "NPM_TOKEN", "SUPABASE_ACCESS_TOKEN", "SUPABASE_DB_PASSWORD", "SUPABASE_SERVICE_ROLE_KEY"})
        self.assertEqual((sorted(box), sorted(box["network"])), (["allowUnsandboxedCommands", "credentials", "enabled", "failIfUnavailable", "network"], ["allowLocalBinding", "allowedDomains"]))
        shutil.rmtree(self.p)
        self.scaffold("cloudflare-supabase", "--ai", "codex")
        kept = [x for x in self.read(".codex/config.toml").splitlines() if x and not x.startswith("#")]
        self.assertEqual(kept, ['approval_policy = "on-request"', 'sandbox_mode = "workspace-write"', "[sandbox_workspace_write]", "network_access = false"])
        rules = self.read(".codex/rules/playbook.rules")
        for words in ('"gh", "workflow", "run"', '"gh", "run", "rerun"', '"wrangler", "deploy"', '"supabase", "db", "push"'):
            self.assertRegex(rules, rf'(?m)^prefix_rule\(pattern = \[(?:"[a-z]+", )*{re.escape(words)}\], decision = "prompt"')

    def test_an_unknown_adapter_fails_by_name(self):
        r = self.scaffold(STACKS[0], "--ai", "other")
        self.assertEqual((r.returncode, os.path.exists(self.p)), (2, False))
        self.assertIn("not other", r.stderr)
        self.scaffold(STACKS[0])
        self.record(lambda r: r["adapters"].update(ai="../stack"))
        r = self.drift(STACKS[0], "--apply")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('adapters.ai is "../stack"', r.stderr)

    def test_the_owner_must_be_named_for_each_agent_file(self):
        for stack in STACKS:
            shutil.rmtree(self.p, ignore_errors=True)
            self.assertEqual(self.scaffold(stack).returncode, 0)
            owners = self.read(".github/CODEOWNERS")
            for f in ("/.claude/", "/.codex/", "/.mcp.json", "/AGENTS.md"):
                with self.subTest(stack=stack, file=f):
                    kept = [x for x in owners.splitlines(True) if x.split()[:1] != [f]]
                    self.assertNotEqual("".join(kept), owners)
                    self.write(".github/CODEOWNERS", "".join(kept))
                    g = self.guard()
                    self.assertNotEqual(g.returncode, 0)
                    self.assertIn(f.strip("/"), g.stdout + g.stderr)

    def test_the_packaged_skill_scaffolds_with_each_adapter(self):
        with open(os.path.join(ROOT, "skills/new-project/skill.json"), encoding="utf-8") as h:
            contract = json.load(h)
        skill = os.path.join(self.tmp, "skill")   # what scripts/package.sh copies for the contract's adapters
        for a in contract["adapters"]:
            shutil.copytree(os.path.join(ROOT, a), os.path.join(skill, a))
        for ai in AI:
            shutil.rmtree(self.p, ignore_errors=True)
            r = self.scaffold(STACKS[0], "--ai", ai, root=skill)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(self.agent_files(), FILES[ai])

    def test_a_projects_own_config_is_kept_and_the_key_decides_when_files_come(self):
        stack = "agent-bot"
        for ai, own in (("claude", {".claude/settings.json": '{ "permissions": { "allow": ["Bash(npm test)"] } }\n'}), ("codex", {".codex/config.toml": 'model = "x"\n'})):
            with self.subTest(ai):
                shutil.rmtree(self.p, ignore_errors=True)
                self.write("README.md", "# Mine\n")
                for f, text in own.items():
                    self.write(f, text)
                self.assertEqual(self.scaffold(stack, "--adopt", "--ai", ai).returncode, 0)
                self.record(lambda r: r["optIns"].update(agentLimits=False))
                self.drift(stack, "--apply")
                self.assertEqual(self.agent_files(), sorted(own), "no key, or one set to false: nothing arrives")
                self.record(lambda r: r["optIns"].pop("agentLimits"))
                g = self.guard()
                self.assertEqual(g.returncode, 0, "no key: the project's own config passes\n" + g.stdout)
                self.record(lambda r: r["optIns"].update(controlFiles=True, agentLimits=True))
                self.assertEqual(self.drift(stack, "--apply").returncode, 0)
                self.assertEqual(self.agent_files(), FILES[ai])
                for f, text in own.items():
                    self.assertEqual(self.read(f), text, "never overwritten")
                self.assertIsNone(self.statuses(stack)[1])
                g = self.guard()
                self.assertNotEqual(g.returncode, 0)
                self.assertIn("a limit is missing", g.stdout)

    def test_a_key_under_an_exception_and_a_changed_adapter(self):
        stack = "agent-bot"
        self.scaffold(stack)
        self.record(lambda r: r["optIns"].update(agentLimits=False))
        self.assertEqual({self.statuses(stack)[0][f] for f in FILES["claude"]}, {"current"}, "off: not retired")
        self.record(lambda r: (r["optIns"].update(agentLimits=True), r["adapters"].update(ai="codex")))
        self.assertEqual(self.drift(stack, "--apply").returncode, 0)
        self.assertEqual(self.agent_files(), sorted(FILES["claude"] + FILES["codex"]))
        g = self.guard()
        self.assertEqual(g.returncode, 0, g.stdout)

    def test_nothing_is_written_through_a_link_that_leaves_the_repository(self):
        stack = "agent-bot"
        self.write("README.md", "# Mine\n")
        self.scaffold(stack, "--adopt")
        self.record(lambda r: r["optIns"].update(controlFiles=True, agentLimits=True))
        outside = os.path.join(self.tmp, "outside")
        with open(os.path.join(self.p, "AGENTS.md")) as f:
            agents = f.read()
        for target in (outside, os.path.join(self.tmp, "nowhere")):
            with self.subTest(target):
                os.makedirs(outside, exist_ok=True)
                os.symlink(target, os.path.join(self.p, ".claude"))
                r = self.drift(stack, "--apply")
                self.assertIn("Couldn't write .claude/settings.json (a link leaves the repository", r.stderr)
                self.assertEqual((os.listdir(outside), os.path.exists(os.path.join(self.tmp, "nowhere"))), ([], False))
                self.assertFalse(os.path.exists(os.path.join(self.p, ".playbook/base/.claude/settings.json")))
                os.remove(os.path.join(self.p, ".claude"))
        # The same for a base copy that is a link, whether the file itself changes or is already the new one.
        base, kept = os.path.join(self.p, ".playbook/base/AGENTS.md"), os.path.join(outside, "kept.md")
        for text in ("old\n", None):
            with self.subTest(text):
                with open(kept, "w") as f:
                    f.write("theirs\n")
                os.utime(kept, (1, 1))
                if os.path.lexists(base):
                    os.remove(base)
                os.symlink(kept, base)
                if text:
                    os.remove(os.path.join(self.p, "AGENTS.md"))
                else:
                    self.record(lambda r: r["files"]["AGENTS.md"].update(base="0" * 64))
                    with open(os.path.join(self.p, "AGENTS.md"), "w") as f:
                        f.write(agents)
                r = self.drift(stack, "--apply")
                self.assertIn("Couldn't write AGENTS.md (a link leaves the repository", r.stderr)
                self.assertEqual(os.stat(kept).st_mtime, 1)
                with open(os.path.join(self.p, ".playbook.json")) as f:
                    self.assertIn("AGENTS.md", (json.load(f).get("pending") or {}).get("files", []))
        r = self.drift(stack, "--accept", "AGENTS.md")
        self.assertEqual((r.returncode, r.stderr.strip().count("\n")), (1, 0), r.stderr)

    def test_a_file_that_cant_be_written_is_named_and_the_rest_arrives(self):
        stack = "agent-bot"
        self.write("README.md", "# Mine\n")
        self.scaffold(stack, "--adopt")
        self.record(lambda r: r["optIns"].update(controlFiles=True, agentLimits=True))
        self.write(".claude", "in the way\n")   # stops the write for any user, root too
        r = self.drift(stack, "--apply")
        self.assertEqual(r.returncode, 1)
        self.assertIn("Couldn't write .claude/settings.json", r.stderr)
        self.assertIn("the owner runs the same command", r.stderr)
        self.assertEqual(self.agent_files(), ["tests/agent-limits/claude-settings.json"])
        self.assertEqual(self.statuses(stack)[1]["files"], [".claude/settings.json"])
        os.remove(os.path.join(self.p, ".claude"))
        self.assertEqual(self.drift(stack, "--apply").returncode, 0)
        self.assertEqual(self.agent_files(), FILES["claude"])
        self.assertIsNone(self.statuses(stack)[1])


if __name__ == "__main__":
    unittest.main()
