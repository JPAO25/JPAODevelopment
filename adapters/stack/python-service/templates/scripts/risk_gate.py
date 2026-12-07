"""guard:risk-register (playbook: security baseline rules 23 and 24; ADR-0001 rule 9).

The same reading as the Node stacks' scripts/risk-gate.mjs: an open Critical or High in
docs/security/risk-register.md would stop a Release, and a row it can't read fails closed. This stack has no
Release workflow, so tests/test_risk_register.py only warns: that warning is the guard here.
"""
import datetime
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE_ROWS = set(json.load(open(os.path.join(HERE, "risk-template-rows.json"), encoding="utf-8"))["rows"])
SEVERITIES = ["Critical", "High", "Medium", "Low", "Info"]
STATUSES = ["Open", "Fixed", "Fixed (verified)", "Mitigated", "Accepted", "Verify"]


def is_date(d):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d):
        return False
    try:
        return datetime.date.fromisoformat(d).isoformat() == d
    except ValueError:
        return False


def _plain(c):
    return c.replace("**", "").replace("__", "").strip()


def _cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def read_register(text):
    lines = text.split("\n")
    start = next((i for i, l in enumerate(lines) if re.fullmatch(r"##\s+Register\s*", l)), -1)
    if start < 0:
        return None, 'no "## Register" section'
    head = next((i for i in range(start + 1, len(lines)) if lines[i].strip().startswith("|")), -1)
    if head < 0:
        return None, "no table under ## Register"
    cols = [_plain(c).lower() for c in _cells(lines[head])]

    def col(*names):
        return next((i for i, c in enumerate(cols) if c in names), -1)

    ix = {"id": col("id"), "sev": col("sev.", "sev", "severity"), "status": col("status"), "date": col("date"), "expires": col("expires")}
    missing = [k for k, i in ix.items() if i < 0]
    if missing:
        return None, f"the register's table has no {', '.join(missing)} column"
    rows = []
    i = head + 2
    while i < len(lines) and lines[i].strip().startswith("|"):
        c = _cells(lines[i])
        get = lambda k: _plain(c[ix[k]]) if ix[k] < len(c) else ""
        rows.append({"line": lines[i], "id": c[ix["id"]] if ix["id"] < len(c) else "?", "sev": get("sev"), "status": get("status"), "date": get("date"), "expires": get("expires")})
        i += 1
    return rows, None


def assess(text, today):
    """(blocking, unreadable): lists of (id, severity, why)."""
    rows, error = read_register(text)
    if error:
        return [], [("-", "?", error)]
    blocking, unreadable = [], []
    for r in rows:
        if r["line"].rstrip() in TEMPLATE_ROWS:
            continue
        f = lambda why: (r["id"], r["sev"], why)
        if r["sev"] not in SEVERITIES:
            unreadable.append(f(f'severity "{r["sev"]}" isn\'t one of {", ".join(SEVERITIES)}'))
            continue
        if is_date(r["date"]) and r["date"] > today:
            unreadable.append(f(f'its Date {r["date"]} is after today'))
            continue
        if r["sev"] not in ("Critical", "High"):
            continue
        if r["status"] not in STATUSES:
            unreadable.append(f(f'status "{r["status"]}" isn\'t one of {", ".join(STATUSES)}'))
            continue
        if not is_date(r["date"]):
            unreadable.append(f(f'its Date "{r["date"]}" isn\'t a date'))
            continue
        if r["status"] in ("Fixed", "Fixed (verified)"):
            continue
        if r["status"] != "Accepted":
            blocking.append(f(f'{r["status"]}: a {r["sev"]} must be fixed before Release'))
            continue
        if r["sev"] == "Critical":
            blocking.append(f("a Critical is never accepted (baseline rule 24)"))
            continue
        if not is_date(r["expires"]):
            unreadable.append(f(f'its Expires "{r["expires"]}" isn\'t a date'))
            continue
        if (datetime.date.fromisoformat(r["expires"]) - datetime.date.fromisoformat(r["date"])).days > 30:
            blocking.append(f(f'accepted for more than 30 days ({r["date"]} to {r["expires"]}; baseline rule 24)'))
        elif r["expires"] < today:
            blocking.append(f(f'its acceptance expired on {r["expires"]}: fix it or accept it again with a fresh reason'))
    return blocking, unreadable
