"""Engineering guard (core/engineering/): names, logging in service code, configuration parity, the debt register."""
import datetime
import json
import os
import re
import unittest

from tests import playbook_config as C

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def walk(folder):
    for d, dirs, files in os.walk(os.path.join(ROOT, folder)):
        dirs[:] = [x for x in dirs if not x.startswith(".") and x != "__pycache__"]
        for f in files:
            yield os.path.relpath(os.path.join(d, f), ROOT)


def good_name(name):
    """Python modules: lowercase words joined by underscores. Everything else: by hyphens (an ID prefix is fine)."""
    if name.endswith(".py"):
        return bool(re.fullmatch(r"[a-z][a-z0-9_]*\.py", name))
    return bool(re.fullmatch(r"([A-Z]+-\d+-)?[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+)+", name) or re.fullmatch(r"\d{4}-[a-z0-9-]+\.md", name))


def debt_problems(md, today=None):
    today = today or datetime.date.today().isoformat()
    out = []
    for line in md.split("\n"):
        if not re.match(r"^\|\s*TD-\d+\s*\|", line):
            continue
        cells = [c.strip() for c in line.split("|")[1:-1]]
        if len(cells) < 6:
            out.append(f"{cells[0]}: needs six columns")
            continue
        if not cells[4]:
            out.append(f"{cells[0]}: no owner")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", cells[5]):
            out.append(f"{cells[0]}: review by is a date, YYYY-MM-DD")
        elif cells[5] < today:
            out.append(f"{cells[0]}: review was due {cells[5]}")
    return out


class Engineering(unittest.TestCase):
    def test_guard_names_file_names(self):
        bad = [p for folder in C.NAME_FOLDERS for p in walk(folder) if not (good_name(os.path.basename(p)) or os.path.basename(p) in C.NAME_ALLOW)]
        self.assertEqual(bad, [], "rename these, or add the name to NAME_ALLOW with a reason")

    def test_guard_console_service_code_logs_instead_of_printing(self):
        bad = [p for folder in C.SERVICE_CODE for p in walk(folder) if p.endswith(".py") and re.search(r"(^|[^\w.])print\(", open(os.path.join(ROOT, p)).read())]
        self.assertEqual(bad, [], "use the logging module (core/engineering/logging.md)")

    def test_guard_config_parity_every_environment_has_the_same_keys(self):
        p = os.path.join(ROOT, C.ENVIRONMENTS)
        if not os.path.exists(p):
            self.skipTest("no environments file")
        envs = json.load(open(p))
        self.assertEqual(len({tuple(sorted(v)) for v in envs.values()}), 1, f"environments differ in their keys: { {k: sorted(v) for k, v in envs.items()} }")

    def test_guard_debt_register_rows(self):
        p = os.path.join(ROOT, C.TECH_DEBT)
        if os.path.exists(p):
            self.assertEqual(debt_problems(open(p).read()), [])

    def test_the_checkers_themselves(self):
        self.assertTrue(good_name("app.py") and good_name("validate-data.json") and good_name("REQ-012-date-search.md"))
        self.assertFalse(good_name("MyApp.py") or good_name("my_file.json") or good_name("Notes.md"))
        self.assertEqual(debt_problems("| TD-1 | a | b | c | owner | 2999-01-01 |"), [])
        self.assertEqual(len(debt_problems("| TD-2 | a | b | c | owner | 2000-01-01 |")), 1)
