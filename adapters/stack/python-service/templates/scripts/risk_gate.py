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
    """Split on unescaped pipes only, one edge pipe each side (GitHub renders "\|" as text)."""
    t = re.sub(r"^\|", "", line.strip())
    t = re.sub(r"(?<!\\)\|$", "", t)
    return [c.strip() for c in re.split(r"(?<!\\)\|", t)]


def _is_table(l):
    return re.match(r"\s*\|", l) is not None


DELIM = re.compile(r"\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*")


def read_register(text):
    """(rows, error). One "## Register" heading, one unbroken table after it, or it fails closed."""
    lines = re.split(r"\r?\n", text.lstrip("﻿"))
    heads = [i for i, l in enumerate(lines)
             if re.fullmatch(r"#{1,6}\s+Register\s*#*\s*", l, re.I)
             or (re.fullmatch(r"\s*Register\s*", l, re.I) and i + 1 < len(lines) and re.fullmatch(r"\s*(=+|-+)\s*", lines[i + 1]))]
    if not heads or not re.fullmatch(r"##\s+Register\s*", lines[heads[0]]):
        return None, 'no "## Register" section'
    if len(heads) > 1:
        return None, f'"Register" is a heading {len(heads)} times: keep one register'
    start = heads[0]
    end = next((i for i in range(start + 1, len(lines)) if re.match(r"#{1,2}\s", lines[i])), len(lines))
    section = lines[start + 1:end]
    head = next((i for i, l in enumerate(section) if _is_table(l)), -1)
    if head < 0:
        return None, "no table under ## Register"
    if head + 1 >= len(section) or not DELIM.fullmatch(section[head + 1]):
        return None, "the register's header isn't followed by its |---| row"
    last = head + 1
    while last + 1 < len(section) and _is_table(section[last + 1]):
        last += 1
    if any(_is_table(l) for l in section[last + 1:]):
        return None, "a table line after a break in the register (a blank line, a comment or a second table): keep one unbroken table"
    cols = [_plain(c).lower() for c in _cells(section[head])]
    dup = [c for i, c in enumerate(cols) if c and cols.index(c) != i]
    if dup:
        return None, f"the register's table has the column {dup[0]} twice"

    def col(*names):
        found = [c for c in cols if c in names]
        return cols.index(found[0]) if len(found) == 1 else -1

    ix = {"id": col("id"), "sev": col("sev.", "sev", "severity"), "status": col("status"), "date": col("date"), "expires": col("expires")}
    missing = [k for k, i in ix.items() if i < 0]
    if missing:
        return None, f"the register's table has no single {', '.join(missing)} column (a register from before v2.0 needs the Due and Expires columns)"
    rows = []
    for line in section[head + 2:last + 1]:
        c = _cells(line)
        get = lambda k: _plain(c[ix[k]]) if ix[k] < len(c) else ""
        row = {"line": line, "id": c[ix["id"]] if ix["id"] < len(c) else "?", "sev": get("sev"), "status": get("status"), "date": get("date"), "expires": get("expires")}
        if len(c) != len(cols):
            row["bad"] = f"it has {len(c)} cells, the header {len(cols)}"
        rows.append(row)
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
        if r.get("bad"):
            unreadable.append(f(r["bad"]))
            continue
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
            blocking.append(f(f'{r["status"]}: a {r["sev"]} must be fixed{" or accepted" if r["sev"] == "High" else ""} before Release'))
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


def acceptance_warnings(text, today, days=14):
    """guard:dated: accepted risks near or past their date, of any severity, and what can't be read. The same reading as
    the Node stacks'."""
    rows, error = read_register(text)
    if error:
        return [f"the risk register: {error}"]
    out = []
    for r in rows:
        if r["line"].rstrip() in TEMPLATE_ROWS:
            continue
        if r.get("bad"):
            out.append(f"risk register row {r['id']}: {r['bad']}")
            continue
        if r["status"] not in STATUSES:
            out.append(f"risk register row {r['id']}: status \"{r['status']}\" isn't one of {', '.join(STATUSES)}")
            continue
        if r["status"] != "Accepted":
            continue
        do = "fix it: a Critical is never accepted" if r["sev"] == "Critical" else "fix it, or the owner accepts it again with a fresh reason"
        what = f"accepted risk {r['id']} ({r['sev']}; {do}) expires"
        if not is_date(r["expires"]):
            out.append(f'{what}: "{r["expires"]}" isn\'t a date')
            continue
        left = (datetime.date.fromisoformat(r["expires"]) - datetime.date.fromisoformat(today)).days
        if left <= days:
            out.append(f"{what} on {r['expires']} ({f'{-left} days ago' if left < 0 else f'in {left} days'})")
    return out
