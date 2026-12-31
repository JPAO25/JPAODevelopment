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
    r"""Split on unescaped pipes only, one edge pipe each side (GitHub renders "\|" as text)."""
    t = re.sub(r"^\|", "", line.strip())
    t = re.sub(r"(?<!\\)\|$", "", t)
    return [c.strip() for c in re.split(r"(?<!\\)\|", t)]


def _is_table(l):
    return re.match(r"\s*\|", l) is not None


DELIM = re.compile(r"\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*")
PIPE = re.compile(r"(?<!\\)\|")


# What ends a table with no blank line: a heading, a comment, a quote, a code block, a list or a rule.
NEW_BLOCK = re.compile(r"#{1,6}(?:[ \t]|$)|<!--|>|```|~~~|[-*+][ \t]|([-*_])[ \t]*(?:\1[ \t]*){2,}$")
# The marks a list or a quote puts before a line, and the start of HTML after them.
LEAD = re.compile(r"^(?:[ \t>]|[-*+][ \t]|[0-9]{1,9}[.)][ \t])+")
# A tag named as code in a cell is only text.
CODE = re.compile(r"(?<![`\\])`[^`|]+`(?!`)")
HTML = re.compile(r"<(?:[a-z][a-z0-9-]*(?:[\s/>]|$)|[/!?])", re.I)
HTML_TABLE = re.compile(r"</?(?:table|t[rhd]|thead|tbody|tfoot)(?:[\s/>]|$)", re.I)


def _section_end(lines, start):
    """Where the section that starts at line "start" ends: at the next "#" or "##" heading, as the page shows it. A "#" line
    inside a code block or a comment is none. -1 when that can't be told for sure."""
    fence, comment = "", False
    for i in range(start + 1, len(lines)):
        l = lines[i]
        if comment:
            comment = "-->" not in l
            continue
        if fence:
            f = re.fullmatch(r" {0,3}(`{3,}|~{3,})[ \t]*", l)
            if f and f[1][0] == fence[0] and len(f[1]) >= len(fence):
                fence = ""
            continue
        if re.match(r"#{1,2}(?:[ \t]|$)", l):
            return i
        f = re.match(r"`{3,}(?!.*`)|~{3,}", l)
        if f:
            fence = f[0]
            continue
        if l.startswith("<!--"):
            comment = "-->" not in l
            continue
        rest = LEAD.sub("", l)
        if re.match(r"`{3}|~{3}", rest) or HTML_TABLE.search(CODE.sub("", l) if _is_table(l) else l) or (HTML.match(rest) and not (rest.startswith("<!--") and rest.rstrip().endswith("-->"))):
            return -1
    return -1 if comment else len(lines)


def _read_table(text, title, thing, columns, hint=""):
    """(rows, error). One "## <title>" heading, one unbroken table after it, or it fails closed. columns: {key: [the names
    its header may have]}."""
    lines = re.split(r"\r\n?|\n", text.lstrip("\ufeff"))
    heads = [i for i, l in enumerate(lines)
             if re.fullmatch(rf" {{0,3}}#{{1,6}}[ \t]+{title}[ \t]*#*[ \t]*", l, re.I)
             or (re.fullmatch(rf"\s*{title}\s*", l, re.I) and i + 1 < len(lines) and re.fullmatch(r"\s*(=+|-+)\s*", lines[i + 1]))]
    if not heads or not re.fullmatch(rf"##[ \t]+{title}[ \t]*", lines[heads[0]]):
        return None, f'no "## {title}" section'
    if len(heads) > 1:
        return None, f'"{title}" is a heading {len(heads)} times: keep one {thing}'
    start = heads[0]
    end = _section_end(lines, start)
    if end < 0:
        return None, f"HTML, or a code block or comment that doesn't start its line, in the {thing}'s section: where the section ends can't be told. Move it out, or write it from the start of the line"
    section = lines[start + 1:end]
    head = next((i for i, l in enumerate(section) if _is_table(l)), -1)
    if head < 0:
        return None, f"no table under ## {title}"
    if head + 1 >= len(section) or not DELIM.fullmatch(section[head + 1]):
        return None, f"the {thing}'s header isn't followed by its |---| row"
    last = head + 1
    while last + 1 < len(section) and _is_table(section[last + 1]):
        last += 1
    if any(_is_table(l) for l in section[last + 1:]):
        return None, f"a table line after a break in the {thing} (a blank line, a comment or a second table): keep one unbroken table"
    # A row or a table needs no leading pipe, and a table can sit in a quote: GitHub shows them all, so none may hide here.
    after = next((i for i in range(last + 1, len(section)) if not section[i].strip(" \t")), len(section))
    if any(PIPE.search(l) or not NEW_BLOCK.match(l) for l in section[last + 1:after]):
        return None, f"a row of the {thing} has no leading |: give every row one, and leave a blank line before any text"
    if any(i != head + 1 and (":" in l or PIPE.search(l) or i and PIPE.search(section[i - 1])) and DELIM.fullmatch(LEAD.sub("", l)) for i, l in enumerate(section)):
        return None, f"a second table in the {thing}: keep one unbroken table"
    cols = [_plain(c).lower() for c in _cells(section[head])]
    dup = [c for i, c in enumerate(cols) if c and cols.index(c) != i]
    if dup:
        return None, f"the {thing}'s table has the column {dup[0]} twice"
    ix = {}
    for k, names in columns.items():
        found = [c for c in cols if c in names]
        ix[k] = cols.index(found[0]) if len(found) == 1 else -1
    missing = [k for k, i in ix.items() if i < 0]
    if missing:
        return None, f"the {thing}'s table has no single {', '.join(missing)} column{hint}"
    rows = []
    for line in section[head + 2:last + 1]:
        c = _cells(line)
        row = {"line": line, **{k: _plain(c[i]) if i < len(c) else "?" if k == "id" else "" for k, i in ix.items()}}
        if len(c) != len(cols):
            row["bad"] = f"it has {len(c)} cells, the header {len(cols)}"
        rows.append(row)
    return rows, None


def read_register(text):
    """(rows, error): the risk register's rows."""
    return _read_table(text, "Register", "register", {"id": ["id"], "sev": ["sev.", "sev", "severity"], "status": ["status"], "date": ["date"], "expires": ["expires"]},
                       " (a register from before v2.0 needs the Due and Expires columns)")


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
        out += _near(what, r["expires"], today, days)
    return out


def _near(what, expires, today, days):
    left = (datetime.date.fromisoformat(expires) - datetime.date.fromisoformat(today)).days
    return [f"{what} on {expires} ({f'{-left} days ago' if left < 0 else f'in {left} days'})"] if left <= days else []


FLAGS_FILE = "docs/flags.md"


def toggle_warnings(text, today, days=14):
    """guard:dated: release toggles near or past their date, or with no owner or date, from docs/flags.md (the playbook's
    configuration standard, rule 8). The file has one table under "## Toggles". The same reading as the Node stacks'."""
    rows, error = _read_table(text, "Toggles", "list of toggles", {"toggle": ["toggle"], "owner": ["owner"], "expires": ["expires"]})
    if error:
        return [f"{FLAGS_FILE}: {error}"]
    out = []
    for r in rows:
        what = f"the release toggle {r['toggle'] or 'with no name'}"
        if r.get("bad"):
            out.append(f"{what}: {r['bad']}")
        elif not any(c.isalnum() for c in r["owner"]):
            out.append(f"{what}: it has no owner")
        elif not is_date(r["expires"]):
            out.append(f"{what}: its expiry \"{r['expires']}\" isn't a date (owner: {r['owner']})")
        else:
            out += _near(f"{what} (owner: {r['owner']}; remove it, or the owner approves a new date) expires", r["expires"], today, days)
    return out
