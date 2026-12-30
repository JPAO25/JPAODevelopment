"""Review dates of decisions and technologies (playbook: ADR-0004 rules 4 and 5). A date that has passed, or comes within
14 days, warns and never fails anything; one that can't be read, or "none" with no reason, fails the check.
Used by tests/test_playbook.py (guard:dated) and tests/test_tech_stack.py (guard:tech-stack). To list what's due:

    python3 scripts/review_dates.py
"""
import datetime
import os
import re

WARN_DAYS = 14


def review_date(text, today=None):
    """One "Review by" value: (problem or None, warning or None)."""
    v, today = text.strip(), datetime.date.fromisoformat(today) if today else datetime.date.today()
    if re.match(r"none\b", v, re.I):
        return (None, None) if re.match(r"none\s*[:(,]\s*[^\s).]", v, re.I) and "{{" not in v else ('Review by "none" needs its reason: "none: <why it never needs one>"', None)
    try:
        if not re.match(r"\d{4}-\d{2}-\d{2}(?![\w-])", v):
            raise ValueError
        d = datetime.date.fromisoformat(v[:10])
    except ValueError:
        return f'Review by is a date, YYYY-MM-DD, or "none: <reason>", not "{v[:40]}"', None
    left = (d - today).days
    if left < 0:
        return None, f"its review date, {d}, has passed: review it, then set the next one"
    return None, f"its review is due on {d}, in {left} days" if left <= WARN_DAYS else None


def adr_reviews(adrs, today=None):
    """ADRs in force: accepted or built, and not yet replaced. adrs: [(file, text)]. Returns (problems, warnings). One
    with no "Review by" line is from before the template had it; so is one with no "Revisit when", whose own wording for the date only warns."""
    problems, warnings = [], []
    for f, t in adrs:
        status, by = re.search(r"^\*\*Status:\*\*\s*(.*)$", t, re.M), re.search(r"^\*\*Review by:\*\*(.*)$", t, re.M)
        if not by or not status or not re.match(r"Accepted|Implemented|Verified|Complete|Deprecated", status.group(1)):
            continue
        problem, warning = review_date(by.group(1), today)
        if problem:
            (problems if re.search(r"^\*\*Revisit when:\*\*", t, re.M) else warnings).append(f"{f}: {problem}")
        warnings += [f"{f}: {warning}"] if warning else []
    return problems, warnings


def read_adrs(root):
    d = os.path.join(root, "docs/adr")
    return [(f"docs/adr/{f}", open(os.path.join(d, f), encoding="utf-8").read()) for f in sorted(os.listdir(d)) if re.match(r"\d.*\.md$", f)] if os.path.isdir(d) else []


if __name__ == "__main__":
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    lines = [x for part in adr_reviews(read_adrs(ROOT)) for x in part]
    page = os.path.join(ROOT, "docs/architecture/tech-stack.md")
    rows = [[c.strip() for c in l.strip().strip("|").split("|")] for l in open(page, encoding="utf-8") if l.strip().startswith("|")] if os.path.exists(page) else []
    if rows and "Review by" in rows[0]:
        at = rows[0].index("Review by")
        lines += [f"{r[0]}: {x}" for r in rows[2:] for x in review_date(r[at] if at < len(r) else "") if x]
    print("\n".join(f"- {x}" for x in lines) or "No decision or technology is due for review.")
