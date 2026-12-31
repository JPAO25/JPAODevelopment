"""guard:risk-register (ADR-0001 rule 9): this stack has no Release, so the check only warns, naming each row a
Release would stop on. The fixtures prove the reading fails closed, as the Node stacks' gate does."""
import datetime
import importlib.util
import json
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location("risk_gate", os.path.join(ROOT, "scripts", "risk_gate.py"))
rg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rg)

TODAY = "2027-01-10"
HEAD = "## Register\n\n| ID | Risk | OWASP (with edition) | Sev. | Status | Due | Closed by | Date | Expires | Residual / notes |\n|---|---|---|---|---|---|---|---|---|---|\n"


def row(i, sev, status, date, expires="—"):
    return f"| {i} | r | A01:2025 | {sev} | **{status}** | — | — | {date} | {expires} | n |"


def reg(*rows):
    return HEAD + "\n".join(rows) + "\n"


def stops(text):
    b, u = rg.assess(text, TODAY)
    return bool(b or u)


class RiskRegister(unittest.TestCase):
    def test_guard_risk_register_this_projects_register_as_warnings(self):
        p = os.path.join(ROOT, "docs", "security", "risk-register.md")
        if not os.path.exists(p):
            print("- guard:risk-register warning: docs/security/risk-register.md is missing")
            return
        b, u = rg.assess(open(p, encoding="utf-8").read(), datetime.date.today().isoformat())
        for i, sev, why in u + b:
            print(f"- guard:risk-register warning: {i} ({sev}): {why}")

    def test_guard_dated_an_accepted_risk_warns_near_and_past_its_date(self):
        w = lambda *rows: rg.acceptance_warnings(reg(*rows), TODAY)
        self.assertEqual(w(row("R-1", "High", "Accepted", "2027-01-01", "2027-01-31")), [])
        self.assertIn("expires on 2027-01-24 (in 14 days)", w(row("R-1", "High", "Accepted", "2027-01-01", "2027-01-24"))[0])
        self.assertIn("expires on 2027-01-09 (1 days ago)", w(row("R-1", "High", "Accepted", "2026-12-10", "2027-01-09"))[0])
        self.assertIn("R-1 (Medium; ", w(row("R-1", "Medium", "Accepted", "2026-10-01", "2026-12-30"))[0])
        self.assertIn("\"soon\" isn't a date", w(row("R-1", "Low", "Accepted", "2026-10-01", "soon"))[0])
        self.assertEqual(w(row("R-1", "High", "Fixed", "2026-01-01", "2026-01-31"), *rg.TEMPLATE_ROWS), [])
        self.assertIn("a Critical is never accepted", w(row("R-1", "Critical", "Accepted", "2027-01-01", "2027-01-09"))[0])
        self.assertIn("row R-1: it has 5 cells", w("| R-1 | a | b | High | **Accepted** |")[0])
        self.assertIn("isn't one of", w(row("R-1", "Medium", "Accepted (owner)", "2026-10-01", "2026-12-30"))[0])
        self.assertIn('no "## Register" section', rg.acceptance_warnings("# none", TODAY)[0])
        p = os.path.join(ROOT, "docs", "security", "risk-register.md")
        if os.path.exists(p):
            for x in rg.acceptance_warnings(open(p, encoding="utf-8").read(), datetime.date.today().isoformat()):
                print(f"- guard:dated warning: {x}")

    def test_guard_dated_with_flags_on_a_release_toggle_warns_and_names_its_owner(self):
        def w(*rows):
            table = "\n".join("| " + " | ".join(r) + " |" for r in rows)
            return rg.toggle_warnings(f"## Toggles\n\n| Toggle | What it holds back | Owner | Expires |\n|---|---|---|---|\n{table}\n", TODAY)
        self.assertEqual([w(), w(("a", "x", "Ana", "2027-01-25"))], [[], []], "none, and 15 days before")
        self.assertRegex(w(("a", "x", "Ana", "2027-01-24"))[0], r"the release toggle a \(owner: Ana; .* expires on 2027-01-24 \(in 14 days\)")
        self.assertIn("(1 days ago)", w(("a", "x", "Ana", "2027-01-09"))[0])
        self.assertIn("toggle a: it has no owner", w(("a", "x", "—", "2027-02-24"))[0])
        self.assertIn("toggle a: its expiry \"\" isn't a date (owner: Ana)", w(("a", "x", "Ana", ""))[0])
        self.assertIn("it has 2 cells", w(("a", "Ana"))[0])
        self.assertIn('docs/flags.md: no "## Toggles" section', rg.toggle_warnings("# none", TODAY)[0])
        p, f = os.path.join(ROOT, ".playbook.json"), os.path.join(ROOT, rg.FLAGS_FILE)
        if os.path.exists(p) and os.path.exists(f):
            with open(p, encoding="utf-8") as r, open(f, encoding="utf-8") as t:
                if (json.load(r).get("optIns") or {}).get("flags") is True:
                    for x in rg.toggle_warnings(t.read(), datetime.date.today().isoformat()):
                        print(f"- guard:dated warning: {x}")

    def test_guard_risk_register_passes_fixed_accepted_within_30_days_and_examples(self):
        self.assertFalse(stops(reg(row("R-1", "High", "Fixed", "2027-01-01"))))
        self.assertFalse(stops(reg(row("R-1", "High", "Accepted", "2027-01-01", "2027-01-31"))))
        self.assertFalse(stops(reg(row("R-1", "Medium", "Open", "2027-01-01"))))
        self.assertFalse(stops(reg(*rg.TEMPLATE_ROWS)))

    def test_guard_risk_register_a_row_or_table_with_no_leading_pipe_never_hides(self):
        low, crit = reg(row("R-1", "Low", "Open", "2027-01-01")), row("R-9", "Critical", "Open", "2027-01-01")
        bare = "\n".join(re.sub(r"^\|\s*", "", l) for l in (HEAD.replace("## Register\n\n", "") + crit).split("\n")) + "\n"
        self.assertTrue(stops(reg(row("R-1", "Low", "Open", "2027-01-01"), crit[2:])), "a row")
        self.assertTrue(stops(reg(row("R-1", "Low", "Open", "2027-01-01"), "more", crit[2:])), "and one after a row with no pipe at all")
        self.assertTrue(stops(low + "\n" + bare), "a second table")
        self.assertTrue(stops("## Register\n\n" + bare + "\n" + low.replace("## Register\n\n", "")), "and one before the register")
        self.assertTrue(stops(low + "\n" + re.sub("-{3,}", "-", bare)), "one with single hyphens")
        self.assertTrue(stops(low + "\n" + re.sub("(?m)^", "> ", bare)), "one in a quote")
        self.assertTrue(stops(low + "\n```\n# a comment\n```\n\n" + bare), "one after a code block that holds a # line")
        self.assertTrue(stops(low + "\u00a0\n" + crit[2:] + "\n"), "a row after a line that only looks blank")
        self.assertTrue(stops(low + "R-2 Critical Open\n"), "a row that is one cell of text")
        self.assertFalse(stops(re.sub("-{3,}", "--", low)), "two hyphens are enough")
        # A "#" line that's no heading doesn't end the section, and what can't be told fails.
        for no in ("<!--\n# old\n-->", "``` js\n``` js\n# x\n```", "```a`b\n\n```\n# x\n```", "#\u00a0x", "```\u2028`\n\n```\n# x\n```", "<pre>\n# x\n</pre>", "- a\n  ```\n\n```\n# x\n```", "<!-- never closed"):
            self.assertTrue(stops(f"{low}\n{no}\n\n" + re.sub("(?m)^|$", "|", bare) + "\n"), no)
        self.assertTrue(stops(f"{low}\n# Other\n\n ## Register\n\n{bare}"), "a second Register heading, one space in")
        self.assertFalse(stops(low.replace("| r |", "| in `<td>` |")), "a row that names a tag as code")
        for one in ("[R-9](x) Critical Open", "`R-9` Critical Open"):
            self.assertTrue(stops(f"{low.rstrip()}\n{one}\n"), one)
        for t in ("<table><tr><td>Critical</td></tr></table>", "> | R-9 Critical Open |\n> :-", "x\n:-\nR-9 Critical Open"):
            self.assertTrue(stops(f"{low}\n{t}\n"), t)
        for fine in ("<!-- a note -->", "<!--\n# old\n-->", "```sh\n# x\n```", "- a list\n- `<b>` in it", "> a quote"):
            self.assertFalse(stops(f"{low}\n{fine}\n"), fine)
        self.assertFalse(stops(low + "\nA note: `a|b` is fine after a blank line.\n\n---\n"))

    def test_guard_risk_register_blocks_and_fails_closed(self):
        for text in [
            reg(row("R-1", "High", "Verify", "2027-01-01")),
            reg(row("R-1", "High", "Accepted", "2026-12-01", "2026-12-31")),
            reg(row("R-1", "High", "Accepted", "2027-01-01", "2028-02-05")),
            reg(row("R-1", "Critical", "Accepted", "2027-01-01", "2027-01-05")),
            reg("| R-1 | r | A01 | High | Fixd |"),
            reg(row("R-1", "Hihg", "Fixed", "2027-01-01")),
            reg(row("R-1", "High", "Accepted", "2099-01-01", "2099-01-20")),
            reg(next(r for r in rg.TEMPLATE_ROWS if " High " in r).replace("Fixed", "Open")),
            "# no register\n",
            reg("| R-1 | a \\| Low | A01 | High | **Open** | — | — | 2027-01-01 | — | n |"),
            reg(row("R-1", "Low", "Open", "2027-01-01")) + "\n" + row("R-9", "Critical", "Open", "2027-01-01") + "\n",
            reg(row("R-1", "Low", "Open", "2027-01-01"), "<!-- note -->", row("R-9", "Critical", "Open", "2027-01-01")),
            reg(row("R-1", "Low", "Open", "2027-01-01")) + "\n" + reg(row("R-9", "Critical", "Open", "2027-01-01")),
            "\n".join(l for l in HEAD.split("\n") if not l.startswith("|---")) + row("R-9", "Critical", "Open", "2027-01-01") + "\n",
            reg(row("R-1", "Low", "Fixed", "2027-01-01")).replace("\n", "\r\n") + row("R-9", "Critical", "Open", "2027-01-01") + "\r\n",
        ]:
            self.assertTrue(stops(text), text[-80:])


if __name__ == "__main__":
    unittest.main()
