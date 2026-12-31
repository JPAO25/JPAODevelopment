// Workflow guard (playbook: core/process/ci-standard.md, the GitHub Actions adapter, security baseline rules 14–15). Read-only by default,
// every action pinned to a commit SHA, no pull_request_target, nothing that can push or holds a secret on a pull
// request, environments for secrets only (deployment: false), and runners picked on purpose to save minutes.
// No YAML library: the checks read the files line by line, which is enough for workflows written the usual way.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import C from "./playbook.config.mjs";
import { problems as hardeningProblems } from "./workflow-rules.mjs";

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
      const powerful = /contents:\s*write|^\s*environment:|\$\{\{(?:(?!\}\}).)*\bsecrets\b|^\s*secrets:\s*inherit/m.test(body);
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
      // dump.yml is the playbook's own long job: ubuntu-slim stops every job at 15 minutes, too short for a dump.
      if (/runs-on:\s*ubuntu-(latest|\d)/.test(body)) assert.ok(/playwright/i.test(body) || C.heavyWorkflows.includes(f) || f === "dump.yml", `job "${name}" uses a full runner: short jobs use ubuntu-slim (or add ${f} to heavyWorkflows)`);
    }
  });
}

// GitHub counts a skipped required check as passed. On a past project, a job-level `if` on the event's draft flag, with
// runs that cancel each other, let two pull requests merge with nothing tested. So the job always starts, its first
// step reads the pull request's draft state as it is now, and every later step waits on that.
export const NOT_DRAFT = "steps.draft.outputs.draft != 'true'";
// The first step, line for line as the playbook's ci.yml has it: a version that always answers "draft", or treats a
// failed call as one, would leave every pull request untested.
export const DRAFT_STEP = [
  "- name: Still a draft?",
  "id: draft",
  "if: github.event_name == 'pull_request' && github.event.action != 'ready_for_review'",
  "env:",
  "GH_TOKEN: ${{ github.token }}",
  "PR_URL: ${{ github.event.pull_request.url }}",
  "run: |",
  "if curl -fsS --max-time 15 -H \"authorization: Bearer $GH_TOKEN\" -H \"accept: application/vnd.github+json\" \"$PR_URL\" | grep -Eq '\"draft\": *true'; then",
  "echo \"draft=true\" >> \"$GITHUB_OUTPUT\"; echo \"**Still a draft:** nothing was tested. The tests run when it's marked ready.\" >> \"$GITHUB_STEP_SUMMARY\"",
  "else echo \"draft=false\" >> \"$GITHUB_OUTPUT\"; fi",
];
// A step waits on it when its `if:` starts with that condition, alone or joined by && to conditions of its own. An ||
// outside brackets could switch the step back on for a draft.
const waits = (step) => {
  let c = /^\s*(?:- )?if:\s*(.*?)\s*$/m.exec(step)?.[1].replace(/^\$\{\{\s*(.*?)\s*\}\}$/, "$1") ?? "";
  for (let was = ""; was !== c;) { was = c; c = c.replace(/\([^()]*\)/g, "x"); }
  return c === NOT_DRAFT || (c.startsWith(NOT_DRAFT + " && ") && !c.includes("||"));
};
export function draftProblems(yaml) {
  const job = jobs(noComments(yaml)).check ?? "", out = [];
  const [head, body = ""] = job.split(/^    steps:[ \t]*\n/m), [first = "", ...rest] = steps(body);
  const cond = /^    if:[ \t]*(.*)$/m.exec(head)?.[1].trim();
  if (cond !== undefined && !/^github\.event_name != 'push' \|\| github\.actor != '[^']+\[bot\]'$/.test(cond)) out.push("the check job's only `if:` is the one that leaves out the bot's own pushes: a skipped required check counts as passed");
  if (/^    needs:/m.test(head)) out.push("the check job needs no other job: if that one fails, this one is skipped, and counts as passed");
  if (first.split("\n").map((l) => l.trim()).filter(Boolean).join("\n") !== DRAFT_STEP.join("\n")) out.push("the check job's first step must be \"Still a draft?\" exactly as in the playbook's ci.yml");
  for (const s of rest) if (!waits(s)) out.push(`start this step's condition with \`if: ${NOT_DRAFT}\` (add conditions of its own after &&): ${s.trim().split("\n")[0]}`);
  return out;
}

test("the draft checker catches a skipped job, a changed first step and an ungated step", () => {
  const first = DRAFT_STEP.map((l, n) => (n ? "        " : "      ") + l).join("\n") + "\n", ok = `      - run: x\n        if: ${NOT_DRAFT}\n`;
  const y = (top, st) => `on: x\njobs:\n  check:\n${top}    steps:\n${st}`, on = (c) => y("", first + `      - run: x\n        if: ${c}\n`);
  for (const good of [y("", first + ok), y("    if: github.event_name != 'push' || github.actor != 'acme-bot[bot]'\n", first + ok), on(`${NOT_DRAFT} && github.event_name == 'push'`),
    on(`${NOT_DRAFT} && (a || (b && c))`), on("${{ " + NOT_DRAFT + " }}"), y("", first + `      - if: ${NOT_DRAFT}\n        run: |\n          cat <<X\n          - a list\n          X\n`)])
    assert.deepEqual(draftProblems(good), [], good);
  for (const bad of [y("    if: ${{ !github.event.pull_request.draft }}\n", first + ok), y("    if: false\n", first + ok), y("    if: github.event.action == 'ready_for_review'\n", first + ok),
    y("    needs: lint\n", first + ok), y("", ok), y("", first.replace("else echo \"draft=false\"", "else echo \"draft=true\"") + ok), y("", first.replace("curl -fsS", "cat \"$GITHUB_EVENT_PATH\" #") + ok),
    y("", first + "      - run: x\n"), on("github.event.pull_request.draft == false"), on(`${NOT_DRAFT} || true`), on(`${NOT_DRAFT} && a || b`)])
    assert.ok(draftProblems(bad).length, bad);
});

test("guard:workflows: Check is never skipped for a draft, and cancels superseded runs", { skip: !FILES.includes("ci.yml") }, () => {
  const y = noComments(read("ci.yml"));
  assert.match(y, /ready_for_review/, "run when a draft is marked ready");
  assert.deepEqual(draftProblems(read("ci.yml")), []);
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
  assert.equal(y.split('[ "$ACTOR" = "$OWNER" ] && [ "$TRIGGERED_BY" = "$OWNER" ]').length, 3, "both jobs check who started it and who re-ran it");
  assert.match(y, /refs\/heads\/main/);
  assert.match(y, /inputs\.confirm/);
  assert.match(y, /cancel-in-progress:\s*false/, "two Releases never run at once");
  const check = steps(jobs(noComments(y)).release ?? "").find((s) => /scripts\/release-check\.mjs/.test(s)) ?? "";
  assert.match(check, /SHA:\s*\$\{\{\s*needs\.pick\.outputs\.sha\s*\}\}/, "the database check reads the ledger against the commit being released");
});

// The guards no stack may drop (never "none" in the playbook's registry) run by file in the required job, in one step
// that runs the test command itself: no `if:` but the draft one, no `continue-on-error`, nothing after `||`. A project's own check
// script can't leave them out, and the step can't be switched off.
export const MUST_RUN = ["tests/secrets.test.mjs", "tests/workflows.test.mjs", "tests/opt-in.test.mjs", "tests/control-files.test.mjs", "tests/agent-limits.test.mjs", "tests/platform-drift.test.mjs", "tests/dependencies.test.mjs", "tests/quarantine.test.mjs", "tests/static-analysis.test.mjs"];
export function steps(jobBody) {
  // Only at the steps' own indentation: a "- " inside a `run: |` block isn't a step.
  const at = /^ *(?=- )/m.exec(jobBody.replace(/^[\s\S]*?^    steps:[ \t]*\n/m, ""))?.[0].length ?? 6;
  return jobBody.split(new RegExp(`\\n(?= {${at}}- )`)).map((s) => s.replace(/^[\s\S]*?^    steps:[ \t]*\n/m, "")).filter((s) => /^\s*- /.test(s));
}
export function missingGuardRuns(yaml, files = MUST_RUN, command = /^node --test /) {
  for (const step of steps(jobs(noComments(yaml)).check ?? "")) {
    const run = /^\s*(?:- )?run:\s*\|?\s*\n?([\s\S]*?)(?=\n\s*[\w-]+:|$)/m.exec(step)?.[1]?.trim().replace(/\s*\n\s*/g, " ") ?? "";
    if (!files.every((f) => run.split(/\s+/).includes(f))) continue;
    if (!command.test(run) || /\|\||;|&/.test(run) || /^\s*(?:- )?(if|continue-on-error):/m.test(step.split("\n").filter((l) => ![`if: ${NOT_DRAFT}`, `if: ${NOT_DRAFT} && !cancelled()`].includes(l.replace(/^\s*(- )?/, "").trim())).join("\n"))) return [`the step that runs ${files.join(", ")} must run the test command itself, unconditionally`];
    return [];
  }
  return files;
}

test("the guard-run checker wants the real command, always on", () => {
  const job = (step) => `jobs:\n  check:\n    steps:\n${step}`;
  const all = "tests/a.test.mjs tests/b.test.mjs";
  assert.deepEqual(missingGuardRuns(job(`      - name: x\n        run: node --test ${all}\n`), ["tests/a.test.mjs", "tests/b.test.mjs"]), []);
  assert.deepEqual(missingGuardRuns(job(`      - run: node --test tests/a.test.mjs\n      # - run: node --test tests/b.test.mjs\n`), ["tests/a.test.mjs", "tests/b.test.mjs"]), ["tests/a.test.mjs", "tests/b.test.mjs"]);
  for (const bad of [`      - run: echo ${all}\n`, `      - run: node --test ${all} || true\n`, `      - if: false\n        run: node --test ${all}\n`, `      - if: ${NOT_DRAFT} && false\n        run: node --test ${all}\n`,
    `      - continue-on-error: true\n        run: node --test ${all}\n`])
    assert.equal(missingGuardRuns(job(bad), ["tests/a.test.mjs", "tests/b.test.mjs"]).length, 1, bad);
  assert.deepEqual(missingGuardRuns(job(`      - name: x\n        if: ${NOT_DRAFT}\n        run: node --test ${all}\n`), ["tests/a.test.mjs", "tests/b.test.mjs"]), [], "the draft step's own condition is allowed");
  assert.deepEqual(missingGuardRuns(job(`      - name: x\n        if: ${NOT_DRAFT} && !cancelled()\n        run: node --test ${all}\n`), ["tests/a.test.mjs", "tests/b.test.mjs"]), [], "and so is running after a failed step");
  assert.deepEqual(missingGuardRuns(job(`      - name: x\n        run: |\n          node --test ${all}\n`), ["tests/a.test.mjs", "tests/b.test.mjs"]), [], "a multi-line run block");
});

// A docs-only change skips the project's check, so every playbook test that reads a page under docs/ (itself, or through
// a script it uses) runs by name in the docs-only step or in the direct one (ADR-0004 rule 1).
export function docsReaders(root) {
  const text = (p) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : ""), reads = (t) => /["'`(/]docs(?:\/|["'`],)/.test(t);
  const record = JSON.parse(text(".playbook.json") || "{}").files ?? {};
  return Object.keys(record).filter((p) => record[p].mode === "sync" && /^tests\/.*\.test\.mjs$/.test(p))
    .filter((p) => { const t = text(p); return reads(t) || [...t.matchAll(/["'`/](scripts\/[\w-]+\.mjs)/g)].some((m) => reads(text(m[1]))); });
}
export function missingDocsRuns(yaml, readers) {
  const all = steps(jobs(noComments(yaml)).check ?? ""), docs = all.find((s) => /scope\.outputs\.scope == 'docs'/.test(s)) ?? "";
  const named = `${docs.includes("node --test ") && !/\|\||continue-on-error/.test(docs) ? docs : ""}\n${MUST_RUN.join(" ")}`.split(/\s+/);
  return readers.filter((p) => !named.includes(p));
}
test("guard:workflows: a docs-only change runs every guard that reads the docs", { skip: !FILES.includes("ci.yml") }, () => {
  const ci = (step) => `jobs:\n  check:\n    steps:\n      - if: steps.scope.outputs.scope == 'docs'\n        run: ${step}\n`;
  assert.deepEqual(missingDocsRuns(ci("node --test tests/a.test.mjs"), ["tests/a.test.mjs", "tests/secrets.test.mjs"]), []);
  for (const bad of ["node --test tests/b.test.mjs", "echo tests/a.test.mjs", "node --test tests/a.test.mjs || true"]) assert.deepEqual(missingDocsRuns(ci(bad), ["tests/a.test.mjs"]), ["tests/a.test.mjs"], bad);
  const readers = docsReaders(ROOT);
  // A project may have had a test of its own under one of these names: then it isn't the playbook's.
  const record = existsSync(join(ROOT, ".playbook.json")) ? JSON.parse(readFileSync(join(ROOT, ".playbook.json"), "utf8")).files : {};
  for (const p of ["tests/docs.test.mjs", "tests/layers.test.mjs", "tests/openapi.test.mjs", "tests/risk-register.test.mjs", "tests/tech-stack.test.mjs"]) if (record[p]?.mode === "sync") assert.ok(readers.includes(p), `${p} reads the docs`);
  assert.deepEqual(missingDocsRuns(read("ci.yml"), readers), [], "name each of these in ci.yml's docs-only step");
  // What the scope script answers for one changed file.
  const d = mkdtempSync(join(tmpdir(), "scope-")), git = (...a) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: d }).status, 0, a.join(" "));
  try {
    git("init", "-q"); git("commit", "-q", "--allow-empty", "-m", "base");
    for (const [path, scope] of [["docs/api/openapi.json", "docs"], ["docs/architecture/overview.md", "docs"], ["docs/architecture/tech-stack.md", "docs"], ["config/architecture.json", "full"]]) {
      mkdirSync(dirname(join(d, path)), { recursive: true }); writeFileSync(join(d, path), "x");
      git("add", "-A"); git("commit", "-q", "-m", path);
      assert.equal(spawnSync("bash", [join(ROOT, "scripts/check-scope.sh"), "HEAD^1", "HEAD"], { cwd: d, encoding: "utf8" }).stdout.trim(), scope, path);
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("guard:workflows: the required job runs the guards no check script can drop, with the ratchet's base", { skip: !FILES.includes("ci.yml") }, () => {
  const y = read("ci.yml");
  assert.deepEqual(missingGuardRuns(y), [], "run each of these by name in one unconditional step of the check job (the playbook's ci.yml does): a seed check script could otherwise drop them");
  assert.deepEqual(missingGuardRuns(y, ["scripts/dependencies.mjs", "--age"], /^node scripts\/dependencies\.mjs --age$/), [], "guard:dependency-age runs as its own unconditional step of the required check job");
  assert.match(jobs(noComments(y)).check ?? "", /PLAYBOOK_BASE:\s*\$\{\{\s*github\.event_name == 'pull_request' && 'HEAD\^1' \|\| '' \}\}/, "the check job gives the opt-in ratchet the pull request's base (PLAYBOOK_BASE)");
});

// Fail loud (ADR-0001 rule 7; guard:health-fails-loud): Health's steps each have a limit below the job's, it runs the
// dated-guard and backup check, and its issue step always runs.
const minutes = (body) => Number(/timeout-minutes:\s*(\d+)/.exec(body)?.[1] ?? NaN);
export function healthProblems(yaml) {
  const job = jobs(noComments(yaml)).health ?? "", limit = minutes(job.split(/^\s*steps:\s*$/m)[0]), out = [];
  const st = steps(job.split(/^\s*steps:\s*$/m)[1] ?? "");
  if (!(limit > 0)) out.push("the Health job has no timeout-minutes");
  for (const s of st.filter((s) => /\brun:/.test(s))) if (!(minutes(s) < limit)) out.push(`a step has no time limit below the job's ${limit} minutes: ${s.trim().split("\n")[0]}`);
  for (const s of st.filter((s) => /node scripts\//.test(s))) {
    if (!/\btimeout \d+ node scripts\//.test(s)) out.push(`a check runs without its own timeout: ${s.trim().split("\n")[0]}`);
    if (!/timed out after/.test(s)) out.push(`a check doesn't report that it timed out: ${s.trim().split("\n")[0]}`);
  }
  if (!st.some((s) => /node scripts\/ops-check\.mjs --health/.test(s))) out.push("Health doesn't run scripts/ops-check.mjs --health (dated guards and the backup)");
  const issues = st.filter((s) => /gh issue create/.test(s));
  if (!issues.length || !issues.every((s) => /^\s*if:\s*always\(\)\s*$/m.test(s))) out.push("an issue step doesn't run if: always()");
  const total = st.map(minutes).filter((n) => n < limit).reduce((a, b) => a + b, 0);
  if (total >= limit) out.push(`the steps may take ${total} of the job's ${limit} minutes: leave room for the last ones`);
  // The code host's settings, in an issue of their own (ADR-0004 rule 11).
  const drift = st.findIndex((s) => /node scripts\/platform-drift\.mjs --health/.test(s)), own = st.findIndex((s) => /gh issue create[^\n]*--label platform-settings/.test(s));
  if (drift < 0 || own < drift) out.push("Health doesn't run scripts/platform-drift.mjs --health and then keep the settings' own issue");
  else if (!/^\s*if:\s*always\(\)\s*$/m.test(st[drift]) || !/continue-on-error:\s*true/.test(st[drift]) || st.findIndex((s) => /gh issue create[^\n]*--label health/.test(s)) > drift) out.push("the settings check runs if: always(), after the outage's issue, and doesn't stop the job");
  if (st.some((s) => /gh issue create[^\n]*--label health/.test(s) && /settings/.test(s))) out.push("the outage's issue reads the settings: they have their own");
  return out;
}
// The dump (ADR-0001 rule 7; AC-11): encrypted in the pipe, only the encrypted file uploaded, and the time recorded
// after the upload is confirmed, with no step up to the record that may fail and carry on.
export function dumpProblemsIn(yaml) {
  const st = steps((jobs(noComments(yaml)).dump ?? "").split(/^\s*steps:\s*$/m)[1] ?? ""), out = [];
  const at = (re) => st.findIndex((s) => re.test(s));
  const dump = st[at(/\bpg_dump\b/)] ?? "";
  const run = (/run:\s*\|?\s*\n?([\s\S]*)$/.exec(dump)?.[1] ?? "").replace(/\\\n/g, " ");
  const beforeGpg = run.split(/\|\s*gpg\b/)[0] ?? "";
  if (!/pg_dump[\s\S]*\|\s*gzip\s*\|\s*gpg\b[^\n]*--encrypt/.test(run)) out.push("the dump isn't piped straight into gpg --encrypt");
  if (/\btee\b|>|\s-f\s|--file\b/.test(beforeGpg.replace(/2>&1|>\s*"\$RUNNER_TEMP\/dump\/key\.asc"|>>\s*"\$GITHUB_OUTPUT"/g, "")) || /gunzip|--decrypt/.test(yaml)) out.push("an unencrypted dump is written or read back");
  const up = at(/--upload-file/), confirm = at(/content-length/i), rec = at(/last_dump_at/);
  if (up < 0 || !/--upload-file\s+"[^"]*\.gpg"/.test(st[up])) out.push("the upload sends something other than the encrypted .gpg file");
  if (confirm < 0 || !(confirm > up)) out.push("the upload isn't confirmed (object size) after it's sent");
  if (rec < 0 || !(rec > confirm)) out.push("the dump time is recorded before the upload is confirmed");
  for (const s of st.slice(0, rec + 1)) if (/^\s*(?:- )?(if|continue-on-error):/m.test(s)) out.push(`a step up to the record may be skipped or fail and carry on: ${s.trim().split("\n")[0]}`);
  return out;
}

test("guard:workflows: the fail-loud and dump checkers catch what they should", () => {
  const drift = "      - name: s\n        if: always()\n        continue-on-error: true\n        timeout-minutes: 1\n        run: timeout 1 node scripts/platform-drift.mjs --health; echo timed out after 1\n      - name: t\n        if: always()\n        timeout-minutes: 1\n        run: gh issue create --label platform-settings\n";
  const h = (job, issueIf = "if: always()", cmd = "timeout 1 node scripts/ops-check.mjs --health; echo timed out after 1", last = drift) => `jobs:\n  health:\n    timeout-minutes: 10\n    steps:\n      - name: c\n        timeout-minutes: ${job}\n        run: ${cmd}\n      - name: i\n        ${issueIf}\n        timeout-minutes: 2\n        run: gh issue create --label health\n${last}`;
  assert.deepEqual(healthProblems(h(4)), []);
  assert.ok(healthProblems(h(4, "if: always()", "node scripts/ops-check.mjs --health")).length, "a check without its own timeout");
  assert.equal(healthProblems(h(10)).length, 1, "a step limit equal to the job's");
  assert.equal(healthProblems(h(4, "if: failure()")).length, 1, "an issue step that doesn't always run");
  assert.equal(healthProblems(h(6)).length, 1, "steps that together fill the job's limit");
  for (const [why, last] of [["no settings check", ""], ["settings that stop the job", drift.replace("        continue-on-error: true\n", "")], ["settings only after success", drift.replace("if: always()", "if: success()")], ["no issue of their own", drift.replace("--label platform-settings", "--label health")]]) assert.ok(healthProblems(h(4, undefined, undefined, last)).length, why);
  const d = (dump, order = ["up", "ok", "rec"]) => {
    const parts = { up: `      - run: curl --upload-file "$T/latest.sql.gz.gpg" x\n`, ok: `      - run: curl --head x | grep content-length\n`, rec: `      - run: echo "'last_dump_at'" | psql\n` };
    return `jobs:\n  dump:\n    steps:\n      - run: ${dump}\n${order.map((k) => parts[k]).join("")}`;
  };
  assert.deepEqual(dumpProblemsIn(d("pg_dump -d x | gzip | gpg --recipient-file k --encrypt --output f.gpg")), []);
  assert.ok(dumpProblemsIn(d("pg_dump -d x > plain.sql")).length, "an unencrypted file");
  assert.ok(dumpProblemsIn(d("pg_dump -d x | gzip | gpg --recipient-file k --encrypt --output f.gpg", ["up", "rec", "ok"])).length, "recorded before it's confirmed");
  assert.ok(dumpProblemsIn(d("pg_dump -d x | tee plain.sql | gzip | gpg --recipient-file k --encrypt --output f.gpg")).length, "a plaintext copy through tee");
  const carryOn = d("pg_dump -d x | gzip | gpg --recipient-file k --encrypt --output f.gpg").replace("      - run: curl --head", "      - continue-on-error: true\n        run: curl --head");
  assert.ok(dumpProblemsIn(carryOn).length, "a confirm step that may fail and carry on");
});

test("guard:workflows: Health fails loud, and runs the dated guards and the backup check", { skip: !FILES.includes("health.yml") }, () => {
  assert.deepEqual(healthProblems(read("health.yml")), []);
});

test("guard:workflows: the Dump workflow encrypts on the runner and records its time only after a confirmed upload", { skip: !FILES.includes("dump.yml") }, () => {
  assert.deepEqual(dumpProblemsIn(read("dump.yml")), []);
});

test("guard:workflows: Release runs the dated guards with the commit being released", { skip: !FILES.includes("release.yml") }, () => {
  const s = steps(jobs(noComments(read("release.yml"))).release ?? "").find((x) => /scripts\/ops-check\.mjs --release/.test(x)) ?? "";
  assert.match(s, /SHA:\s*\$\{\{\s*needs\.pick\.outputs\.sha\s*\}\}/);
  assert.doesNotMatch(s, /continue-on-error|\|\|/, "it can't be switched off");
});

// The risk-register gate (ADR-0001 rule 9; guard:risk-register): in the no-secrets pick job, on main's register, with
// no way around it but the owner's rollback of a commit released before.
const runOf = (step) => (/(?:^|\n)\s*(?:- )?run:\s*\|?[ \t]*\n?([\s\S]*?)(?=\n\s*[\w-]+:\s|(?![\s\S]))/.exec(step)?.[1] ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
export const GATE_RUN = [
  'git show origin/main:docs/security/risk-register.md > "$RUNNER_TEMP/risk-register.md" || { echo "main has no docs/security/risk-register.md: the register can\'t be read."; exit 1; }',
  'node scripts/risk-gate.mjs --release "$RUNNER_TEMP/risk-register.md" $ROLLBACK',
];
export function riskGateProblems(yaml) {
  const pick = jobs(noComments(yaml)).pick ?? "", st = steps(pick.split(/^\s*steps:\s*$/m)[1] ?? ""), out = [];
  const head = pick.split(/^\s*steps:\s*$/m)[0];
  if (/\$\{\{[^}]*\bsecrets\b/.test(pick) || /^\s*environment:/m.test(pick)) out.push("the pick job reads secrets or an environment");
  if (/^\s*(if|continue-on-error):/m.test(head) && !/^\s*if:\s*$/m.test(head)) out.push("the pick job itself may be skipped or fail and carry on");
  const co = st.find((s) => /actions\/checkout@/.test(s)) ?? "";
  if (!/persist-credentials:\s*false/.test(co)) out.push("the pick job's checkout keeps its credentials");
  const gi = st.findIndex((s) => /node scripts\/risk-gate\.mjs --release/.test(s)), gateStep = st[gi] ?? "";
  if (gi < 0) out.push("the pick job doesn't run scripts/risk-gate.mjs --release");
  else {
    if (JSON.stringify(runOf(gateStep)) !== JSON.stringify(GATE_RUN)) out.push(`the gate step must run exactly:\n${GATE_RUN.join("\n")}`);
    if (/^\s*(?:- )?(if|continue-on-error):/m.test(gateStep)) out.push("the gate step can be skipped or carry on after failing");
    if (!/^\s*ROLLBACK:\s*\$\{\{\s*inputs\.rollback && '--rollback' \|\| '' \}\}\s*$/m.test(gateStep)) out.push("the gate's ROLLBACK must be exactly ${{ inputs.rollback && '--rollback' || '' }}");
  }
  const ri = st.findIndex((s) => /ops-check\.mjs --released-before/.test(s));
  if (ri < 0 || ri > gi) out.push("a rollback isn't checked to be of a commit released before, before the gate");
  else {
    if (!/^\s*(?:- )?if:\s*inputs\.rollback\s*$/m.test(st[ri]) || /continue-on-error/.test(st[ri])) out.push("the released-before step must run exactly when inputs.rollback is set");
    if (JSON.stringify(runOf(st[ri])) !== JSON.stringify(["node scripts/ops-check.mjs --released-before"])) out.push("the released-before step must run only node scripts/ops-check.mjs --released-before");
  }
  return out;
}

// Supply chain (ADR-0001 rule 8): a workflow installs only from a lockfile, with install scripts off.
const NPM_FETCH = new Set("install i in ins inst insta instal isnt isntall add update up upgrade exec x rebuild rb it install-test cit clean-install-test install-ci-test".split(" "));

// The caller normalized whitespace. Keep quoted option values with their
// prefixes and stop at the next command, without backtracking over options.
function npmWords(args) {
  const words = [], part = [];
  let quote = "", redirect = false;
  function finish() {
    if (!part.length) return;
    if (!redirect) words.push(part.join(""));
    part.length = 0;
    redirect = false;
  }
  for (let i = 0; i < args.length; i++) {
    const ch = args[i];
    if (quote) {
      if (ch === quote) quote = "";
      else part.push(ch);
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ">" || ch === "<" || (ch === "&" && args[i + 1] === ">")) {
      // A redirection and its target aren't npm arguments, even when attached.
      if (part.length && part.every((c) => c >= "0" && c <= "9")) part.length = 0;
      finish();
      redirect = true;
      while (i + 1 < args.length && "<>&".includes(args[i + 1])) i++;
    } else if (";&|()".includes(ch)) break;
    else if (ch === " ") finish();
    else part.push(ch);
  }
  finish();
  return words;
}

const NPM_VALUE = new Set(["--prefix", "--workspace", "-w", "--cache", "--userconfig", "--registry"]);
function npmProblems(line) {
  const out = [];
  for (const args of line.split(/\bnpm\s+/).slice(1)) {
    const words = npmWords(args);
    let mayTakeValue = false;
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (NPM_VALUE.has(word) && words[i + 1] && !words[i + 1].startsWith("-")) {
        i++;
        mayTakeValue = false;
        continue;
      }
      if (NPM_FETCH.has(word)) {
        out.push(`npm installs without a lockfile, or runs install scripts: ${line}`);
        break;
      }
      if (word === "ci" || word === "clean-install") {
        if (!words.includes("--ignore-scripts") || words.some((w) => ["--ignore-scripts=false", "--ignore-scripts=0", "--no-ignore-scripts"].includes(w)))
          out.push(`npm ci with install scripts on: ${line}`);
        break;
      }
      if (word.startsWith("-")) mayTakeValue = !word.includes("=");
      else if (mayTakeValue) mayTakeValue = false;
      else break;
    }
  }
  return out;
}

export function unlockedInstalls(yaml) {
  const out = [];
  for (const raw of noComments(yaml).replace(/\\\s*\n\s*/g, " ").split("\n")) {
    const l = raw.trim().replace(/\s+/g, " ");
    out.push(...npmProblems(l));
    if (/\bnpx\b/.test(l) && !/\bnpx --no-install\b/.test(l)) out.push(`npx may fetch a package: ${l}`);
    if (/(^|[\s;&|])(yarn|pnpm|bun|bunx|pipx|uvx|corepack)(\s|$)/.test(l)) out.push(`another installer: ${l}`);
    if (/\b(pip3?|python3? -m pip|uv pip) install\b/.test(l) && !/--require-hashes\b/.test(l)) out.push(`pip installs without hashes: ${l}`);
  }
  return out;
}

test("guard:workflows: the risk-gate checker catches what it should", () => {
  const gate = (run = GATE_RUN, env = "ROLLBACK: ${{ inputs.rollback && '--rollback' || '' }}", extra = "") => `jobs:\n  pick:\n    steps:\n      - uses: actions/checkout@x\n        with:\n          persist-credentials: false\n      - name: rb\n        if: inputs.rollback\n        run: node scripts/ops-check.mjs --released-before\n      - name: gate\n${extra}        env:\n          ${env}\n        run: |\n${run.map((l) => `          ${l}`).join("\n")}\n`;
  assert.deepEqual(riskGateProblems(gate()), []);
  assert.ok(riskGateProblems(gate(undefined, undefined, "        if: false\n")).length, "a skippable gate");
  assert.ok(riskGateProblems(gate([GATE_RUN[0], `${GATE_RUN[1]} || exit 0`])).length, "|| exit 0");
  assert.ok(riskGateProblems(gate(["set +e", ...GATE_RUN])).length, "set +e");
  assert.ok(riskGateProblems(gate(["printf '## Register' > \"$RUNNER_TEMP/risk-register.md\"", GATE_RUN[1]])).length, "a register the step writes itself");
  assert.ok(riskGateProblems(gate(undefined, "ROLLBACK: --rollback")).length, "a hard-coded rollback");
  assert.ok(riskGateProblems(gate().replace("persist-credentials: false", "persist-credentials: false\n          token: ${{ secrets['X'] }}")).length, "secrets['X'] in the pick job");
  assert.ok(riskGateProblems(gate().replace("        if: inputs.rollback\n", "        if: false\n")).length, "a released-before check that never runs");
});

test("guard:workflows: Release's pick job runs the risk-register gate", { skip: !FILES.includes("release.yml") }, () => {
  assert.deepEqual(riskGateProblems(read("release.yml")), []);
});

test("guard:workflows: long option lists and separate install commands", () => {
  for (const option of ['--prefix="tool dir"', "--prefix='ci'", "--prefix ci"]) {
    assert.deepEqual(unlockedInstalls(`npm ${option} ci --ignore-scripts`), []);
    assert.ok(unlockedInstalls(`npm ${option} install x`).length);
    assert.ok(unlockedInstalls(`npm ${option} ci`).length);
  }
  assert.deepEqual(unlockedInstalls("npm ci>build.log --ignore-scripts"), []);
  for (const cmd of ["npm install>log", "npm ci > --ignore-scripts", "npm 2>log install x", "npm ci<in", "npm install >> out"])
    assert.ok(unlockedInstalls(cmd).length, cmd);
  const prefix = "npm " + "--silent ".repeat(2000);
  assert.deepEqual(unlockedInstalls(prefix + "run check"), []);
  assert.deepEqual(unlockedInstalls(prefix + "ci --ignore-scripts"), []);
  for (const cmd of ["install x", "clean-install", "ci && npm ci --ignore-scripts", "ci)",
    "--prefix 'tool dir' install x", "ci --ignore-scripts --ignore-scripts=false"])
    assert.ok(unlockedInstalls(prefix + cmd).length, cmd);
});

test("guard:workflows: the install checker catches what it should", () => {
  for (const ok of ["npm ci --ignore-scripts", "npm ci --prefix tools/browser --ignore-scripts --no-audit", "npx --no-install playwright install chromium", "pip install --require-hashes -r requirements.txt", "npm init -y", "npm run -s check"]) assert.deepEqual(unlockedInstalls(`run: ${ok}`), [], ok);
  for (const bad of ["npm install --no-save playwright@1.65.2", "npm ci", "npx playwright install", "npm exec x", "pip install requests==2.32.3", "pnpm dlx x", "yarn add x",
    "npm \\\n  install foo", "npm --prefix x install foo", "npm  install foo", "npm ci --ignore-scripts=false", "npm ci --ignore-scripts && npm rebuild", "npm it", "yarn", "pnpm i", "pipx install x", "uvx foo"])
    assert.ok(unlockedInstalls(`run: ${bad}`).length >= 1, bad);
});

test("guard:workflows: every workflow installs only from a lockfile, with scripts off", () => {
  assert.deepEqual(FILES.flatMap((f) => unlockedInstalls(read(f)).map((p) => `${f}: ${p}`)), []);
});

// A rollback through Release must work: the staging proof of an older commit is its own release, because a normal
// Release runs the smoke test in its own job and leaves no smoke.yml run behind.
test("Release takes main's newest commit, or one released before, and nothing else", { skip: !FILES.includes("release.yml") }, () => {
  const step = /- name: Has staging already passed it\n[\s\S]*?run: \|\n([\s\S]*?)\n\n/.exec(read("release.yml") + "\n\n")?.[1];
  assert.ok(step, "release.yml has the step");
  const dir = mkdtempSync(join(tmpdir(), "release-")), out = join(dir, "out");
  const tool = (name, body) => writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const run = (sha, { smoked = "", released = false }) => {
    // The stand-in answers only a query that asks for staging runs by name.
    tool("gh", `case "$*" in *'display_title == "Smoke test staging"'*) [ "${smoked}" = staging ] && echo 1 || echo 0;; *) echo 1;; esac`); tool("node", `[ "$1 $2" = "scripts/ops-check.mjs --released-before" ] || exit 9; exit ${released ? 0 : 1}`);
    writeFileSync(out, "");
    const r = spawnSync("bash", ["-e", "-c", step.replace(/\$\{\{[^}]*\}\}/g, "x")], { env: { PATH: `${dir}:${process.env.PATH}`, SHA: sha, GITHUB_SHA: "new", GITHUB_OUTPUT: out }, encoding: "utf8" });
    return [r.status, readFileSync(out, "utf8").trim()];
  };
  try {
    assert.deepEqual(run("old", { released: true }), [0, "smoked=true"], "a rollback to a released commit");
    assert.equal(run("old", {})[0], 1, "an older commit that was never released");
    assert.deepEqual(run("new", {}), [0, "smoked=false"], "the newest commit gets the smoke job");
    assert.deepEqual(run("new", { released: true }), [0, "smoked=false"], "also when it was released before");
    assert.deepEqual(run("old", { smoked: "staging" }), [0, "smoked=true"], "a staging pass in smoke.yml still counts");
    assert.deepEqual(run("new", { smoked: "production" }), [0, "smoked=false"], "a production pass doesn't");
    assert.match(read("smoke.yml"), /^run-name: Smoke test \$\{\{ inputs\.env \|\| 'production' \}\}/m, "smoke.yml names its runs the way Release looks for them");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Workflows are harder to turn against the project (ADR-0002 rule 9; tests/workflow-rules.mjs): a warning until
// optIns.workflowHardening is on, then a failure.
test("guard:workflows: the hardening rules catch what they should", () => {
  for (const c of JSON.parse(readFileSync(join(ROOT, "tests/workflow-cases.json"), "utf8")).cases) {
    const found = hardeningProblems("x.yml", c.workflow.join("\n"), c.idTokenJobs);
    assert.equal(found.length, c.problems.length, `${c.name}: ${found.join("; ") || "nothing found"}`);
    c.problems.forEach((p, i) => assert.ok(found[i].includes(p), `${c.name}: ${found[i]}`));
  }
});

test("guard:workflows: no workflow can be turned against the project", () => {
  const record = existsSync(join(ROOT, ".playbook.json")) ? JSON.parse(readFileSync(join(ROOT, ".playbook.json"), "utf8")) : {};
  const found = FILES.flatMap((f) => hardeningProblems(f, read(f), C.idTokenJobs));
  if (record.optIns?.workflowHardening === true) assert.ok(!found.length, found.join("\n"));
  else for (const p of found) console.log(`guard:workflows (warning, a failure once optIns.workflowHardening is on): ${p}`);
});
