// Workflow guard (playbook: core/process/ci-standard.md, the GitHub Actions adapter, security baseline rules 14–15). Read-only by default,
// every action pinned to a commit SHA, no pull_request_target, nothing that can push or holds a secret on a pull
// request, environments for secrets only (deployment: false), and runners picked on purpose to save minutes.
// No YAML library: the checks read the files line by line, which is enough for workflows written the usual way.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, ".github/workflows");
const FILES = existsSync(DIR) ? readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f)) : [];
const read = (f) => readFileSync(join(DIR, f), "utf8");
const noComments = (y) => y.split("\n").map((l) => l.replace(/(^|\s)#.*$/, "")).join("\n");

// The jobs of a workflow: { name: text } (two-space-indented keys under `jobs:`).
export function jobs(yaml) {
  const lines = yaml.split("\n"), start = lines.findIndex((l) => /^jobs:\s*$/.test(l)), out = {};
  if (start < 0) return out;
  let cur = null;
  for (const l of lines.slice(start + 1)) {
    if (/^\S/.test(l)) break;
    const m = l.match(/^  ([\w-]+):\s*$/);
    if (m) { cur = m[1]; out[cur] = ""; } else if (cur) out[cur] += l + "\n";
  }
  return out;
}
const triggers = (yaml) => { const on = /^on:\s*([\s\S]*?)^(?=\S)/m.exec(yaml + "\nx:"); return on ? on[1] + (yaml.match(/^on:\s*(\S.*)$/m)?.[1] || "") : ""; };

test("the job reader finds jobs and their bodies", () => {
  const j = jobs("name: x\non: push\njobs:\n  a:\n    runs-on: ubuntu-slim\n  b:\n    runs-on: ubuntu-latest\n");
  assert.deepEqual(Object.keys(j), ["a", "b"]);
  assert.match(j.b, /ubuntu-latest/);
});

for (const f of FILES) {
  const raw = read(f), y = noComments(raw), J = jobs(y), on = triggers(y);

  test(`${f}: read-only by default`, () => {
    const top = y.split(/^jobs:/m)[0];
    assert.match(top, /^permissions:\s*(\{\}|\n\s+contents:\s*read)/m, "start from `permissions: contents: read` (or {}) above jobs:");
  });

  test(`${f}: every action is pinned to a full commit SHA, with its version in a comment`, () => {
    for (const line of raw.split("\n").filter((l) => /^\s*-?\s*uses:\s*[^.\s]/.test(l))) {
      assert.match(line, /uses:\s*[\w./-]+@[0-9a-f]{40}\s+#\s*v?\d/, `pin to a SHA with "# vX.Y.Z": ${line.trim()}`);
    }
  });

  test(`${f}: never pull_request_target`, () => assert.ok(!/pull_request_target/.test(on), "pull_request_target runs with secrets on untrusted code"));

  test(`${f}: nothing that can push or holds a secret runs on a pull request`, () => {
    if (!/pull_request/.test(on)) return;
    for (const [name, body] of Object.entries(J)) {
      const powerful = /contents:\s*write|environment:|\$\{\{[^}]*\bsecrets\.(?!GITHUB_TOKEN)/.test(body);
      if (powerful) assert.match(body, /if:[^\n]*(event_name\s*==\s*'push'|github\.ref\s*==)/, `job "${name}" has write access or secrets: limit it to pushes (if: github.event_name == 'push')`);
    }
  });

  test(`${f}: environments hold secrets, not deployments`, () => {
    for (const [name, body] of Object.entries(J)) {
      if (!/^\s{4}environment:/m.test(body)) continue;
      assert.match(body, /environment:\s*\n\s+name:\s*\S+\s*\n\s+deployment:\s*false/, `job "${name}": environment: { name: …, deployment: false }`);
    }
  });

  test(`${f}: runners picked on purpose, each job with a timeout`, () => {
    for (const [name, body] of Object.entries(J)) {
      if (/^\s{4}uses:/m.test(body)) continue;   // a called workflow sets its own
      assert.match(body, /timeout-minutes:\s*\d+/, `job "${name}" sets timeout-minutes`);
      // ubuntu-latest only for browser or heavy jobs: a job that installs Playwright, or a workflow listed in heavyWorkflows.
      if (/runs-on:\s*ubuntu-latest/.test(body)) assert.ok(/playwright/i.test(body) || C.heavyWorkflows.includes(f), `job "${name}" uses ubuntu-latest: short jobs use ubuntu-slim (or add ${f} to heavyWorkflows)`);
    }
  });
}

test("Check skips draft pull requests and cancels superseded runs", { skip: !FILES.includes("ci.yml") }, () => {
  const y = noComments(read("ci.yml"));
  assert.match(y, /ready_for_review/, "run when a draft is marked ready");
  assert.match(y, /pull_request\.draft/, "skip drafts");
  assert.match(y, /cancel-in-progress:/, "a newer commit cancels the older run");
  if (C.botActor) assert.ok(y.includes(C.botActor), "skip the bot's own pushes");
});

test("guard:workflows: Check never filters by path: the required status must always report", { skip: !FILES.includes("ci.yml") }, () => {
  const on = triggers(noComments(read("ci.yml")));
  assert.ok(!/\bpaths(-ignore)?\s*:/.test(on), "a paths filter leaves docs-only pull requests waiting forever for the required check; narrow the steps inside the job instead (scripts/check-scope.sh)");
});

test("guard:workflows: Release is owner-only, from main, with a typed confirm word", { skip: !FILES.includes("release.yml") }, () => {
  const y = read("release.yml");
  assert.match(y, /workflow_dispatch:/);
  assert.match(y, /github\.repository_owner/);
  assert.match(y, /refs\/heads\/main/);
  assert.match(y, /inputs\.confirm/);
  assert.match(y, /cancel-in-progress:\s*false/, "two Releases never run at once");
});

// The guards no stack may drop (never "none" in the playbook's registry) run by file in the required job, so a
// project's own check script can't leave them out. While an upgrade has left ci.yml pending, this warns instead.
export const MUST_RUN = ["tests/secrets.test.mjs", "tests/workflows.test.mjs", "tests/opt-in.test.mjs", "tests/control-files.test.mjs"];
export function missingGuardRuns(yaml, files = MUST_RUN) {
  const check = jobs(noComments(yaml)).check ?? "";
  const runs = [...check.matchAll(/^\s*(?:-\s*)?run:\s*(.+)$/gm)].map((m) => m[1]);
  return files.filter((f) => !runs.some((r) => r.split(/\s+/).includes(f)));
}

test("the guard-run checker reads the check job's run lines", () => {
  const y = "jobs:\n  check:\n    steps:\n      - run: node --test tests/a.test.mjs tests/b.test.mjs\n      # - run: node --test tests/c.test.mjs\n";
  assert.deepEqual(missingGuardRuns(y, ["tests/a.test.mjs", "tests/b.test.mjs", "tests/c.test.mjs"]), ["tests/c.test.mjs"]);
});

test("guard:workflows: the required job runs the guards no check script can drop", { skip: !FILES.includes("ci.yml") }, () => {
  const missing = missingGuardRuns(read("ci.yml"));
  const P = join(ROOT, ".playbook.json");
  const pending = existsSync(P) && (JSON.parse(readFileSync(P, "utf8")).pending?.files ?? []).includes(".github/workflows/ci.yml");
  if (pending && missing.length) { console.log(`guard:workflows (warning, ci.yml is pending an upgrade): the check job doesn't run ${missing.join(", ")}`); return; }
  assert.deepEqual(missing, [], "run each of these by name in the check job (the playbook's ci.yml does): a seed check script could otherwise drop them");
});
