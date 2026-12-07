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

# .playbook.json's top-level keys, and the opt-ins with their types.
TOP_LEVEL = ["$schema", "playbook", "scaffolded", "profile", "adapters", "values", "exceptions", "files", "pending", "optIns"]
OPT_INS = {"controlFiles": "boolean", "migrationGuardsFrom": "integer", "schemaFingerprint": "boolean", "productionData": "boolean", "dependencyGuard": "boolean"}
# What an agent must not change without the owner's review: guards, workflows, the records gates read, and settings.
CONTROL_FILES = [
    "tests/", ".github/workflows/", ".github/CODEOWNERS", "scripts/check.sh", "scripts/check-scope.sh", "scripts/playbook_guards.py",
    ".playbook.json", "tests/playbook_config.py", "pyproject.toml", "pip.conf",
    "docs/security/risk-register.md",
]
# An exception that lowers an opt-in lasts at most this long.
OPT_IN_EXCEPTION_DAYS = 90


def _today():
    return datetime.date.today().isoformat()


def _add_days(d, n):
    return (datetime.date.fromisoformat(d) + datetime.timedelta(days=n)).isoformat()


def _type_of(v):
    return "boolean" if isinstance(v, bool) else "integer" if isinstance(v, int) else type(v).__name__


def opt_in_problems(record, today=None):
    """The record's own problems: unknown keys at the top level or in optIns, wrong types, long opt-in exceptions."""
    today = today or _today()
    problems = [f'.playbook.json: unknown key "{k}" (allowed: {", ".join(TOP_LEVEL)})' for k in record if k not in TOP_LEVEL]
    opt = record.get("optIns")
    if opt is None:
        return problems
    if not isinstance(opt, dict):
        return problems + ["optIns is an object"]
    for k, v in opt.items():
        if k not in OPT_INS:
            problems.append(f'optIns: unknown key "{k}" (allowed: {", ".join(OPT_INS)})')
        elif _type_of(v) != OPT_INS[k] or (k == "migrationGuardsFrom" and v < 1):
            problems.append(f"optIns.{k} is " + ("a whole number, 1 or more" if OPT_INS[k] == "integer" else "true or false"))
    limit = _add_days(today, OPT_IN_EXCEPTION_DAYS)
    for e in record.get("exceptions") or []:
        m = re.fullmatch(r"optIns\.(\w+)", (e or {}).get("rule", ""))
        if m and isinstance(e.get("expires"), str) and e["expires"] > limit:
            problems.append(f"exception {e.get('id')}: it lowers optIns.{m.group(1)}, so it expires within {OPT_IN_EXCEPTION_DAYS} days (by {limit}), not {e['expires']}")
    return problems


def ratchet_problems(base, head, today=None):
    """Opt-ins only go up. base and head are the records at the pull request's base and head (None: no .playbook.json)."""
    today = today or _today()
    if not base:
        return []
    if not head:
        return [".playbook.json was removed: the playbook record and its opt-ins can't be deleted"]
    if base.get("optIns") is not None and head.get("optIns") is None:
        return ["optIns was removed: opt-ins only go up"]

    def excused(k):
        return any(e.get("rule") == f"optIns.{k}" and isinstance(e.get("expires"), str) and e["expires"] >= today for e in head.get("exceptions") or [])
    problems = []
    for k, was in (base.get("optIns") or {}).items():
        now = head["optIns"].get(k)
        lowered = ("was removed" if k not in head["optIns"] else "was turned off" if was is True and now is not True
                   else f"went up from {was} to {now}" if k == "migrationGuardsFrom" and isinstance(was, int) and isinstance(now, int) and now > was else None)
        if lowered and not excused(k):
            problems.append(f"optIns.{k} {lowered}: opt-ins only go up, unless this pull request adds an exception for optIns.{k} (owner, reason, an expiry within {OPT_IN_EXCEPTION_DAYS} days)")
    return problems


def codeowners(text):
    """CODEOWNERS patterns that have owners."""
    out = []
    for line in text.split("\n"):
        parts = line.strip().split()
        if parts and not parts[0].startswith("#") and len(parts) > 1 and any("@" in o for o in parts[1:]):
            out.append(parts[0])
    return out


def _glob(p):
    return "^" + re.escape(p).replace(r"\*\*", "\0").replace(r"\*", "[^/]*").replace("\0", ".*")


def covers(pattern, path):
    if pattern in ("*", "/*", "**"):
        return False  # a catch-all doesn't count: each control file needs its own line, so deleting one is caught
    anchored, p = pattern.startswith("/"), pattern.lstrip("/")
    target = path.rstrip("/")
    parts = target.split("/")
    candidates = [target] if anchored else ["/".join(parts[i:]) for i in range(len(parts))]
    if p.endswith("/"):
        return any((c + "/").startswith(p) or re.match(_glob(p), c + "/") for c in candidates)
    return any(re.match(_glob(p) + "$", c) or re.match(_glob(p) + "/", c + "/") for c in candidates)


def uncovered(root, items=None):
    """The listed control files that exist in root and no CODEOWNERS pattern covers."""
    f = os.path.join(root, ".github/CODEOWNERS")
    patterns = codeowners(open(f).read()) if os.path.exists(f) else []
    return [p for p in (items or CONTROL_FILES) if os.path.exists(os.path.join(root, p)) and not any(covers(x, p) for x in patterns)]


def summary(root, base_ref):
    """What a change touches, for the Check workflow's summary: control files, and opt-in keys added or changed."""
    changed = subprocess.run(["git", "diff", "--name-only", base_ref, "HEAD"], cwd=root, capture_output=True, text=True, check=True).stdout.split()
    touched = [f for f in changed if any(f.startswith(c) if c.endswith("/") else f == c for c in CONTROL_FILES)]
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
                        "\n".join(f"- {k}" for k in keys) or "- No opt-in changed."])


if __name__ == "__main__" and sys.argv[1:2] == ["summary"]:
    print(summary(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), sys.argv[2] if len(sys.argv) > 2 else "HEAD^1"))
