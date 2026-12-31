"""Opt-ins and control files (playbook: core/process/playbook-versions.md, "Opt-ins and control files"; ADR-0001 rules
3 and 11). Used by tests/test_opt_in.py (guard:opt-in), tests/test_control_files.py (guard:control-files) and the Check
workflow's summary step:

    python3 scripts/playbook_guards.py summary <base ref>   the control files and opt-in keys a change touches (Markdown)

The lists below are the playbook's; scripts/validate.py in the playbook keeps them equal to its schema and to this
stack's adapter.json.
"""
import datetime
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agent_limits  # noqa: E402

# .playbook.json's top-level keys, and the opt-ins with their types.
TOP_LEVEL = ["$schema", "playbook", "scaffolded", "profile", "adapters", "values", "exceptions", "files", "pending", "optIns"]
OPT_INS = {"controlFiles": "boolean", "migrationGuardsFrom": "integer", "schemaFingerprint": "boolean", "productionData": "boolean", "dependencyGuard": "boolean", "openApi": "boolean", "workflowHardening": "boolean", "layers": "boolean", "techStack": "boolean", "contractExamples": "boolean", "staticAnalysis": "boolean", "platformDrift": "boolean", "agentLimits": "boolean", "flags": "boolean", "prRecord": "boolean"}
# The ones every project on this stack must set, or excuse with a live exception (from v4.0.0 on).
REQUIRED = ["controlFiles", "dependencyGuard", "openApi", "workflowHardening"]
# Keys the playbook has retired: still accepted, doing nothing, until the next major release drops them.
RETIRED = []
# A key that means nothing without another one.
NEEDS = {"contractExamples": "openApi", "staticAnalysis": "dependencyGuard"}
# How to set each one: the message a project sees until it does (core/process/playbook-versions.md).
HOW = {
    "controlFiles": "true, once .github/CODEOWNERS gives the owner a line for each control file (no such file yet: node scripts/playbook-drift.mjs --playbook <dir> --seed .github/CODEOWNERS). guard:control-files names any missing",
    "migrationGuardsFrom": "the number your next migration will have",
    "schemaFingerprint": "true, only after the steps in docs/runbooks/migrations.md, \"Turning on the schema fingerprint\": set early, Release refuses",
    "productionData": "true, once a restore drill is done and recorded as 'Last restore drill: YYYY-MM-DD, …' in docs/runbooks/backup-and-restore.md (no such file yet: node scripts/playbook-drift.mjs --playbook <dir> --seed docs/runbooks/backup-and-restore.md). Set early, Health and Release fail on a project older than 92 days",
    "dependencyGuard": "true, once each direct dependency has an exact version, a lockfile entry and, if you keep docs/architecture/tech-stack.md, a row there. Then regenerate the SBOM",
    "openApi": "true, once docs/api/openapi.json describes every interface (start it with node scripts/playbook-drift.mjs --playbook <dir> --seed docs/api/openapi.json). The tests can't see what only your own jobs call: list it in INTERNAL_ROUTES, and hosts built at run time in OUTBOUND_HOSTS (tests/playbook_config.py)",
    "workflowHardening": "true, once guard:workflows gives no hardening warning: it names each workflow and job to fix. A job that must prove it is this project to another service (id-token: write) is named in ID_TOKEN_JOBS (tests/playbook_config.py)",
    "agentLimits": agent_limits.TURN_ON,
    "layers": "true, once config/architecture.json lists every part of the code and docs/architecture/overview.md names each (start the file with node scripts/playbook-drift.mjs --playbook <dir> --seed config/architecture.json), and .github/CODEOWNERS gives the owner a line for it and for its script",
    "techStack": "true, once every row of docs/architecture/tech-stack.md has a ring, a review date and an exit cost, platforms and runtimes included, and .github/CODEOWNERS gives the owner a line for the review-dates script",
    "contractExamples": "true, once every request body and response in docs/api/openapi.json has an example that fits its schema (the check names each one missing or wrong), and .github/CODEOWNERS gives the owner a line for its script. It needs openApi",
    "staticAnalysis": "true, once the code scan's own check passes: .github/workflows/ci.yml has its three steps (upgrade the file if yours is older), .github/CODEOWNERS gives the owner a line for tools/sast/ and its script, and the first scan's findings are fixed or suppressed with a reason. It needs dependencyGuard",
    "platformDrift": "true, as the last setup step of the playbook's new-project page: once every ruleset in config/platform.json exists on the code host, the check's comparison passes, and each byHand entry has the date it was found right (start the file with node scripts/playbook-drift.mjs --playbook <dir> --seed config/platform.json). .github/CODEOWNERS gives the owner a line for the file and its script",
    "flags": "true, once .github/CODEOWNERS gives the owner a line for /docs/flags.md, whether or not the file exists yet. If you use release toggles, start it from docs/templates/flags.md",
    "prRecord": "true, once .github/CODEOWNERS gives the owner a line for /config/pr-record.json and /scripts/pr-record.mjs. Then run node scripts/playbook-drift.mjs --playbook <dir> --apply, which adds .github/workflows/pr-record.yml, and add a row for it to docs/architecture/ci-cd.md. It only reports: don't make it a required check",
}
# What an agent must not change without the owner's review: guards, workflows, the records gates read, and settings.
CONTROL_FILES = [
    "tests/", ".github/workflows/", ".github/CODEOWNERS", "scripts/check.sh", "scripts/check-scope.sh",
    "scripts/playbook_guards.py", ".playbook.json", "tests/playbook_config.py", "pyproject.toml", "pip.conf",
    "docs/security/risk-register.md", "scripts/risk_gate.py", "scripts/risk-template-rows.json",
    "scripts/dependencies.py", "scripts/run_tests.py",
    ".claude/", ".codex/", ".mcp.json", "AGENTS.md", "scripts/agent_limits.py",
    "config/architecture.json", "scripts/layers.py", "scripts/review_dates.py", "scripts/contract_examples.py", "scripts/static_analysis.py", "tools/sast/", "config/platform.json", "scripts/platform_drift.py",
    "docs/flags.md", "config/pr-record.json", "scripts/pr-record.mjs",
]
# Files a project may have had to list by hand: a missing code-owners line only warns until their guard's key is set
# (None: until the next major release).
CONTROL_FILE_KEYS = {"config/architecture.json": "layers", "scripts/layers.py": "layers", "scripts/review_dates.py": "techStack", "scripts/contract_examples.py": "contractExamples", "scripts/static_analysis.py": "staticAnalysis", "tools/sast/": "staticAnalysis", "config/platform.json": "platformDrift", "scripts/platform_drift.py": "platformDrift", "docs/flags.md": "flags", "config/pr-record.json": "prRecord", "scripts/pr-record.mjs": "prRecord", **{f: "agentLimits" for f in agent_limits.AGENT_CONTROL_FILES}}
# An exception that lowers an opt-in lasts at most this long.
OPT_IN_EXCEPTION_DAYS = 90


def _today():
    return datetime.date.today().isoformat()


def _add_days(d, n):
    return (datetime.date.fromisoformat(d) + datetime.timedelta(days=n)).isoformat()


def _type_of(v):
    if isinstance(v, bool):
        return "boolean"
    if isinstance(v, int) or (isinstance(v, float) and v.is_integer()):
        return "integer"  # JSON 2.0 is 2 to a JavaScript reader too
    return type(v).__name__


def _live(record, key, today):
    return any(isinstance(e, dict) and e.get("rule") == f"optIns.{key}" and isinstance(e.get("expires"), str) and e["expires"] >= today
               for e in record.get("exceptions") or [])


def opt_in_problems(record, today=None, required=None, retired=None, needs=None):
    """The record's own problems: unknown keys, unknown or wrongly typed opt-ins, a required opt-in that isn't set or is
    off without a live exception, and opt-in exceptions that last too long. Returns (problems, warnings)."""
    required = REQUIRED if required is None else required
    retired, needs = RETIRED if retired is None else retired, NEEDS if needs is None else needs
    today = today or _today()
    problems, warnings = [], []
    unknown = [f'.playbook.json: unknown key "{k}" (allowed: {", ".join(TOP_LEVEL)})' for k in record if k not in TOP_LEVEL]
    opt = record.get("optIns", {})
    problems.extend(unknown)
    if not isinstance(opt, dict):
        return problems + ["optIns is an object"], warnings
    for k, v in opt.items():
        if k in retired:
            continue
        if k not in OPT_INS:
            problems.append(f'optIns: unknown key "{k}" (allowed: {", ".join(OPT_INS)})')
        elif _type_of(v) != OPT_INS[k] or (k == "migrationGuardsFrom" and v < 1):
            problems.append(f"optIns.{k} is " + ("a whole number, 1 or more" if OPT_INS[k] == "integer" else "true or false"))
        elif v is False and not _live(record, k, today):
            problems.append(f"optIns.{k} is off with no live exception: turn it back on, or add an exception for optIns.{k} (owner, reason, an expiry within {OPT_IN_EXCEPTION_DAYS} days)")
    problems.extend(f"optIns.{k} needs optIns.{n}, which isn't on: set it first" for k, n in needs.items() if opt.get(k) is True and opt.get(n) is not True)
    limit = _add_days(today, OPT_IN_EXCEPTION_DAYS)
    for e in record.get("exceptions") or []:
        m = re.fullmatch(r"optIns\.(\w+)", e.get("rule", "") if isinstance(e, dict) else "")
        if m and isinstance(e.get("expires"), str) and e["expires"] > limit:
            problems.append(f"exception {e.get('id')}: it lowers optIns.{m.group(1)}, so it expires within {OPT_IN_EXCEPTION_DAYS} days (by {limit}), not {e['expires']}")
    for k in required:
        if k in opt:
            continue
        if _live(record, k, today):
            warnings.append(f"optIns.{k} isn't set: its guard is off while its exception lasts")
        else:
            problems.append(f'''optIns.{k} isn't set, and every project sets it from playbook v4.0.0. Set it to {HOW[k]}. Not ready? Add to exceptions: {{ "id": "EX-…", "rule": "optIns.{k}", "owner": …, "reason": …, "expires": a date within {OPT_IN_EXCEPTION_DAYS} days }}''')
    return problems, warnings


def ratchet_problems(base, head, today=None, retired=None):
    """Opt-ins only go up. base and head are the records at the pull request's base and head (None: no .playbook.json).
    Removing a key that was on, or turning one off, needs a live exception in head; raising migrationGuardsFrom never
    passes; removing optIns or the whole record never passes."""
    today = today or _today()
    if base is None:
        return []
    if head is None:
        return [".playbook.json was removed: the playbook record and its opt-ins can't be deleted"]
    if base.get("optIns") is not None and head.get("optIns") is None:
        return ["optIns was removed: opt-ins only go up"]
    problems = []
    for k, was in (base.get("optIns") or {}).items():
        if k in (RETIRED if retired is None else retired):
            continue
        now = head["optIns"].get(k)
        if k == "migrationGuardsFrom" and _type_of(was) == "integer" and _type_of(now) == "integer" and now > was:
            problems.append(f"optIns.migrationGuardsFrom went up from {was} to {now}: the cutoff never goes up (a migration the guards shouldn't read is excused in the migration, not by moving the cutoff)")
            continue
        lowered = "was removed" if k not in head["optIns"] and was is not False else "was turned off" if was is True and k in head["optIns"] and now is not True else None
        if lowered and not _live(head, k, today):
            problems.append(f"optIns.{k} {lowered}: opt-ins only go up, unless this pull request adds an exception for optIns.{k} (owner, reason, an expiry within {OPT_IN_EXCEPTION_DAYS} days)")
    return problems


CATCH_ALL = re.compile(r"^/?[*/]*$")


def codeowners(text):
    """CODEOWNERS lines as (pattern, owners), comments stripped, read the way the code host reads them."""
    out = []
    for line in text.split("\n"):
        parts = re.sub(r"(^|\s)#.*$", "", line).split()
        if parts:
            out.append((parts[0], parts[1:]))
    return out


def _glob(p):
    return "^" + re.escape(p).replace(r"\*\*", "\0").replace(r"\*", "[^/]*").replace("\0", ".*")


def covers(pattern, path):
    if CATCH_ALL.match(pattern):
        return True
    anchored, p = pattern.startswith("/"), pattern.lstrip("/")
    target = path.rstrip("/")
    parts = target.split("/")
    candidates = [target] if anchored else ["/".join(parts[i:]) for i in range(len(parts))]
    if p.endswith("/"):
        return any((c + "/").startswith(p) or re.match(_glob(p), c + "/") for c in candidates)
    return any(re.match(_glob(p) + "$", c) or re.match(_glob(p) + "/", c + "/") for c in candidates)


def uncovered(root, items=None, owner=None, always=()):
    """The listed control files that exist in root and whose last matching CODEOWNERS line is a catch-all, has no owner,
    or doesn't name the owner (any owner if the owner isn't known). always: files that need their line before they exist,
    so the pull request that adds one already waits for the owner."""
    f = os.path.join(root, ".github/CODEOWNERS")
    lines = codeowners(open(f).read()) if os.path.exists(f) else []
    bad = []
    for p in items or CONTROL_FILES:
        if p not in always and not os.path.exists(os.path.join(root, p)):
            continue
        last = None
        for pattern, owners in lines:
            if covers(pattern, p):
                last = (pattern, owners)
        if (not last or CATCH_ALL.match(last[0]) or not last[1]
                or any("{{" in o for o in last[1])  # a placeholder nobody filled in
                or (owner and not any(o.lower() == f"@{owner}".lower() for o in last[1]))
                or (not owner and not any("@" in o for o in last[1]))):
            bad.append(p)
    return bad


def split_uncovered(missing, opt_ins):
    """The uncovered control files as (those that fail, those that only warn while their guard's key isn't set)."""
    waits = [p for p in missing if p in CONTROL_FILE_KEYS and (opt_ins or {}).get(CONTROL_FILE_KEYS[p]) is not True]
    return [p for p in missing if p not in waits], waits


def summary(root, base_ref):
    """What a change touches, for the Check workflow's summary: control files, and opt-in keys added or changed."""
    # Both sides of every change (no rename detection), so moving a control file away still shows.
    out = subprocess.run(["git", "diff", "--name-status", "--no-renames", base_ref, "HEAD"], cwd=root, capture_output=True, text=True, check=True).stdout
    changed = [f for line in out.split("\n") if line for f in line.split("\t")[1:]]
    touched = sorted({f for f in changed if any(f.startswith(c) if c.endswith("/") else f == c for c in CONTROL_FILES)})
    try:
        base = json.loads(subprocess.run(["git", "show", f"{base_ref}:.playbook.json"], cwd=root, capture_output=True, text=True, check=True).stdout)
    except (subprocess.CalledProcessError, ValueError):
        base = None
    p = os.path.join(root, ".playbook.json")
    head = json.load(open(p)) if os.path.exists(p) else None
    bo, ho = (base or {}).get("optIns") or {}, (head or {}).get("optIns") or {}
    keys = [f"`{k}`: {json.dumps(bo.get(k))} → {json.dumps(ho.get(k))}" for k in sorted(set(bo) | set(ho)) if bo.get(k) != ho.get(k)]
    return "\n\n".join(["### Control files and opt-ins in this change",
                        "\n".join(f"- `{f}`" for f in touched) or "- No control file changed.",
                        "\n".join(f"- {k}" for k in keys) or "- No opt-in changed.",
                        agent_limits.limits_summary(root, head)])


if __name__ == "__main__" and sys.argv[1:2] == ["summary"]:
    print(summary(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), sys.argv[2] if len(sys.argv) > 2 else "HEAD^1"))
