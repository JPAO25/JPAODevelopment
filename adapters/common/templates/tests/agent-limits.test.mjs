// guard:agent-limits (playbook: ADR-0002 rule 3): the AI tool's config still holds every limit the playbook ships, and
// no hook or rule answers for the owner. It runs once optIns.agentLimits is true; the checks are in
// scripts/agent-limits.mjs, and tests/agent-limits-cases.json proves them on good and bad configs.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { claudeProblems, codexDifferences, codexProblems, differences, limitProblems, limitsSummary, missingFrom, servers, SHIPPED, TURN_ON } from "../scripts/agent-limits.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CASES = JSON.parse(readFileSync(join(ROOT, "tests/agent-limits-cases.json"), "utf8"));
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
    assert.deepEqual(codexProblems(".codex/config.toml", c.own, CASES.codex.shipped), c.problems, c.name);
    assert.deepEqual(codexDifferences(c.own, CASES.codex.shipped), c.differences, c.name);
  }
  for (const s of CASES.servers) assert.deepEqual(servers(JSON.stringify(s.mcp)), s.lines);
});

test("the project's record decides what is checked", () => {
  const dir = mkdtempSync(join(tmpdir(), "limits-")), record = (ai, optIns) => ({ adapters: { ai }, optIns }), on = { controlFiles: true, agentLimits: true };
  try {
    assert.deepEqual(limitProblems(dir, record("claude", { controlFiles: true })), [], "off: nothing is checked");
    assert.deepEqual(limitProblems(dir, record("generic", on)), [], "generic ships no config");
    assert.match(limitsSummary(dir, record("generic", on)), /Nothing to check/);
    assert.match(limitProblems(dir, record("generic", { agentLimits: true }))[0], /needs optIns\.controlFiles/);
    assert.match(limitProblems(dir, record("other", on))[0], /adapters\.ai is "other"/);
    for (const [ai, files] of Object.entries(SHIPPED)) {
      assert.equal(limitProblems(dir, record(ai, on)).length, 2 * Object.keys(files).length, `${ai}: each missing file is named`);
      const text = ai === "claude" ? JSON.stringify(CASES.claude.shipped) : CASES.codex.shipped;
      for (const f of Object.entries(files).flat()) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
      assert.deepEqual(limitProblems(dir, record(ai, on)), [], `${ai}: the shipped files pass`);
    }
    writeFileSync(join(dir, ".codex/other.toml"), "x = 1\n"); writeFileSync(join(dir, ".claude/settings.local.json"), "{}");
    writeFileSync(join(dir, ".mcp.json"), JSON.stringify(CASES.servers[0].mcp));
    const out = limitsSummary(dir, record("claude", on));
    for (const line of ["`.claude/settings.json`: the same as the playbook's.", "`.claude/settings.local.json` is in the repository", "`.codex/other.toml`: not the playbook's, and not read.", "`.mcp.json`: server `a`"]) assert.ok(out.includes(line), `${line}\n${out}`);
    writeFileSync(join(dir, ".mcp.json"), "{");
    assert.match(limitProblems(dir, record("claude", on))[0], /^\.mcp\.json: /);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("guard:agent-limits: the AI tool's config holds every limit the playbook ships", () => {
  const P = join(ROOT, ".playbook.json"), record = existsSync(P) ? JSON.parse(readFileSync(P, "utf8")) : {};
  if (record.optIns?.agentLimits !== true) return console.log(`guard:agent-limits (warning, until optIns.agentLimits is true): nothing holds your AI tool's own limits. To turn them on, ${TURN_ON}`);
  assert.deepEqual(limitProblems(ROOT, record), []);
  if (!Object.keys(SHIPPED[record.adapters.ai]).length) console.log(`guard:agent-limits: nothing to check, the ${record.adapters.ai} adapter ships no config`);
});
