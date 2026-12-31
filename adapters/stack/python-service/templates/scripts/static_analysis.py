#!/usr/bin/env python3
"""The code scan (playbook: ADR-0004 rule 9; guard:static-analysis). It waits for optIns.staticAnalysis.

    python3 scripts/static_analysis.py --scan

CI's check job runs it before anything that loads the project's own code, the direct guards included, because that code
could change what is scanned. It installs Semgrep from tools/sast/requirements.txt (exact versions, hashes, prebuilt packages
only), and runs tools/sast/rules.yml over every code file guard:layers knows, tests included. The scan itself contacts
nobody: no rule is fetched, and its metrics and version check are off.

A finding fails. So does anything it didn't read: a file it skipped or could read only in part, or an empty scan. To
keep a line a rule finds, put a comment at its end, or alone on the line above, naming the rule and why it's safe. It reads
"nosemgrep: py-shell -- the command is a constant from this file", right after the comment sign. The pull request's
summary lists every new one, and every one whose code changed. The scan doesn't read SQL, or scripts inside HTML.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.append(os.path.join(ROOT, "scripts"))   # last, so that no file there can stand in for one of Python's own modules
import dependencies  # noqa: E402
import layers  # noqa: E402

LOCK, RULES, INDEX = "tools/sast/requirements.txt", "tools/sast/rules.yml", "https://pypi.org/simple"
FLAGS = ["--require-hashes", "--only-binary", ":all:"]
SCAN_ARGS = ["scan", "--metrics=off", "--disable-version-check", "--disable-nosem", "--no-git-ignore", "--max-target-bytes=0",
             "--no-exclude-binary-files", "--timeout=30", "--timeout-threshold=0", "--json"]
# "nosemgrep" after a comment sign. The word is split so that this file isn't read as one.
MARK = re.compile(r"(?://|#|/\*)\s*nosem(?:" + r"grep)?\b(.*)$")
REASON = re.compile(r":\s*([\w-]+)\s+--\s+(\S(?:(?!\*/).){9,}?)\s*(?:\*/)?\s*\Z")


def _lines(text):
    return [l.strip() for l in text.split("\n")]


def marks(path, text):
    """Every suppression comment in one file: (path, line, rule, reason, covers, code), rule None when it names none or
    gives no reason. One at the end of a line covers that line; one alone on its line covers the next. code is what it covers."""
    out, every = [], _lines(text)
    for i, l in enumerate(every):
        m = MARK.search(l)
        if m:
            r, end = REASON.match(m.group(1)), i + 1 if m.start() == 0 else i
            out.append((path, i + 1, r.group(1) if r else None, r.group(2) if r else None, end + 1, "\n".join(every[i:end + 1])))
    return out


def judge(report, status, files):
    """What the scan's report means. files: every code file, {path: text}. Returns (problems, suppressed)."""
    problems, want = [], list(files)
    if not want:
        problems.append("there is no code file to scan: an empty scan isn't a pass")
    if status != 0:
        problems.append(f"the scanner stopped with status {status}: a scan that didn't finish isn't a pass")
    if not isinstance(report, dict) or not all(isinstance(x, list) for x in (report.get("results"), report.get("errors"), (report.get("paths") or {}).get("scanned"))):
        return [*problems, "the scanner gave no report"], []
    for e in report["errors"]:
        kind = e.get("type")
        kind = kind[0] if isinstance(kind, list) and kind else kind
        spans = e.get("spans") or [{}]
        line = (spans[0].get("start") or {}).get("line")
        first = str(e.get("message") or "").split("\n")[0][:200]
        problems.append(f"{e.get('path') or 'the scan'}{f':{line}' if line else ''}: not fully read ({kind or 'error'}): {first}")
    scanned = set(report["paths"]["scanned"])
    problems += [f"{f}: not scanned" for f in want if f not in scanned]
    found, used = [m for f in want for m in marks(f, files[f])], {}
    for path, line, rule, *_ in found:
        if not rule:
            problems.append(f'{path}:{line}: a suppression names one rule and says why: "nosem' + 'grep: <rule> -- <reason, 10 characters or more>"')
    for r in report["results"]:
        rule, line = str(r.get("check_id")).split(".")[-1], (r.get("start") or {}).get("line")
        m = next((x for x in found if x[0] == r.get("path") and x[2] == rule and x[4] == line), None)
        if m:
            code = "\n".join(_lines(files[m[0]])[m[1] - 1:max(m[4], (r.get("end") or {}).get("line") or line)])
            used[m] = max(code, used.get(m, m[5]), key=len)
        else:
            problems.append(f"{r.get('path')}:{line}: {rule}: {' '.join(str((r.get('extra') or {}).get('message') or '').split())}")
    problems += [f"{m[0]}:{m[1]}: the suppression of {m[2]} matches no finding: remove it" for m in found if m[2] and m not in used]
    return problems, [(*m[:5], code) for m, code in used.items()]


def new_ones(suppressed, base_text):
    """The suppressions the base doesn't have, with the same comment on the same code. base_text(path): the file there, or None."""
    had, used, out = {}, {}, []
    for m in suppressed:
        if m[0] not in had:
            had[m[0]] = _lines(base_text(m[0]) or "")
        base, code = had[m[0]], m[5].split("\n")
        key = (m[0], m[5])
        used[key] = used.get(key, 0) + 1
        if used[key] > sum(base[i:i + len(code)] == code for i in range(len(base))):
            out.append(m)
    return out


def summary(suppressed, fresh):
    def cell(s):   # a reason is the author's text: no markup of its own
        return re.sub(r"[`|<>\[\]\\@]", " ", str(s))
    lines = "\n".join(f"- `{cell(p)}:{n}` {cell(rule)}: {cell(why)}" for p, n, rule, why, *_ in fresh)
    text = f"**{len(fresh)} finding(s) newly suppressed, or changed under a suppression, in this change.** Check each reason:\n\n{lines}" if fresh else "No finding is newly suppressed."
    return f"### Code scan\n\n{text}\n\nSuppressed in all: {len(suppressed)}.\n"


# The order in CI (guard:workflows). The scan runs in the check job after the age check, before anything that loads a file
# of the project's own, the direct guards included. It's skipped only on a draft, on a docs-only change, while the key is
# off, or when the age check failed.
NOT_DRAFT = "steps.draft.outputs.draft != 'true'"
ANYWAY = f"{NOT_DRAFT} && !cancelled()"
SCAN_IF = f"if: {ANYWAY} && steps.scope.outputs.scope != 'docs' && steps.age.outcome == 'success' && steps.age.outputs.scan == 'true'"
SCAN_STEPS = ["\n".join(s) for s in (
    ["- name: Python for the code scan", "id: sast-python", SCAN_IF, "timeout-minutes: N", "uses: actions/setup-python@SHA", "with:", 'python-version: "3.12"', "update-environment: false"],
    ["- name: The code scan's packages, kept between runs", SCAN_IF, "timeout-minutes: N", "uses: actions/cache@SHA", "with:", "path: ${{ runner.temp }}/sast-wheels", "key: sast-${{ runner.os }}-${{ hashFiles('tools/sast/requirements.txt') }}"],
    ["- name: Code scan (guard:static-analysis; waits for optIns.staticAnalysis)", SCAN_IF, "timeout-minutes: N", "env:", "SAST_PYTHON: ${{ steps.sast-python.outputs.python-path }}", "run: python3 -IB scripts/static_analysis.py --scan"],
)]
SELF, AGE, ROOM = "tests.test_static_analysis", "run: python3 -IB scripts/dependencies.py --age", 5
DIRECT = {f"tests.test_{n}" for n in ("baseline", "secrets", "workflows", "opt_in", "control_files", "agent_limits", "platform_drift", "dependencies", "quarantine", "static_analysis")}


# The scope step, line for line: a version that always answers "docs" would skip the scan.
SCOPE_STEP = "\n".join((
    "- name: Which checks this change needs",
    "if: steps.draft.outputs.draft != 'true'",
    "id: scope",
    "env:",
    "EVENT: ${{ github.event_name }}",
    "run: |",
    'if [ "$EVENT" = "workflow_dispatch" ]; then s=full',
    'elif git show HEAD^1:scripts/check-scope.sh > "$RUNNER_TEMP/scope.sh" 2>/dev/null; then s="$(bash "$RUNNER_TEMP/scope.sh" HEAD^1 HEAD)" || s=full',
    "else s=full; fi",
    '[ "$s" = docs ] || s=full',
    'echo "scope=$s" >> "$GITHUB_OUTPUT"',))
BASE = "PLAYBOOK_BASE: ${{ github.event_name == 'pull_request' && 'HEAD^1' || '' }}"
# The platform comparison (rule 11): after the scan, before anything that loads the project's code, with the job's own token.
PLATFORM_STEP = "\n".join(("- name: Platform settings (guard:platform-drift; waits for optIns.platformDrift)", f"if: {ANYWAY} && github.event_name == 'pull_request'", "timeout-minutes: N", "env:", "GH_TOKEN: ${{ github.token }}", "run: python3 -IB scripts/platform_drift.py --compare"))
KEYS = "name|id|if|timeout-minutes"
CHECKOUT = re.compile(rf"(?:(?:{KEYS}|fetch-depth|persist-credentials): .*|with:|uses: actions/checkout@[0-9a-f]{{40}})")
SETUP = re.compile(rf"(?:(?:{KEYS}|(?:node|python)-version(?:-file)?|cache-dependency-path|package-manager-cache|check-latest|architecture|update-environment): .*|cache: [\"']?(?:npm|pip)[\"']?|with:|uses: actions/setup-(?:node|python)@[0-9a-f]{{40}})")


def _keys(s):
    return re.sub(r"^- ", "", s).split("\n")


def _setup(s):
    """A step that sets up and nothing else, with no setting that could change what the later steps run."""
    return sum(l.startswith("uses: ") for l in _keys(s)) == 1 and any(all(p.fullmatch(l) for l in _keys(s)) for p in (CHECKOUT, SETUP))


def _pinned(s):
    return re.sub(r"(?m)^(uses: actions/[\w-]+)@[0-9a-f]{40}$", r"\1@SHA", s)


def _run(s):
    """The one command of a step that holds nothing but its name, conditions, limit and that command; else None."""
    runs = [l for l in _keys(s) if l.startswith("run: ")]
    return runs[0] if len(runs) == 1 and all(re.fullmatch(rf"(?:{KEYS}|run): .*", l) for l in _keys(s)) else None


def _direct(s):
    m = re.fullmatch(r"run: python3 -m unittest (.+)", _run(s) or "")
    return m is not None and set(m.group(1).split()) <= DIRECT


def _reach_problems(yaml, lines, job):
    """What reaches every step of the check job from outside it: the scan's, and the one that holds a token."""
    out = []
    # Settings of the whole workflow or job reach every step, so only the ones that can't change what a step runs may be there.
    # So may only the characters every reader takes the same way: a no-break space looks like a space, and isn't one to a shell.
    if re.search(r"[^\S\t\n ]|[\x00-\x08\x0e-\x1f\x7f\x85\u200b-\u200f\u2060\ufeff]", yaml.replace("\r\n", "\n")):
        out.append("ci.yml holds a character that isn't plain text or a plain space, which could hide a command")
    for where, found, ok in (("top level", [l for l in lines if re.match(r"\S", l)], r"""(?:---|["']?(?:name|run-name|on|permissions|concurrency|jobs)["']?:.*)"""),
                             ("check job", [l[4:] for l in job if re.match(r" {4}\S", l)], r"(?:(?:if|permissions|runs-on|timeout-minutes|outputs|concurrency|environment):.*|services:|env:|steps:)")):
        out += [f'take "{l[:60]}" out of ci.yml\'s {where}: it could change what the scan\'s and the platform comparison\'s steps run. Set it on the step that needs it' for l in found if not re.fullmatch(ok, l)]
    for l in job[job.index("    env:") + 1:] if "    env:" in job else []:
        if re.match(r" {0,4}\S", l):
            break
        if l != f"      {BASE}":
            out.append(f'take "{l.strip()[:60]}" out of the check job\'s env: it reaches the scan and the platform comparison. Set it on the step that needs it')
    services = next((i for i, l in enumerate(job) if l.startswith("    services:")), None)
    for i, l in enumerate(job[services:] if services is not None else []):
        if i and re.match(r" {0,4}\S", l):
            break
        if re.search(r"volumes|options|\\", l) or ("${{" in l and not re.match(r" {10}\w+: ", l)):
            out.append(f'take "{l.strip()[:60]}" out of the check job\'s services: a service that reaches the runner\'s files could change what is scanned or compared')
    return out


def order_problems(yaml):
    lines = [l for l in (re.sub(r"(^|\s)#.*$", "", x).rstrip() for x in yaml.split("\n")) if l]
    # Under the real jobs line: the same text inside a longer value, such as the workflow's name, isn't a job.
    under = lines[lines.index("jobs:"):] if "jobs:" in lines else []
    if "  check:" not in under:
        return ["ci.yml has no job named check with steps"]
    job, out = [], []
    for l in under[under.index("  check:") + 1:]:
        if re.match(r" {0,2}\S", l):
            break
        job.append(l)
    if "    steps:" not in job:
        return ["ci.yml has no job named check with steps"]
    out += _reach_problems(yaml, lines, job)
    steps = []
    for l in job[job.index("    steps:") + 1:]:
        if re.match(r" {0,4}\S", l):
            break
        if re.match(r" {6}- ", l):
            steps.append([])
        if not steps or l.strip() == "-":
            out.append(f'write each step of the check job as "- name: …", six spaces in: {l.strip()[:60]}')
        if steps:
            steps[-1].append(l.strip())
    raw = ["\n".join(s) for s in steps]
    same = [_pinned(re.sub(r"(?m)^timeout-minutes: \d+$", "timeout-minutes: N", s)) for s in raw]
    first = same.index(SCAN_STEPS[0]) if SCAN_STEPS[0] in same else -1
    if first < 0 or same[first:first + 3] != SCAN_STEPS:
        return [*out, "the check job's three code scan steps must be there, in a row, exactly as in the playbook's ci.yml"]

    def head(s):
        return s.split("\n")[0]
    # The first step is the draft one; draft_problems compares it line for line.
    out += [f"move this step after the code scan, or write it exactly as in the playbook's ci.yml: {head(s)}" for i, s in enumerate(raw[:first])
            if not (i == 0 and "id: draft" in s.split("\n")) and s != SCOPE_STEP and not _setup(s) and _run(s) != AGE]
    if SCOPE_STEP not in raw[:first]:
        out.append("the step that decides the scope comes before the scan, exactly as in the playbook's ci.yml")
    out += [f'add "&& !cancelled()" to this step\'s condition, so that a failed guard or scan doesn\'t stop it: {head(s)}' for s in raw[first + 3:] if not re.search(r"^(?:- )?if: .*!cancelled\(\)", s, re.M)]
    age = next((i for i, s in enumerate(raw) if _run(s) == AGE), -1)
    if age < 0 or age > first or not {"id: age", f"if: {ANYWAY}"} <= set(raw[age].split("\n")):
        out.append(f'the dependency age step comes before the scan, with "id: age" and "if: {ANYWAY}"')
    after = raw[first + 3:]
    after = (after[1:] if same[first + 3:first + 4] == [PLATFORM_STEP] else after)[:1]
    after = after[0] if after else ""
    if not _direct(after) or SELF not in after.split():
        out.append(f"the step right after the scan and the platform comparison runs the playbook's direct guards and nothing else, {SELF} among them")
    if any("continue-on-error" in s for s in raw):
        out.append("no step of the check job may continue on error")

    def minutes(s):
        m = re.search(r"^timeout-minutes: (\d+)$", s, re.M)
        return int(m.group(1)) if m else 10 ** 6
    total = minutes("\n".join(l.strip() for l in job if re.match(r" {4}\S", l)))
    used = sum(minutes(s) for s in [raw[age] if age >= 0 else "", *raw[first:first + 3], *(s for s, n in zip(raw, same) if n == PLATFORM_STEP)])
    if not used + ROOM <= total or total >= 10 ** 6:
        out.append(f"the age, scan and platform steps may take {used} minutes of the job's {total}: leave at least {ROOM} for the tests")
    return out


def platform_step_problems(yaml):
    """The comparison's own place and token, whether or not the code scan is on."""
    lines = [l for l in (re.sub(r"(^|\s)#.*$", "", x).rstrip() for x in yaml.replace("\r\n", "\n").split("\n")) if l]
    top, under = (lines[:lines.index("jobs:")], lines[lines.index("jobs:"):]) if "jobs:" in lines else ([], [])
    job = []
    for l in under[under.index("  check:") + 1:] if "  check:" in under else []:
        if re.match(r" {0,2}\S", l):
            break
        job.append(l)
    at, steps, out = job.index("    steps:") if "    steps:" in job else len(job), [], []
    for l in job[at + 1:]:
        if re.match(r" {6}- ", l):
            steps.append([])
        if not steps or l.strip() == "-":
            out.append(f'write each step of the check job as "- name: …", six spaces in: {l.strip()[:60]}')
        if steps:
            steps[-1].append(l.strip())
    same = [re.sub(r"(?m)^timeout-minutes: \d+$", "timeout-minutes: N", "\n".join(s)) for s in steps]
    if PLATFORM_STEP not in same:
        return [*out, "the check job's platform settings step must be there, exactly as in the playbook's ci.yml"]
    i, token = same.index(PLATFORM_STEP), r"(?i)\$\{\{[^}]*\b(?:secrets\b|github\s*(?:\.\s*token\b|\[|\)))"
    out += _reach_problems(yaml, lines, job)
    # Before it, only the steps the scan allows before itself, and the scan: no code or setting of the project's.
    for n, s in enumerate("\n".join(x) for x in steps[:i]):
        if not (n == 0 and "id: draft" in s.split("\n")) and s != SCOPE_STEP and not _setup(s) and _run(s) != AGE and _pinned(same[n]) not in SCAN_STEPS:
            out.append(f"move this step after the platform settings step, which holds a token: {s.split(chr(10))[0]}")
    out += [f'add "&& !cancelled()" to this step\'s condition, so that changed settings don\'t stop it: {s.split(chr(10))[0]}' for s in same[i + 1:] if not re.search(r"(?m)^(?:- )?if: .*!cancelled\(\)", s)]
    if any(re.search(token, l) for l in top + job[:at]):
        out.append("no token for the whole workflow or check job: only the step that needs it gets one")
    if any(re.search(token, s) for n, s in enumerate(same) if n != i and "id: draft" not in s.split("\n")):
        out.append("only the draft step and the platform settings step of the check job may have a token")
    own = "\n".join(job[:at])
    given = own if re.search(r"(?m)^    permissions:", own) else "\n".join(top)
    if re.search(r"(?m): *[\"']?(?:write|write-all)[\"']?\s*$", re.sub(r"[{},]", "\n", given)) or not re.search(r"(?m)^ *permissions:", given):
        out.append("the check job's permissions are read-only")
    return out


def name_problems(file, yaml):
    """The check a pull request must pass is found by its name, so only ci.yml's check job may carry it."""
    lines = [re.sub(r"(^|\s)#.*$", "", l).rstrip() for l in yaml.replace("\r\n", "\n").split("\n")]
    ids = sum(bool(re.match(r" {1,8}([\"']?)check\1 *:", l)) for l in lines)
    names = any(re.fullmatch(r""" {2,12}(["']?)name\1 *: *(?:check|"check"|'check'|\$\{\{.*\bcheck\b.*)""", l) for l in lines)
    return [f'{file}: only ci.yml\'s check job may be called "check": another job with that name could pass in its place'] if ids > (file == "ci.yml") or names else []


FOLDER = r"(?<![\w-])sast(?![\w-])"


def install_problems(yaml):
    """Any other install from the scan's folder, in any workflow: a step that names it, works in it or moves into it."""
    text = re.sub(r"hashFiles\([^)]*\)", "", re.sub(r"\\\r?\n\s*", " ", yaml))
    under, every = -1, False   # a default folder reaches every step: "defaults:" and the deeper lines under it
    for l in text.split("\n"):
        if not l.strip():
            continue
        deep = len(l) - len(l.lstrip())
        under = deep if re.match(r" *defaults:", l) else -1 if deep <= under else under
        every = every or (under >= 0 and "working-directory:" in l and re.search(FOLDER, l) is not None)
    return [f"an install from tools/sast needs --require-hashes and --only-binary :all: {l.strip()}" for s in re.split(r"\n(?=\s*- )", text) if every or re.search(FOLDER, s) for l in s.split("\n")
            if re.search(r"\bpip3?\b.*\b(install|download|wheel)\b", l) and not ("--require-hashes" in l and re.search(r"--only-binary[ =]:all:", l))]


def install(python, folder, lock, wheels=None, wait=15):
    """Installs the scanner under folder and returns its path. The packages kept from an earlier run are used first, each
    still checked against its hash; only then the index, tried twice."""
    # A project's or a machine's pip settings can't add another index: only these arguments count.
    env = {k: v for k, v in os.environ.items() if not re.match(r"(?i)PIP_|PYTHON", k)}
    env["PIP_CONFIG_FILE"] = os.devnull
    venv, wheels = os.path.join(folder, "sast"), wheels or os.path.join(folder, "sast-wheels")

    def run(args, quiet=False):
        try:
            r = subprocess.run(args, env=env, capture_output=True, text=True)
        except OSError as e:
            print(e, file=sys.stderr)
            return False
        if r.returncode and not quiet:
            print("\n".join(r.stderr.strip().split("\n")[-5:]), file=sys.stderr)
        return r.returncode == 0
    if not run([python, "-I", "-m", "venv", venv]):
        raise RuntimeError("couldn't make the scanner's own Python environment")
    os.makedirs(wheels, exist_ok=True)
    pip = [os.path.join(venv, "bin/python"), "-I", "-m", "pip", "--isolated", "--disable-pip-version-check", "--no-input"]
    local = [*pip, "install", "--quiet", "--no-index", "--find-links", wheels, *FLAGS, "-r", lock]
    fetch = [*pip, "download", "--quiet", "--index-url", INDEX, "--dest", wheels, *FLAGS, "-r", lock]
    semgrep = os.path.join(venv, "bin/semgrep")
    if run(local, quiet=True):
        return semgrep
    if not run(fetch):
        print(f"couldn't install from {INDEX}: trying once more", file=sys.stderr)
        time.sleep(wait)
        if not run(fetch):
            raise RuntimeError(f"couldn't install the scanner from {INDEX}. If the index is down, run the job again when it's back: nothing was scanned. See docs/architecture/ci-cd.md")
    if not run(local):
        raise RuntimeError("couldn't install the scanner from the packages it downloaded")
    return semgrep


def scan(semgrep, root, files, folder, rules=None):
    """Runs the scanner over the files and returns (report, status). It reads a file by its ending, so one with an
    unusual ending (.mts, .cts, .pyw) or none is scanned as a copy with the usual one, and reported under its own name."""
    tmp, own, targets = tempfile.mkdtemp(prefix="scan-", dir=folder), {}, []
    for f, text in files.items():
        ext = (".ts" if re.search(r"\.[cm]ts$", f) else ".py" if f.endswith(".pyw") else None if re.search(r"\.\w+$", f)
               else ".py" if re.match(r"#!.*python", text) else ".js")
        if not ext:
            targets.append(f"./{f}")
            continue
        copy = os.path.join(tmp, "copies", f + ext)
        os.makedirs(os.path.dirname(copy), exist_ok=True)
        shutil.copyfile(os.path.join(root, f), copy)
        own[copy] = f
        targets.append(copy)
    if not targets:
        return {"results": [], "errors": [], "paths": {"scanned": []}}, 0
    out = os.path.join(tmp, "report.json")
    env = {"PATH": f"{os.path.dirname(semgrep)}:{os.environ.get('PATH', '')}", "HOME": tmp, "TMPDIR": tmp, "LANG": "C.UTF-8", "SEMGREP_SEND_METRICS": "off", "SEMGREP_ENABLE_VERSION_CHECK": "0"}
    env.update({k: os.environ[k] for k in ("HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy") if k in os.environ})
    r = subprocess.run([semgrep, *SCAN_ARGS, f"--output={out}", "--config", rules or os.path.join(root, RULES), *targets], cwd=root, env=env, capture_output=True, text=True)

    def name(p):
        return own.get(p) or re.sub(r"^\./", "", str(p or ""))
    try:
        with open(out, encoding="utf-8") as h:
            report = json.load(h)
    except (OSError, ValueError):
        print("\n".join(r.stderr.strip().split("\n")[-10:]), file=sys.stderr)
        return None, r.returncode
    for x in [*(report.get("results") or []), *(report.get("errors") or [])]:
        if x.get("path"):
            x["path"] = name(x["path"])
    if (report.get("paths") or {}).get("scanned"):
        report["paths"]["scanned"] = [name(p) for p in report["paths"]["scanned"]]
    return report, r.returncode


def opt_in(root=ROOT):
    p = os.path.join(root, ".playbook.json")
    if not os.path.exists(p):
        return False
    with open(p, encoding="utf-8") as h:
        return (json.load(h).get("optIns") or {}).get("staticAnalysis") is True


NOT_HERE = "- guard:static-analysis: the code scan didn't run here. It runs in CI's check job, or by hand: python3 scripts/static_analysis.py --scan (Python 3.12)"


def main():
    if not opt_in():
        print("- guard:static-analysis did not run: optIns.staticAnalysis isn't true")
        return 0

    def git(*a):
        return subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True, check=True).stdout

    def fail(problems):
        for p in problems:
            print(f"guard:static-analysis: {p}", file=sys.stderr)
        return 1
    # In CI the checkout is fresh, so a file that differs from its commit was changed by something that ran before the scan.
    if os.environ.get("GITHUB_ACTIONS"):
        changed = git("status", "--porcelain").strip()
        if changed:
            return fail([f"files changed after the checkout, before the scan:\n{changed}"])
    lock = dependencies.scan_lock_problems(dependencies.read(LOCK))
    if lock:
        return fail(lock)
    folder = os.environ.get("RUNNER_TEMP") or tempfile.mkdtemp(prefix="sast-")
    c, files = layers.code_files(ROOT), {}
    for f in sorted([*c["source"], *c["tests"], *c["synced"]]):
        with open(os.path.join(ROOT, f), encoding="utf-8", errors="replace") as h:
            files[f] = h.read()
    try:
        report, status = scan(install(os.environ.get("SAST_PYTHON") or sys.executable, folder, os.path.join(ROOT, LOCK)), ROOT, files, folder)
    except (RuntimeError, OSError) as e:
        return fail([str(e)])
    problems, suppressed = judge(report, status, files)
    base = os.environ.get("PLAYBOOK_BASE")

    def at_base(p):
        try:
            return git("show", f"{base}:{p}") if base else None
        except subprocess.CalledProcessError:
            return None
    fresh = new_ones(suppressed, at_base)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as h:
            h.write(summary(suppressed, fresh))
    for path, line, rule, why, *_ in fresh:
        print(f"suppressed{' in this change' if base else ''}: {path}:{line} {rule}: {why}")
    if problems:
        return fail(problems)
    print(f"guard:static-analysis: {len(files)} files scanned, no finding, {len(suppressed)} suppressed")
    return 0


if __name__ == "__main__":
    sys.exit(main() if sys.argv[1:] == ["--scan"] else "usage: python3 scripts/static_analysis.py --scan")
