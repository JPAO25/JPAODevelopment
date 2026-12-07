"""guard:risk-register (ADR-0001 rule 9): this stack has no Release, so the check only warns, naming each row a
Release would stop on. The fixtures prove the reading fails closed, as the Node stacks' gate does."""
import datetime
import importlib.util
import os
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

    def test_guard_risk_register_passes_fixed_accepted_within_30_days_and_examples(self):
        self.assertFalse(stops(reg(row("R-1", "High", "Fixed", "2027-01-01"))))
        self.assertFalse(stops(reg(row("R-1", "High", "Accepted", "2027-01-01", "2027-01-31"))))
        self.assertFalse(stops(reg(row("R-1", "Medium", "Open", "2027-01-01"))))
        self.assertFalse(stops(reg(*rg.TEMPLATE_ROWS)))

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
