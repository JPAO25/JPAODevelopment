// The playbook record (.playbook.json): which playbook version this repo follows, and that AGENTS.md says the same.
// Drift itself is the consistency sweep's job (node scripts/playbook-drift.mjs --playbook <stack adapter dir>).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const P = join(ROOT, ".playbook.json");

test(".playbook.json records a version and every adopted file", { skip: !existsSync(P) }, () => {
  const m = JSON.parse(readFileSync(P, "utf8"));
  assert.match(m.playbook, /^\d+\.\d+\.\d+$/, "playbook is major.minor.patch");
  assert.ok(m.files && Object.keys(m.files).length > 0, "files are listed");
  for (const [dest, f] of Object.entries(m.files)) {
    assert.ok(["sync", "seed"].includes(f.mode), `${dest}: mode is sync or seed`);
    assert.match(f.base, /^[0-9a-f]{64}$/, `${dest}: base is a sha256`);
  }
});

test(".playbook.json names the project's profile and adapters (playbook v2 and later)", { skip: !existsSync(P) }, () => {
  const m = JSON.parse(readFileSync(P, "utf8"));
  if (Number(m.playbook.split(".")[0]) < 2) return;
  const fix = "run node scripts/playbook-drift.mjs --playbook <stack adapter dir> --apply once more: it records them";
  assert.ok(["lightweight", "standard", "advanced"].includes(m.profile), `profile is lightweight, standard or advanced (${fix})`);
  for (const k of ["stack", "ci", "ai"]) assert.match(m.adapters?.[k] ?? "", /^[a-z0-9-]+$/, `adapters.${k} is named (${fix})`);
});

test("AGENTS.md names the playbook version .playbook.json records", { skip: !existsSync(P) || !existsSync(join(ROOT, "AGENTS.md")) }, () => {
  const v = JSON.parse(readFileSync(P, "utf8")).playbook;
  const said = /project playbook v(\d+\.\d+\.\d+)/.exec(readFileSync(join(ROOT, "AGENTS.md"), "utf8"))?.[1];
  assert.equal(said, v, "AGENTS.md and .playbook.json agree (an upgrade updates both)");
});
