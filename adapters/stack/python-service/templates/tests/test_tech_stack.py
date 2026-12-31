"""guard:tech-stack (playbook: core/security/supply-chain.md; ADR-0004 rule 5). Every technology in
docs/architecture/tech-stack.md has a ring, a review date and an exit cost. An empty table, a missing cell, an unknown
ring or a date that can't be read fails; a date that has passed only warns. It waits for optIns.techStack."""
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from review_dates import review_date  # noqa: E402

PAGE = "docs/architecture/tech-stack.md"
COLUMNS = ["What it's for", "Licence", "Maintained by", "Decided in", "Ring", "Review by", "Exit cost"]
RINGS = ["Adopt", "Trial", "Hold"]


def hidden_rows(page):
    """What could hide a row from this guard, or from a reader: a comment that isn't on its own lines, never closes or
    holds a table row, and a table line that doesn't start with |, which the page still shows as a row."""
    out, lines, i = [], page.split("\n"), page.find("<!--")
    while i >= 0:
        end, at = page.find("-->", i + 4), f"{PAGE}:{page.count(chr(10), 0, i) + 1}"
        if page[page.rfind("\n", 0, i) + 1:i].strip():
            out.append(f'{at}: a comment starts on its own line, and "<!--" isn\'t written anywhere else')
        elif end < 0:
            out.append(f"{at}: a comment never closes, which hides the rest of the page")
        elif re.search(r"(?:^|\n)[ \t]*\|", page[i + 4:end]):
            out.append(f"{at}: a comment holds a table row. Delete the row instead")
        i = page.find("<!--", i + 4)
    for n, l in enumerate(lines):
        if re.match(r"\s*\|\s*Package\s*\|", l):
            for j in range(n + 1, len(lines)):
                if not lines[j].strip(" \t"):
                    break
                if not lines[j].strip().startswith("|"):
                    out.append(f"{PAGE}:{j + 1}: a line in the table doesn't start with |. Start it so, or leave an empty line after the table")
    return out


def tech_stack_problems(page, today=None):
    """Every table whose first column is Package: (problems, warnings)."""
    lines = page.replace("\r\n", "\n").split("\n")
    problems, warnings = hidden_rows("\n".join(lines)), []
    if problems:
        return problems, []
    starts = [i for i, l in enumerate(lines) if re.match(r"\s*\|\s*Package\s*\|", l)]
    if not starts:
        return [f"{PAGE}: no table whose first column is Package"], []
    for start in starts:
        p, w = table_problems(lines, start, today)
        problems, warnings = problems + p, warnings + w
    return problems, warnings


def table_problems(lines, start, today):

    def cells(line):
        return [c.strip() for c in re.split(r"(?<!\\)\|", re.sub(r"^\||\|$", "", line.strip()))]
    head = cells(lines[start])
    missing = [c for c in COLUMNS if c not in head]
    if missing:
        return [f"{PAGE}: the table has no column " + ", ".join(f'"{c}"' for c in missing)], []
    rows = []
    for l in lines[start + 1:]:
        if not l.strip().startswith("|"):
            break
        if not re.match(r"\s*\|[\s:|-]+$", l):
            rows.append(cells(l))
    if not rows:
        return [f"{PAGE}: the table is empty. List each package, platform and runtime the project depends on"], []
    problems, warnings = [], []
    for r in rows:
        r += [""] * (len(head) - len(r))
        name, at = r[0] or "a row with no name", {c: r[head.index(c)] for c in COLUMNS}
        if not r[0]:
            problems.append(f"{PAGE}: a row has no name")
        problems += [f'{PAGE}: {name} has no "{c}"' for c in COLUMNS if not at[c] or re.search(r"^(?:…|\?|-|—|TBD)$|\{\{", at[c])]
        if at["Ring"] and at["Ring"] not in RINGS:
            problems.append(f"{PAGE}: {name}: Ring is {', '.join(RINGS)}, not \"{at['Ring']}\"")
        if at["Review by"] and "{{" not in at["Review by"]:
            problem, warning = review_date(at["Review by"], today)
            problems += [f"{PAGE}: {name}: {problem}"] if problem else []
            warnings += [f"{name} ({PAGE}): {warning}"] if warning else []
    return problems, warnings


class TechStack(unittest.TestCase):
    def test_the_checker_catches_an_empty_table_a_missing_cell_an_unknown_ring_and_a_bad_date(self):
        head = "| Package | What it's for | Licence | Maintained by | Decided in | Ring | Review by | Exit cost |\n|---|---|---|---|---|---|---|---|\n"

        def row(**o):
            return "| " + " | ".join({"p": "x", "w": "w", "l": "MIT", "m": "m", "d": "ADR-0001", "ring": "Adopt", "by": "2027-12-01", "e": "a day", **o}.values()) + " |\n"

        def of(body):
            return tech_stack_problems(f"# Tech stack\n\n{body}\nAfter.\n", "2027-01-10")
        self.assertEqual(of(head + row()), ([], []))
        self.assertIn("is empty", of(head)[0][0])
        self.assertIn("no table", of("No table.")[0][0])
        self.assertIn("no column", of("| Package | Licence |\n|---|---|\n| x | MIT |\n")[0][0], "the table from before this guard")
        for k in ("w", "l", "m", "d", "ring", "by", "e"):
            self.assertEqual(len(of(head + row() + row(**{k: ""}))[0]), 1, k)
        self.assertEqual(len(of(head + row(e="…"))[0]), 1, "a placeholder isn't an answer")
        self.assertIn("Ring is Adopt, Trial, Hold", of(head + row(ring="Assess"))[0][0])
        self.assertIn("YYYY-MM-DD", of(head + row(by="soon"))[0][0])
        self.assertEqual(of(head + row(by="none: a public standard")), ([], []))
        problems, warnings = of(head + row(by="2027-01-01"))
        self.assertEqual(problems, [], "a passed date never fails")
        self.assertIn("passed", warnings[0])
        # Nothing on the page may hide a row that a reader still sees.
        bad = row(p="hidden", ring="Assess")
        for body, why in ((head + row(e="strip `<!--`") + bad, "its own line"),
                          (head + row(e="`<!--`") + bad + row(e="`-->`"), "its own line"),
                          (f"```\n<!--\n```\n\n{head}{bad}\n-->\n\n{head}{row()}", "holds a table row"),
                          (f"<!--\n{head}{row()}", "never closes"),
                          (f"<!-- {head}{row()} -->", "holds a table row"),
                          (head + row() + bad[2:], "doesn't start with |"),
                          (head + row() + "\u00a0\n" + bad, "doesn't start with |"),
                          (f"{head}{row()}\n{head}{bad}", "Ring is")):
            self.assertIn(why, "".join(of(body)[0][:1]), body)
        self.assertEqual(of(f"<!-- Ring: Adopt | Trial | Hold. -->\n\n{head}{row()}".replace("\n", "\r\n")), ([], []))

    def test_guard_tech_stack_every_technology_has_a_ring_a_review_date_and_an_exit_cost(self):
        p = os.path.join(ROOT, ".playbook.json")
        if not (os.path.exists(p) and (json.load(open(p)).get("optIns") or {}).get("techStack") is True):
            print("- guard:tech-stack is off: optIns.techStack isn't set")
            return
        self.assertTrue(os.path.exists(os.path.join(ROOT, PAGE)), f"{PAGE} is missing (start it with node scripts/playbook-drift.mjs --playbook <dir> --seed {PAGE})")
        problems, warnings = tech_stack_problems(open(os.path.join(ROOT, PAGE), encoding="utf-8").read())
        for w in warnings:
            print(f"- guard:tech-stack warning: {w}")
        self.assertEqual(problems, [])
