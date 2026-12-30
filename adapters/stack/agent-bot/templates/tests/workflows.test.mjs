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
      const powerful = /contents:\s*write|environment:|\$\{\{(?:(?!\}\}).)*\bsecrets\b|^\s*secrets:\s*inherit/m.test(body);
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

// GitHub counts a skipped required check as passed. On a past project, a job-level `if` on the event's draft flag, with
// runs that cancel each other, let two pull requests merge with nothing tested. So the job always starts, its first
// step reads the pull request's draft state as it is now, and every later step waits on that.
export const NOT_DRAFT = "steps.draft.outputs.draft != 'true'";
export function draftProblems(yaml) {
  const job = jobs(noComments(yaml)).check ?? "", out = [];
  const [head, body = ""] = job.split(/^\s*steps:\s*$/m), [first = "", ...rest] = steps(body);
  if (/draft/i.test(head)) out.push("the check job reads the draft flag before its steps: a skipped required check counts as passed");
  if (!/^\s*id:\s*draft\s*$/m.test(first) || !/github\.event\.pull_request\.url/.test(first)) out.push("the first step doesn't read the pull request's draft state");
  if (/github\.event\.pull_request\.draft/.test(job)) out.push("the check job uses the event's draft flag, which can be out of date");
  for (const s of rest) if (!new RegExp(`^\\s*(?:- )?if:\\s*${NOT_DRAFT.replace(/[.]/g, "\\.")}(?: && [^|]*)?$`, "m").test(s)) out.push(`a step doesn't wait on the draft step: ${s.trim().split("\n")[0]}`);
  return out;
}

test("the draft checker catches a skipped job, a stale flag and an ungated step", () => {
  const first = "      - name: d\n        id: draft\n        run: curl ${{ github.event.pull_request.url }}\n", ok = `      - run: x\n        if: ${NOT_DRAFT}\n`;
  const y = (top, st) => `on: x\njobs:\n  check:\n${top}    steps:\n${st}`;
  assert.deepEqual(draftProblems(y("", first + ok)), []);
  assert.deepEqual(draftProblems(y("", first + `      - run: x\n        if: ${NOT_DRAFT} && github.event_name == 'push'\n`)), []);
  for (const bad of [y("    if: ${{ !github.event.pull_request.draft }}\n", first + ok), y("", ok), y("", first + "      - run: x\n"),
    y("", first + "      - run: x\n        if: github.event.pull_request.draft == false\n"), y("", first + `      - run: x\n        if: ${NOT_DRAFT} || true\n`)])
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
  assert.match(y, /refs\/heads\/main/);
  assert.match(y, /inputs\.confirm/);
  assert.match(y, /cancel-in-progress:\s*false/, "two Releases never run at once");
});

// The guards no stack may drop (never "none" in the playbook's registry) run by file in the required job, in one step
// that runs the test command itself: no `if:` but the draft one, no `continue-on-error`, nothing after `||`. A project's own check
// script can't leave them out, and the step can't be switched off.
export const MUST_RUN = ["tests/secrets.test.mjs", "tests/workflows.test.mjs", "tests/opt-in.test.mjs", "tests/control-files.test.mjs", "tests/dependencies.test.mjs", "tests/quarantine.test.mjs"];
export function steps(jobBody) {
  return jobBody.split(/\n(?=\s*- )/).filter((s) => /^\s*- /.test(s));
}
export function missingGuardRuns(yaml, files = MUST_RUN, command = /^node --test /) {
  for (const step of steps(jobs(noComments(yaml)).check ?? "")) {
    const run = /^\s*(?:- )?run:\s*\|?\s*\n?([\s\S]*?)(?=\n\s*[\w-]+:|$)/m.exec(step)?.[1]?.trim().replace(/\s*\n\s*/g, " ") ?? "";
    if (!files.every((f) => run.split(/\s+/).includes(f))) continue;
    if (!command.test(run) || /\|\||;|&/.test(run) || /^\s*(?:- )?(if|continue-on-error):/m.test(step.replace(new RegExp(`^\\s*(?:- )?if:\\s*${NOT_DRAFT.replace(/[.]/g, "\\.")}\\s*$`, "m"), ""))) return [`the step that runs ${files.join(", ")} must run the test command itself, unconditionally`];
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
  assert.deepEqual(missingGuardRuns(job(`      - name: x\n        run: |\n          node --test ${all}\n`), ["tests/a.test.mjs", "tests/b.test.mjs"]), [], "a multi-line run block");
});

test("guard:workflows: the required job runs the guards no check script can drop, with the ratchet's base", { skip: !FILES.includes("ci.yml") }, () => {
  const y = read("ci.yml");
  assert.deepEqual(missingGuardRuns(y), [], "run each of these by name in one unconditional step of the check job (the playbook's ci.yml does): a seed check script could otherwise drop them");
  assert.deepEqual(missingGuardRuns(y, ["scripts/dependencies.mjs", "--age"], /^node scripts\/dependencies\.mjs --age$/), [], "guard:dependency-age runs as its own unconditional step of the required check job");
  assert.match(jobs(noComments(y)).check ?? "", /PLAYBOOK_BASE:\s*\$\{\{\s*github\.event_name == 'pull_request' && 'HEAD\^1' \|\| '' \}\}/, "the check job gives the opt-in ratchet the pull request's base (PLAYBOOK_BASE)");
});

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
