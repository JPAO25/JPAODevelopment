#!/usr/bin/env python3
"""The code scan (playbook: ADR-0004 rule 9; guard:static-analysis). It waits for optIns.staticAnalysis.

    python3 scripts/static_analysis.py --scan

CI's check job runs it after the playbook's direct guards and before the project's own check, whose code could otherwise
change what is scanned. It installs Semgrep from tools/sast/requirements.txt (exact versions, hashes, prebuilt packages
only), and runs tools/sast/rules.yml over every code file guard:layers knows, tests included. The scan itself contacts
nobody: no rule is fetched, and its metrics and version check are off.

A finding fails. So does anything it didn't read: a file it skipped or could read only in part, or an empty scan. To
keep a line a rule finds, put a comment on that line or the one above, naming the rule and why it's safe here. It reads
"nosemgrep: py-shell -- the command is a constant from this file", right after the comment sign. The pull request's
summary lists every new one. The scan doesn't read SQL, or scripts inside HTML.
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
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import dependencies  # noqa: E402
import layers  # noqa: E402

LOCK, RULES, INDEX = "tools/sast/requirements.txt", "tools/sast/rules.yml", "https://pypi.org/simple"
FLAGS = ["--require-hashes", "--only-binary", ":all:"]
SCAN_ARGS = ["scan", "--metrics=off", "--disable-version-check", "--disable-nosem", "--no-git-ignore", "--max-target-bytes=0",
             "--no-exclude-binary-files", "--timeout=30", "--timeout-threshold=0", "--json"]
# "nosemgrep" after a comment sign. The word is split so that this file isn't read as one.
MARK = re.compile(r"(?://|#|/\*)\s*nosem(?:" + r"grep)?\b(.*)$")
REASON = re.compile(r":\s*([\w-]+)\s+--\s+(\S.{9,}?)\s*(?:\*/)?\s*\Z")


def marks(path, text):
    """Every suppression comment in one file: (path, line, rule, reason), rule None when it names none or gives no reason."""
    out = []
    for n, l in enumerate(text.split("\n"), 1):
        m = MARK.search(l)
        if m:
            r = REASON.match(m.group(1))
            out.append((path, n, r.group(1) if r else None, r.group(2) if r else None))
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
    found, used = [m for f in want for m in marks(f, files[f])], []
    for path, line, rule, _ in found:
        if not rule:
            problems.append(f'{path}:{line}: a suppression names one rule and says why: "nosem' + 'grep: <rule> -- <reason, 10 characters or more>"')
    for r in report["results"]:
        rule, line = str(r.get("check_id")).split(".")[-1], (r.get("start") or {}).get("line")
        m = next((x for x in found if x[0] == r.get("path") and x[2] == rule and x[1] in (line, line - 1)), None)
        if m:
            if m not in used:
                used.append(m)
        else:
            problems.append(f"{r.get('path')}:{line}: {rule}: {' '.join(str((r.get('extra') or {}).get('message') or '').split())}")
    problems += [f"{m[0]}:{m[1]}: the suppression of {m[2]} matches no finding: remove it" for m in found if m[2] and m not in used]
    return problems, used


def new_ones(suppressed, base_text):
    """The suppressions the base doesn't have. base_text(path): the file at the base, or None."""
    had, out = {}, []
    for m in suppressed:
        left = had.setdefault(m[0], [x[2:] for x in marks(m[0], base_text(m[0]) or "")])
        if m[2:] in left:
            left.remove(m[2:])
        else:
            out.append(m)
    return out


def summary(suppressed, fresh):
    def cell(s):   # a reason is the author's text: no markup of its own
        return re.sub(r"[`|<>\[\]\\@]", " ", str(s))
    lines = "\n".join(f"- `{cell(p)}:{n}` {cell(rule)}: {cell(why)}" for p, n, rule, why in fresh)
    text = f"**{len(fresh)} finding(s) newly suppressed in this change.** Check each reason:\n\n{lines}" if fresh else "No finding is newly suppressed."
    return f"### Code scan\n\n{text}\n\nSuppressed in all: {len(suppressed)}.\n"


# The order in CI (guard:workflows). The scan runs in the check job after the direct guards and the age check, before
# any code of the project's own; it's skipped only on a draft, on a docs-only change, or when the age check failed.
NOT_DRAFT = "steps.draft.outputs.draft != 'true'"
ANYWAY = f"{NOT_DRAFT} && !cancelled()"
SCAN_IF = f"if: {ANYWAY} && steps.scope.outputs.scope != 'docs' && steps.age.outcome == 'success'"
SCAN_STEPS = ["\n".join(s) for s in (
    ["- name: Python for the code scan", "id: sast-python", SCAN_IF, "timeout-minutes: N", "uses: actions/setup-python@SHA", "with:", 'python-version: "3.12"', "update-environment: false"],
    ["- name: The code scan's packages, kept between runs", SCAN_IF, "timeout-minutes: N", "uses: actions/cache@SHA", "with:", "path: ${{ runner.temp }}/sast-wheels", "key: sast-${{ runner.os }}-${{ hashFiles('tools/sast/requirements.txt') }}"],
    ["- name: Code scan (guard:static-analysis; waits for optIns.staticAnalysis)", SCAN_IF, "timeout-minutes: N", "env:", "SAST_PYTHON: ${{ steps.sast-python.outputs.python-path }}", "run: python3 scripts/static_analysis.py --scan"],
)]
SELF, AGE, ROOM = "tests.test_static_analysis", "run: python3 scripts/dependencies.py --age", 5
DIRECT = {f"tests.test_{n}" for n in ("baseline", "secrets", "workflows", "opt_in", "control_files", "dependencies", "quarantine", "static_analysis")}


def _direct(s):
    m = re.search(r"^run: python3 -m unittest (.+)$", s, re.M)
    return m is not None and set(m.group(1).split()) <= DIRECT


def _before(s):
    return (re.match(r"- (name: .*\n)?(if: .*\n)?uses: actions/(checkout|setup-node|setup-python)@", s) or re.search(r"^id: (draft|scope)$", s, re.M) or _direct(s)
            or AGE in s.split("\n") or re.search(r'^run: python3 scripts/playbook_guards\.py summary "\$PLAYBOOK_BASE" >> "\$GITHUB_STEP_SUMMARY"$', s, re.M))


def order_problems(yaml):
    lines = [l for l in (re.sub(r"(^|\s)#.*$", "", x).rstrip() for x in yaml.split("\n")) if l]
    if "  check:" not in lines:
        return ["ci.yml has no job named check with steps"]
    job = []
    for l in lines[lines.index("  check:") + 1:]:
        if re.match(r" {0,2}\S", l):
            break
        job.append(l)
    if "    steps:" not in job:
        return ["ci.yml has no job named check with steps"]
    at, steps = job.index("    steps:"), []
    for l in job[at + 1:]:
        if re.match(r" {6}- ", l):
            steps.append([])
        if steps:
            steps[-1].append(l.strip())
    raw = ["\n".join(s) for s in steps]
    same = [re.sub(r"(?m)^(uses: actions/[\w-]+)@[0-9a-f]{40}$", r"\1@SHA", re.sub(r"(?m)^timeout-minutes: \d+$", "timeout-minutes: N", s)) for s in raw]
    first = same.index(SCAN_STEPS[0]) if SCAN_STEPS[0] in same else -1
    if first < 0 or same[first:first + 3] != SCAN_STEPS:
        return ["the check job's three code scan steps must be there, in a row, exactly as in the playbook's ci.yml"]
    head, out = (lambda s: s.split("\n")[0]), []
    out += [f"move this step after the code scan: the project's own code can't run before it: {head(s)}" for s in raw[:first] if not _before(s)]
    out += [f'add "&& !cancelled()" to this step\'s condition, so that a failed guard or scan doesn\'t stop it: {head(s)}' for s in raw[first + 3:] if not re.search(r"^(?:- )?if: .*!cancelled\(\)", s, re.M)]
    age = next((i for i, s in enumerate(raw) if AGE in s.split("\n")), -1)
    if age < 0 or age > first or not {"id: age", f"if: {ANYWAY}"} <= set(raw[age].split("\n")):
        out.append(f'the dependency age step comes before the scan, with "id: age" and "if: {ANYWAY}"')
    if not any(_direct(s) and SELF in s for s in raw):
        out.append(f"name {SELF} in the step that runs the playbook's direct guards")
    if any("continue-on-error" in s for s in raw):
        out.append("no step of the check job may continue on error")

    def minutes(s):
        m = re.search(r"^timeout-minutes: (\d+)$", s, re.M)
        return int(m.group(1)) if m else 10 ** 6
    total = minutes("\n".join(l.strip() for l in job[:at] if re.match(r" {4}\S", l)))
    used = sum(minutes(s) for s in [raw[age] if age >= 0 else "", *raw[first:first + 3]])
    if not used + ROOM <= total or total >= 10 ** 6:
        out.append(f"the age and scan steps may take {used} minutes of the job's {total}: leave at least {ROOM} for the tests")
    return out


def install_problems(yaml):
    """Any other install from the scan's lockfile, in any workflow."""
    return [f"an install from tools/sast needs --require-hashes and --only-binary :all: {l.strip()}" for l in re.sub(r"\\\n\s*", " ", yaml).split("\n")
            if re.search(r"\bpip3?\b.*\b(install|download)\b", l) and "tools/sast" in l and not ("--require-hashes" in l and re.search(r"--only-binary[ =]:all:", l))]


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
            raise RuntimeError(f"couldn't install the scanner from {INDEX}. If the index is down, run the job again when it's back : nothing was scanned. See docs/architecture/ci-cd.md")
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
    for path, line, rule, why in fresh:
        print(f"suppressed{' in this change' if base else ''}: {path}:{line} {rule}: {why}")
    if problems:
        return fail(problems)
    print(f"guard:static-analysis: {len(files)} files scanned, no finding, {len(suppressed)} suppressed")
    return 0


if __name__ == "__main__" and "--scan" in sys.argv:
    sys.exit(main())
