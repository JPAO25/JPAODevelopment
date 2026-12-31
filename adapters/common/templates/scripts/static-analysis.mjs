#!/usr/bin/env node
// The code scan (playbook: ADR-0004 rule 9; guard:static-analysis). It waits for optIns.staticAnalysis.
//
//   node scripts/static-analysis.mjs --scan
//
// CI's check job runs it before anything that loads the project's own code, the direct guards included, because that
// code could change what is scanned. It installs Semgrep from tools/sast/requirements.txt (exact versions, hashes,
// prebuilt packages only), and runs tools/sast/rules.yml over every code file guard:layers knows, tests included. The
// scan itself contacts nobody: no rule is fetched, and its metrics and version check are off.
//
// A finding fails. So does anything it didn't read: a file it skipped or could read only in part, or an empty scan. To
// keep a line a rule finds, put a comment at its end, or alone on the line above, naming the rule and why it's safe. It
// reads "nosemgrep: js-shell -- the command is a constant from this file", right after the comment sign.
// The pull request's summary lists every new one, and every one whose code changed. The scan doesn't read SQL, or scripts
// inside HTML.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanLockProblems } from "./dependencies.mjs";
import { codeFiles } from "./layers.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const LOCK = "tools/sast/requirements.txt", RULES = "tools/sast/rules.yml", INDEX = "https://pypi.org/simple";
export const FLAGS = ["--require-hashes", "--only-binary", ":all:"];
export const SCAN_ARGS = ["scan", "--metrics=off", "--disable-version-check", "--disable-nosem", "--no-git-ignore", "--max-target-bytes=0",
  "--no-exclude-binary-files", "--timeout=30", "--timeout-threshold=0", "--json"];
// "nosemgrep" after a comment sign. The word is split so that this file isn't read as one.
const MARK = new RegExp("(?://|#|/\\*)\\s*nosem(?:" + "grep)?\\b(.*)$"), REASON = /^:\s*([\w-]+)\s+--\s+(\S(?:(?!\*\/).){9,}?)\s*(?:\*\/)?\s*$/;

// Every suppression comment in one file: { path, line, rule, reason, covers, code }, rule null when it names none or gives
// no reason. One at the end of a line covers that line; one alone on its line covers the next. code is what it covers.
const lines = (text) => text.split(/\r?\n/).map((l) => l.trim());
export function marks(path, text) {
  const all = lines(text);
  return all.flatMap((l, i) => {
    const m = MARK.exec(l), r = m && REASON.exec(m[1]), end = m?.index === 0 ? i + 1 : i;
    return m ? [{ path, line: i + 1, rule: r?.[1] ?? null, reason: r?.[2] ?? null, covers: end + 1, code: all.slice(i, end + 1).join("\n") }] : [];
  });
}

// What the scan's report means. files: every code file, { path: text }. Returns { problems, suppressed }.
export function judge({ report, status, files }) {
  const problems = [], want = Object.keys(files);
  if (!want.length) problems.push("there is no code file to scan: an empty scan isn't a pass");
  if (status !== 0) problems.push(`the scanner stopped with status ${status}: a scan that didn't finish isn't a pass`);
  if (!report || !Array.isArray(report.results) || !Array.isArray(report.errors) || !Array.isArray(report.paths?.scanned)) return { problems: [...problems, "the scanner gave no report"], suppressed: [] };
  for (const e of report.errors) {
    const kind = Array.isArray(e?.type) ? e.type[0] : e?.type, line = e?.spans?.[0]?.start?.line;
    problems.push(`${e?.path ?? "the scan"}${line ? `:${line}` : ""}: not fully read (${kind ?? "error"}): ${String(e?.message ?? "").split("\n")[0].slice(0, 200)}`);
  }
  const scanned = new Set(report.paths.scanned);
  for (const f of want) if (!scanned.has(f)) problems.push(`${f}: not scanned`);
  const all = want.flatMap((f) => marks(f, files[f])), used = new Set();
  for (const m of all) if (!m.rule) problems.push(`${m.path}:${m.line}: a suppression names one rule and says why: "nosem` + `grep: <rule> -- <reason, 10 characters or more>"`);
  for (const r of report.results) {
    const rule = String(r.check_id).split(".").pop(), line = r.start?.line;
    const m = all.find((x) => x.path === r.path && x.rule === rule && x.covers === line);
    if (m) { used.add(m); const code = lines(files[r.path]).slice(m.line - 1, Math.max(m.covers, r.end?.line ?? line)).join("\n"); if (code.length > m.code.length) m.code = code; }
    else problems.push(`${r.path}:${line}: ${rule}: ${String(r.extra?.message ?? "").trim().replace(/\s+/g, " ")}`);
  }
  for (const m of all) if (m.rule && !used.has(m)) problems.push(`${m.path}:${m.line}: the suppression of ${m.rule} matches no finding: remove it`);
  return { problems, suppressed: [...used] };
}

// The suppressions the base doesn't have, with the same comment on the same code. baseText(path): the file there, or null.
export function newOnes(list, baseText) {
  const had = {}, used = {};
  return list.filter((m) => {
    const base = (had[m.path] ??= lines(baseText(m.path) ?? "")), key = `${m.path}\n${m.code}`, n = m.code.split("\n").length;
    const there = base.filter((_, i) => base.slice(i, i + n).join("\n") === m.code).length;
    used[key] = (used[key] ?? 0) + 1;
    return used[key] > there;
  });
}
const cell = (s) => String(s).replace(/[`|<>[\]\\@]/g, " ");   // a reason is the author's text: no markup of its own
export const summary = (list, fresh) => ["### Code scan", fresh.length ? `**${fresh.length} finding(s) newly suppressed, or changed under a suppression, in this change.** Check each reason:\n\n${fresh.map((m) => `- \`${cell(m.path)}:${m.line}\` ${cell(m.rule)}: ${cell(m.reason)}`).join("\n")}` : "No finding is newly suppressed.", `Suppressed in all: ${list.length}.`].join("\n\n") + "\n";

// The order in CI (guard:workflows). The scan runs in the check job after the age check, before anything that loads a
// file of the project's own, the direct guards included. It's skipped only on a draft, on a docs-only change, while the
// key is off, or when the age check failed.
const NOT_DRAFT = "steps.draft.outputs.draft != 'true'", ANYWAY = `${NOT_DRAFT} && !cancelled()`;
const SCAN_IF = `if: ${ANYWAY} && steps.scope.outputs.scope != 'docs' && steps.age.outcome == 'success' && steps.age.outputs.scan == 'true'`;
export const SCAN_STEPS = [
  ["- name: Python for the code scan", "id: sast-python", SCAN_IF, "timeout-minutes: N", "uses: actions/setup-python@SHA", "with:", 'python-version: "3.12"', "update-environment: false"],
  ["- name: The code scan's packages, kept between runs", SCAN_IF, "timeout-minutes: N", "uses: actions/cache@SHA", "with:", "path: ${{ runner.temp }}/sast-wheels", "key: sast-${{ runner.os }}-${{ hashFiles('tools/sast/requirements.txt') }}"],
  ["- name: Code scan (guard:static-analysis; waits for optIns.staticAnalysis)", SCAN_IF, "timeout-minutes: N", "env:", "SAST_PYTHON: ${{ steps.sast-python.outputs.python-path }}", "run: node scripts/static-analysis.mjs --scan"],
].map((s) => s.join("\n"));
const BASE = "PLAYBOOK_BASE: ${{ github.event_name == 'pull_request' && 'HEAD^1' || '' }}";
const SELF = "tests/static-analysis.test.mjs", AGE = "run: node scripts/dependencies.mjs --age", ROOM = 5;
const DIRECT = ["baseline", "secrets", "workflows", "opt-in", "control-files", "agent-limits", "platform-drift", "dependencies", "quarantine", "static-analysis"].map((n) => `tests/${n}.test.mjs`);
// The scope step, line for line: a version that always answers "docs" would skip the scan.
export const SCOPE_STEP = [
  "- name: Which checks this change needs",
  "if: steps.draft.outputs.draft != 'true'",
  "id: scope",
  "env:",
  "EVENT: ${{ github.event_name }}",
  "run: |",
  "if [ \"$EVENT\" = \"workflow_dispatch\" ]; then s=full",
  "elif git show HEAD^1:scripts/check-scope.sh > \"$RUNNER_TEMP/scope.sh\" 2>/dev/null; then s=\"$(bash \"$RUNNER_TEMP/scope.sh\" HEAD^1 HEAD)\" || s=full",
  "else s=full; fi",
  "[ \"$s\" = docs ] || s=full",
  "echo \"scope=$s\" >> \"$GITHUB_OUTPUT\"",
].join("\n");
// The platform comparison (rule 11): after the scan, before anything that loads the project's code, with the job's own token.
export const PLATFORM_STEP = ["- name: Platform settings (guard:platform-drift; waits for optIns.platformDrift)", `if: ${ANYWAY} && github.event_name == 'pull_request'`, "timeout-minutes: N", "env:", "GH_TOKEN: ${{ github.token }}", "run: node scripts/platform-drift.mjs --compare"].join("\n");
const KEYS = "name|id|if|timeout-minutes", all = (s, re) => s.replace(/^- /, "").split("\n").every((l) => re.test(l));
// A step that sets up and nothing else, with no setting that could change what the later steps run.
const setup = (s) => (s.match(/^(?:- )?uses: /gm) ?? []).length === 1 && (all(s, new RegExp(`^(?:(?:${KEYS}|fetch-depth|persist-credentials): .*|with:|uses: actions/checkout@[0-9a-f]{40})$`))
  || all(s, new RegExp(`^(?:(?:${KEYS}|(?:node|python)-version(?:-file)?|cache-dependency-path|package-manager-cache|check-latest|architecture|update-environment): .*|cache: ["']?(?:npm|pip)["']?|with:|uses: actions/setup-(?:node|python)@[0-9a-f]{40})$`)));
const plain = (s, run) => all(s, new RegExp(`^(?:(?:${KEYS}|run): .*)$`)) && (s.match(/^(?:- )?run: /gm) ?? []).length === 1 && s.replace(/^- /, "").split("\n").some(run);
const direct = (s) => plain(s, (l) => { const m = /^run: node --test (.+)$/.exec(l); return m !== null && m[1].split(/\s+/).every((f) => DIRECT.includes(f)); });
const pinned = (s) => s.replace(/^(uses: actions\/[\w-]+)@[0-9a-f]{40}$/m, "$1@SHA");
const isAge = (s) => plain(s, (l) => l === AGE);

// What reaches every step of the check job from outside it: the scan's, and the one that holds a token.
function reachProblems(yaml, lines, job) {
  const out = [];
  // Settings of the whole workflow or job reach every step, so only the ones that can't change what a step runs may be there.
  // So may only the characters every reader takes the same way: a no-break space looks like a space, and isn't one to a shell.
  if (/[^\S\t\n ]|[\0-\x08\x0e-\x1f\x7f\x85\u200b-\u200f\u2060]/.test(yaml.replace(/\r\n/g, "\n"))) out.push("ci.yml holds a character that isn't plain text or a plain space, which could hide a command");
  for (const [list, re, ok] of [[lines, /^(\S.*)$/, /^(?:---|["']?(?:name|run-name|on|permissions|concurrency|jobs)["']?:.*)$/], [job, /^ {4}(\S.*)$/, /^(?:(?:if|permissions|runs-on|timeout-minutes|outputs|concurrency|environment):.*|services:|env:|steps:)$/]])
    for (const l of list) { const m = re.exec(l); if (m && !ok.test(m[1])) out.push(`take "${m[1].slice(0, 60)}" out of ci.yml's ${list === job ? "check job" : "top level"}: it could change what the scan's and the platform comparison's steps run. Set it on the step that needs it`); }
  const env = job.indexOf("    env:");
  if (env >= 0) for (const l of job.slice(env + 1)) { if (/^ {0,4}\S/.test(l)) break; if (l !== `      ${BASE}`) out.push(`take "${l.trim().slice(0, 60)}" out of the check job's env: it reaches the scan and the platform comparison. Set it on the step that needs it`); }
  const services = job.findIndex((l) => l.startsWith("    services:"));
  if (services >= 0) for (const [i, l] of job.slice(services).entries()) { if (i && /^ {0,4}\S/.test(l)) break; if (/volumes|options|\\/.test(l) || (l.includes("${{") && !/^ {10}\w+: /.test(l))) out.push(`take "${l.trim().slice(0, 60)}" out of the check job's services: a service that reaches the runner's files could change what is scanned or compared`); }
  return out;
}

export function orderProblems(yaml) {
  const lines = yaml.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/(^|\s)#.*$/, "").trimEnd()).filter(Boolean), out = [];
  // Under the real jobs line: the same text inside a longer value, such as the workflow's name, isn't a job.
  const jobs = lines.indexOf("jobs:"), from = jobs < 0 ? -1 : lines.indexOf("  check:", jobs), end = lines.findIndex((l, i) => i > from && /^ {0,2}\S/.test(l));
  const job = from < 0 ? [] : lines.slice(from + 1, end < 0 ? undefined : end), at = job.indexOf("    steps:");
  if (at < 0) return ["ci.yml has no job named check with steps"];
  out.push(...reachProblems(yaml, lines, job));
  const minutes = (s) => Number(/^timeout-minutes: (\d+)$/m.exec(s)?.[1] ?? NaN);
  const steps = [];
  for (const l of job.slice(at + 1)) { if (/^ {0,4}\S/.test(l)) break; if (/^ {6}- /.test(l)) steps.push([]); if (!steps.length || /^\s*-$/.test(l)) out.push(`write each step of the check job as "- name: …", six spaces in: ${l.trim().slice(0, 60)}`); steps.at(-1)?.push(l.trim()); }
  const raw = steps.map((s) => s.join("\n"));
  const same = raw.map((s) => pinned(s.replace(/^timeout-minutes: \d+$/m, "timeout-minutes: N")));
  const first = same.indexOf(SCAN_STEPS[0]);
  if (first < 0 || !SCAN_STEPS.every((s, i) => same[first + i] === s)) return [...out, "the check job's three code scan steps must be there, in a row, exactly as in the playbook's ci.yml"];
  // The first step is the draft one; draftProblems compares it line for line.
  for (const [i, s] of raw.slice(0, first).entries()) if (!(i === 0 && /^id: draft$/m.test(s)) && s !== SCOPE_STEP && !setup(s) && !isAge(s)) out.push(`move this step after the code scan, or write it exactly as in the playbook's ci.yml: ${s.split("\n")[0]}`);
  if (!raw.slice(0, first).includes(SCOPE_STEP)) out.push("the step that decides the scope comes before the scan, exactly as in the playbook's ci.yml");
  for (const s of raw.slice(first + 3)) if (!new RegExp(`^(?:- )?if: .*!cancelled\\(\\)`, "m").test(s)) out.push(`add "&& !cancelled()" to this step's condition, so that a failed guard or scan doesn't stop it: ${s.split("\n")[0]}`);
  const age = raw.findIndex(isAge);
  if (age < 0 || age > first || !raw[age].split("\n").includes("id: age") || !raw[age].split("\n").includes(`if: ${ANYWAY}`)) out.push(`the dependency age step comes before the scan, with "id: age" and "if: ${ANYWAY}"`);
  const next = raw[first + 3 + (same[first + 3] === PLATFORM_STEP ? 1 : 0)] ?? "";
  if (!direct(next) || !next.split(/\s+/).includes(SELF)) out.push(`the step right after the scan and the platform comparison runs the playbook's direct guards and nothing else, ${SELF} among them`);
  if (raw.some((s) => /continue-on-error/.test(s))) out.push("no step of the check job may continue on error");
  const total = Number(/^    timeout-minutes: (\d+)$/m.exec(job.join("\n"))?.[1] ?? NaN), used = [raw[age] ?? "", ...raw.slice(first, first + 3), ...raw.filter((s, i) => same[i] === PLATFORM_STEP)].reduce((n, s) => n + minutes(s), 0);
  if (!(used + ROOM <= total)) out.push(`the age, scan and platform steps may take ${used} minutes of the job's ${total}: leave at least ${ROOM} for the tests`);
  return out;
}
// The comparison's own place and token, whether or not the code scan is on.
export function platformStepProblems(yaml) {
  const lines = yaml.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/(^|\s)#.*$/, "").trimEnd()).filter(Boolean), out = [];
  const jobs = lines.indexOf("jobs:"), from = jobs < 0 ? -1 : lines.indexOf("  check:", jobs), end = lines.findIndex((l, i) => i > from && /^ {0,2}\S/.test(l));
  const job = from < 0 ? [] : lines.slice(from + 1, end < 0 ? undefined : end), at = job.indexOf("    steps:"), steps = [];
  for (const l of job.slice(at + 1)) { if (/^ {6}- /.test(l)) steps.push([]); if (!steps.length || /^\s*-$/.test(l)) out.push(`write each step of the check job as "- name: …", six spaces in: ${l.trim().slice(0, 60)}`); steps.at(-1)?.push(l.trim()); }
  const same = steps.map((s) => s.join("\n").replace(/^timeout-minutes: \d+$/m, "timeout-minutes: N")), i = same.indexOf(PLATFORM_STEP), TOKEN = /\$\{\{[^}]*\b(?:secrets\b|github\s*(?:\.\s*token\b|\[|\)))/i;
  if (i < 0) return [...out, "the check job's platform settings step must be there, exactly as in the playbook's ci.yml"];
  out.push(...reachProblems(yaml, lines, job));
  // Before it, only the steps the scan allows before itself, and the scan: no code or setting of the project's.
  for (const [n, s] of steps.slice(0, i).map((x) => x.join("\n")).entries()) if (!(n === 0 && /^id: draft$/m.test(s)) && s !== SCOPE_STEP && !setup(s) && !isAge(s) && !SCAN_STEPS.includes(pinned(same[n]))) out.push(`move this step after the platform settings step, which holds a token: ${s.split("\n")[0]}`);
  for (const s of same.slice(i + 1)) if (!/^(?:- )?if: .*!cancelled\(\)/m.test(s)) out.push(`add "&& !cancelled()" to this step's condition, so that changed settings don't stop it: ${s.split("\n")[0]}`);
  if ([...lines.slice(0, Math.max(jobs, 0)), ...job.slice(0, at)].some((l) => TOKEN.test(l))) out.push("no token for the whole workflow or check job: only the step that needs it gets one");
  if (same.some((s, n) => n !== i && !/^id: draft$/m.test(s) && TOKEN.test(s))) out.push("only the draft step and the platform settings step of the check job may have a token");
  const own = job.slice(0, at).join("\n"), top = lines.slice(0, Math.max(jobs, 0)).join("\n"), given = /^    permissions:/m.test(own) ? own : top;
  if (/: *(?:["']?write["']?|["']?write-all["']?)\s*$/m.test(given.replace(/[{},]/g, "\n")) || !/^ *permissions:/m.test(given)) out.push("the check job's permissions are read-only");
  return out;
}
// The check a pull request must pass is found by its name, so only ci.yml's check job may carry it.
export function nameProblems(file, yaml) {
  const own = file === "ci.yml" ? 1 : 0, lines = yaml.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/(^|\s)#.*$/, "").trimEnd());
  const ids = lines.filter((l) => /^ {1,8}(["']?)check\1 *:/.test(l)).length, names = lines.filter((l) => /^ {2,12}(["']?)name\1 *: *(?:check|"check"|'check'|\$\{\{.*\bcheck\b.*)$/.test(l)).length;
  return ids > own || names ? [`${file}: only ci.yml's check job may be called "check": another job with that name could pass in its place`] : [];
}
// Any other install from the scan's folder, in any workflow: a step that names it, works in it or moves into it.
const FOLDER = /(?<![\w-])sast(?![\w-])/;
export function installProblems(yaml) {
  const text = yaml.replace(/\\\r?\n\s*/g, " ").replace(/hashFiles\([^)]*\)/g, "");
  // A default folder reaches every step: "defaults:" and the deeper lines under it.
  let under = -1, every = false;
  for (const l of text.split("\n")) {
    const deep = l.search(/\S/), at = /^ *defaults:/.test(l);
    if (deep < 0) continue;
    if (at) under = deep; else if (deep <= under) under = -1;
    if (under >= 0 && l.includes("working-directory:") && FOLDER.test(l)) every = true;
  }
  return text.split(/\n(?=\s*- )/).filter((s) => every || FOLDER.test(s)).flatMap((s) => s.split("\n"))
    .filter((l) => /\bpip3?\b.*\b(install|download|wheel)\b/.test(l) && !(l.includes("--require-hashes") && /--only-binary[ =]:all:/.test(l)))
    .map((l) => `an install from tools/sast needs --require-hashes and --only-binary :all: ${l.trim()}`);
}

// Installs the scanner under dir and returns its path. The packages kept from an earlier run are used first, each still
// checked against its hash; only then the index, tried twice.
export function install({ python, dir, lock, wheels = join(dir, "sast-wheels"), wait = 15000 }) {
  // A project's or a machine's pip settings can't add another index: only these arguments count.
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(PIP_|PYTHON)/i.test(k))), PIP_CONFIG_FILE: devNull };
  const venv = join(dir, "sast"), run = (cmd, args, quiet) => { const r = spawnSync(cmd, args, { env, encoding: "utf8", maxBuffer: 1 << 28 }); if (r.status !== 0 && !quiet) console.error((r.stderr || r.error?.message || "").trim().split("\n").slice(-5).join("\n")); return r.status === 0; };
  if (!run(python, ["-I", "-m", "venv", venv])) throw new Error("couldn't make the scanner's own Python environment");
  mkdirSync(wheels, { recursive: true });
  const py = join(venv, "bin/python"), pip = ["-I", "-m", "pip", "--isolated", "--disable-pip-version-check", "--no-input"];
  const local = (quiet) => run(py, [...pip, "install", "--quiet", "--no-index", "--find-links", wheels, ...FLAGS, "-r", lock], quiet);
  const fetch = () => run(py, [...pip, "download", "--quiet", "--index-url", INDEX, "--dest", wheels, ...FLAGS, "-r", lock]);
  if (local(true)) return join(venv, "bin/semgrep");
  if (!fetch()) {
    console.error(`couldn't install from ${INDEX}: trying once more`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
    if (!fetch()) throw new Error(`couldn't install the scanner from ${INDEX}. If the index is down, run the job again when it's back: nothing was scanned. See docs/architecture/ci-cd.md`);
  }
  if (!local(false)) throw new Error("couldn't install the scanner from the packages it downloaded");
  return join(venv, "bin/semgrep");
}

// Runs the scanner over the files and returns { report, status }. It reads a file by its ending, so one with an unusual
// ending (.mts, .cts, .pyw) or none is scanned as a copy with the usual one, and reported under its own name.
export function scan({ semgrep, root, files, dir, rules = join(root, RULES) }) {
  const tmp = mkdtempSync(join(dir, "scan-")), own = {}, targets = [];
  for (const [f, text] of Object.entries(files)) {
    const ext = /\.[cm]ts$/.test(f) ? ".ts" : /\.pyw$/.test(f) ? ".py" : /\.\w+$/.test(f) ? null : /^#!.*python/.test(text) ? ".py" : ".js";
    if (!ext) { targets.push(`./${f}`); continue; }
    const copy = join(tmp, "copies", f + ext);
    mkdirSync(dirname(copy), { recursive: true }); cpSync(join(root, f), copy);
    own[copy] = f; targets.push(copy);
  }
  if (!targets.length) return { report: { results: [], errors: [], paths: { scanned: [] } }, status: 0 };
  const out = join(tmp, "report.json"), env = { PATH: `${dirname(semgrep)}:${process.env.PATH}`, HOME: tmp, TMPDIR: tmp, LANG: "C.UTF-8", SEMGREP_SEND_METRICS: "off", SEMGREP_ENABLE_VERSION_CHECK: "0" };
  for (const k of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"]) if (process.env[k]) env[k] = process.env[k];
  const r = spawnSync(semgrep, [...SCAN_ARGS, `--output=${out}`, "--config", rules, ...targets], { cwd: root, env, encoding: "utf8", maxBuffer: 1 << 28 });
  const name = (p) => own[p] ?? String(p ?? "").replace(/^\.\//, "");
  let report = null;
  try { report = JSON.parse(readFileSync(out, "utf8")); } catch { console.error((r.stderr || r.error?.message || "").trim().split("\n").slice(-10).join("\n")); }
  if (report) {
    for (const x of [...(report.results ?? []), ...(report.errors ?? [])]) if (x.path) x.path = name(x.path);
    if (report.paths?.scanned) report.paths.scanned = report.paths.scanned.map(name);
  }
  return { report, status: r.status };
}

export const optIn = (root = ROOT) => existsSync(join(root, ".playbook.json")) && JSON.parse(readFileSync(join(root, ".playbook.json"), "utf8")).optIns?.staticAnalysis === true;
export const NOT_HERE = "- guard:static-analysis: the code scan didn't run here. It runs in CI's check job, or by hand: node scripts/static-analysis.mjs --scan (Python 3.12)";

function main() {
  if (!optIn()) { console.log("- guard:static-analysis did not run: optIns.staticAnalysis isn't true"); return 0; }
  const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });
  const fail = (list) => { for (const p of list) console.error(`guard:static-analysis: ${p}`); return 1; };
  // In CI the checkout is fresh, so a file that differs from its commit was changed by something that ran before the scan.
  if (process.env.GITHUB_ACTIONS) { const changed = git("status", "--porcelain").trim(); if (changed) return fail([`files changed after the checkout, before the scan:\n${changed}`]); }
  const lock = scanLockProblems(readFileSync(join(ROOT, LOCK), "utf8"));
  if (lock.length) return fail(lock);
  const dir = process.env.RUNNER_TEMP || mkdtempSync(join(tmpdir(), "sast-"));
  const c = codeFiles(ROOT), files = Object.fromEntries([...c.source, ...c.tests, ...c.synced].sort().map((f) => [f, readFileSync(join(ROOT, f), "utf8")]));
  let result;
  try { result = scan({ semgrep: install({ python: process.env.SAST_PYTHON || "python3", dir, lock: join(ROOT, LOCK) }), root: ROOT, files, dir }); }
  catch (e) { return fail([e.message]); }
  const { problems, suppressed } = judge({ ...result, files }), base = process.env.PLAYBOOK_BASE;
  const fresh = newOnes(suppressed, (p) => { if (!base) return null; try { return git("show", `${base}:${p}`); } catch { return null; } });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary(suppressed, fresh));
  for (const m of fresh) console.log(`suppressed${base ? " in this change" : ""}: ${m.path}:${m.line} ${m.rule}: ${m.reason}`);
  if (problems.length) return fail(problems);
  console.log(`guard:static-analysis: ${Object.keys(files).length} files scanned, no finding, ${suppressed.length} suppressed`);
  return 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.slice(2).join(" ") !== "--scan") { console.error("usage: node scripts/static-analysis.mjs --scan"); process.exit(2); }
  process.exit(main());
}
