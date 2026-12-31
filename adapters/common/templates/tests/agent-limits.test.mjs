// guard:agent-limits (playbook: ADR-0002 rule 3): the AI tool's config still holds every limit the playbook ships, and
// no hook or rule answers for the owner. It runs once optIns.agentLimits is true; the checks are in
// scripts/agent-limits.mjs, and tests/agent-limits-cases.json proves them on good and bad configs.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { claudeProblems, codexDifferences, codexProblems, differences, limitProblems, limitsSummary, missingFrom, servers, SHIPPED, TURN_ON } from "../scripts/agent-limits.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CASES = JSON.parse(readFileSync(join(ROOT, "tests/agent-limits-cases.json"), "utf8"));
const sha = (text) => createHash("sha256").update(text).digest("hex");
const merge = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = Array.isArray(v) ? [...(a[k] ?? []), ...v] : typeof v === "object" ? merge(a[k] ?? {}, v) : v; return a; };

test("each bad config fails for its own reason, and pasting what's missing fixes it", () => {
  const { shipped, cases } = CASES.claude, path = ".claude/settings.json", ship = JSON.stringify(shipped);
  for (const c of cases) {
    assert.deepEqual(claudeProblems(path, typeof c.own === "string" ? c.own : JSON.stringify(c.own), ship), c.problems, c.name);
    if (typeof c.own === "string") continue;
    assert.deepEqual(differences(c.own, shipped), c.differences, `${c.name}: what the summary lists`);
    const pasted = merge(structuredClone(c.own), missingFrom(c.own, shipped));
    assert.deepEqual(claudeProblems(path, JSON.stringify(pasted), ship).filter((p) => p.includes("a limit is missing")), [], `${c.name}: pasted`);
  }
});

test("a Codex file keeps each of the playbook's lines, and the summary says what wasn't read", () => {
  for (const c of CASES.codex.cases) {
    assert.deepEqual(codexProblems(c.path ?? ".codex/config.toml", c.own, CASES.codex.shipped), c.problems, c.name);
    assert.deepEqual(codexDifferences(c.path ?? ".codex/config.toml", c.own, CASES.codex.shipped), c.differences, c.name);
  }
  for (const s of CASES.servers) assert.deepEqual(servers(JSON.stringify(s.mcp)), s.lines);
});

test("the project's record decides what is checked, and nothing around the file goes unseen", () => {
  const dir = mkdtempSync(join(tmpdir(), "limits-")), on = { controlFiles: true, agentLimits: true };
  const put = (f, text) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); };
  const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "ignore", env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))) });
  const texts = { claude: JSON.stringify(CASES.claude.shipped), codex: CASES.codex.shipped }, files = {};
  for (const [ai, list] of Object.entries(SHIPPED)) for (const copy of Object.values(list)) files[copy] = { base: sha(texts[ai]) };
  const record = (ai, optIns) => ({ adapters: { ai }, optIns, files });
  try {
    git("init", "-q");
    assert.deepEqual(limitProblems(dir, record("claude", { controlFiles: true })), [], "off: nothing is checked");
    assert.deepEqual(limitProblems(dir, record("generic", on)), [], "generic ships no config");
    assert.match(limitsSummary(dir, record("generic", on)), /Nothing to check/);
    assert.match(limitProblems(dir, record("generic", { agentLimits: true }))[0], /needs optIns\.controlFiles/);
    for (const ai of ["other", ["claude"], null]) assert.match(limitProblems(dir, record(ai, on))[0], /adapters\.ai is /);
    for (const [ai, list] of Object.entries(SHIPPED)) {
      assert.equal(limitProblems(dir, record(ai, on)).length, 2 * Object.keys(list).length, `${ai}: each missing file is named`);
      for (const f of Object.entries(list).flat()) put(f, texts[ai]);
      assert.deepEqual(limitProblems(dir, record(ai, on)), [], `${ai}: the shipped files pass`);
    }
    const claude = record("claude", on), bad = () => limitProblems(dir, claude).join("\n"), [[own, copy]] = Object.entries(SHIPPED.claude);
    // Every other settings file, wherever it is, is listed; one with a hook that answers for the owner fails.
    for (const f of [".claude/settings.local.json", ".claude/agents/a.md", "src/.claude/settings.json", "src/.mcp.json"]) put(f, "{}");
    put(".mcp.json", JSON.stringify(CASES.servers[0].mcp)); git("add", "-Af");
    const out = limitsSummary(dir, claude);
    for (const line of ["`.claude/settings.json`: the same as the playbook's.", "`.claude/settings.local.json`: not the playbook's, and not read. It outranks", "`.claude/agents/a.md`: not", "`src/.claude/settings.json`: not", "`src/.mcp.json`: not", "`.codex/config.toml`: not", "`.mcp.json`: server `a`"]) assert.ok(out.includes(line), `${line}\n${out}`);
    assert.ok(limitsSummary(dir, record("generic", on)).includes("`.claude/settings.json`: not the playbook's"), "a file another adapter left behind");
    assert.equal(bad(), "");
    put(".claude/skills/go/SKILL.md", "--- \nname: go\nhooks:\n  PermissionRequest: []\n---\ntext\n"); git("add", "-Af");
    assert.match(bad(), /^\.claude\/skills\/go\/SKILL\.md: remove the PermissionRequest hook/);
    for (const key of ["? PermissionRequest\n  ", "!!str PermissionRequest", "&a 'PermissionRequest' ", "? PermissionRequest # c\n  "]) {
      put(".claude/skills/go/SKILL.md", `---\nhooks:\n  ${key}: []\n---\n`);
      assert.match(bad(), /remove the PermissionRequest hook/, key);
    }
    put(".claude/skills/go/SKILL.md", "---\nname: go\ndescription: about PermissionRequest hooks\n---\nPermissionRequest: in the text is fine\n");
    assert.equal(bad(), "");
    symlinkSync("../src", join(dir, ".claude/commands")); git("add", "-Af");
    assert.match(bad(), /^\.claude\/commands is a link/);
    rmSync(join(dir, ".claude/commands")); git("add", "-Af");
    // The copy and the file weakened together, and a link in place of a file or its folder.
    put(own, "{}"); put(copy, "{}");
    assert.match(bad(), /claude-settings\.json isn't the copy the playbook shipped/);
    put(own, texts.claude); put(copy, texts.claude.replaceAll("\n", "\r\n"));
    assert.equal(bad(), "");
    assert.deepEqual(limitProblems(dir, { ...claude, files: { [copy]: { base: sha(`${texts.claude}\r\n`) } } }).length, 1, "another text");
    put("elsewhere.json", texts.claude); rmSync(join(dir, own)); symlinkSync("../elsewhere.json", join(dir, own));
    assert.match(bad(), /^\.claude\/settings\.json is a link/);
    rmSync(join(dir, own)); put(own, texts.claude); renameSync(join(dir, ".claude"), join(dir, "moved")); symlinkSync("moved", join(dir, ".claude"));
    assert.match(bad(), /^\.claude is a link/);
    rmSync(join(dir, ".claude")); renameSync(join(dir, "moved"), join(dir, ".claude"));
    renameSync(join(dir, ".mcp.json"), join(dir, "servers.json")); symlinkSync("servers.json", join(dir, ".mcp.json"));
    assert.match(bad(), /^\.mcp\.json is a link/);
    rmSync(join(dir, ".mcp.json")); put(".mcp.json", "{");
    assert.match(bad(), /^\.mcp\.json: has no mcpServers/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("guard:agent-limits: the AI tool's config holds every limit the playbook ships", () => {
  const P = join(ROOT, ".playbook.json"), record = existsSync(P) ? JSON.parse(readFileSync(P, "utf8")) : {};
  if (record.optIns?.agentLimits !== true) return console.log(`guard:agent-limits (warning, until optIns.agentLimits is true): nothing holds your AI tool's own limits. To turn them on, set optIns.agentLimits to ${TURN_ON}`);
  assert.deepEqual(limitProblems(ROOT, record), []);
  if (!Object.keys(SHIPPED[record.adapters.ai]).length) console.log(`guard:agent-limits: nothing to check, the ${record.adapters.ai} adapter ships no config`);
});
