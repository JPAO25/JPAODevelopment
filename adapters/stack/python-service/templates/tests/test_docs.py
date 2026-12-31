"""Docs guard (core/process/documentation-standard.md): links that lead somewhere, an index that lists every page,
paths in current docs that exist, Mermaid diagrams that start with a known type, a CI page naming every workflow, and
every accepted ADR's rules traced to acceptance criteria (core/process/decisions-and-reviews.md)."""
import json
import os
import re
import unittest

from tests import playbook_config as C

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {".git", "node_modules", ".playbook", "__pycache__"}


def md_files():
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in SKIP]
        for f in files:
            if f.endswith(".md"):
                yield os.path.join(d, f)


def without_code(text):
    return re.sub(r"```.*?```", "", text, flags=re.S)


# A Rejected ADR decides nothing, so it traces nothing; a Deprecated one was built, says when, and keeps its trace.
LATER = re.compile(r"^(Accepted|Implemented|Verified|Complete|Deprecated)")
BUILT = re.compile(r"^(Implemented|Verified|Complete|Deprecated)")
# An Implemented ADR may wait for the check by hand, which is what makes it Verified. Nothing else may be missing.
HAND_ONLY = "Partial (only the check by hand is left)"


def section(md, name):
    m = re.search(r"^##\s+(?:\d+\.\s+)?" + name + r"\b.*$", md, flags=re.M)
    if not m:
        return None
    rest = md[m.end():]
    end = re.search(r"^## ", rest, flags=re.M)
    return rest[:end.start()] if end else rest


def adr_numbers(text):
    return {int(n) for n in re.findall(r"ADR-(\d+)", text)}


def trace_problems(adrs, reqs, start):
    """adrs, reqs: [(file, text)]. start: the first ADR number that must trace (None: only ADRs with a table)."""
    problems, by_id, listed = [], {}, {}
    for f, t in reqs:
        m = re.search(r"REQ-\d+", f)
        if m:
            st = re.search(r"\*\*Status:\*\*\s*(\w+)(.*)", t)   # the first status line is the one that counts
            by_id[m.group(0)] = (f, t, st.group(1) if st else "", adr_numbers(t), bool(st) and (st.group(1) + st.group(2)).startswith(HAND_ONLY))
    for f, t in adrs:
        m = re.match(r"# ADR-(\d+)", t)
        if not m:
            continue
        num = int(m.group(1))
        st = re.search(r"\*\*Status:\*\*\s*([^·\n]*)", t)
        status = st.group(1).strip() if st else ""
        table = section(t, "Requirements")
        if status.startswith(("Superseded", "Rejected")) or (table is None and not (start is not None and num >= start)):
            continue
        # "Deprecated" with no built date: a mistake in an ADR from the newer template ("Revisit when"), the project's own word in an older one.
        undated = status.startswith("Deprecated") and not re.match(r"Deprecated \(built \d{4}-\d{2}-\d{2}", status)
        ours = bool(re.search(r"^\*\*Revisit when:\*\*", t, re.M))
        if undated and ours:
            problems.append(f'{f} (ADR-{num}): Deprecated is for a decision that was built: write "Deprecated (built YYYY-MM-DD; …)", or Superseded or Rejected')
        later, where = bool(LATER.match(status)) and not (undated and not ours), f"{f} (ADR-{num})"
        if table is None:
            if later:
                problems.append(f"{where}: no Requirements section mapping its rules to acceptance criteria")
            continue
        rows = [l for l in table.split("\n") if l.startswith("|") and not re.match(r"^\|\s*:?-", l)][1:]
        covered, here = set(), set()
        for row in rows:
            cells = [c.strip() for c in row.split("|")[1:-1]] + ["", "", ""]
            rule, req, acs = cells[0], cells[1], cells[2]
            ids = re.findall(r"REQ-\d+", req)
            if not ids and not re.match(r"^No requirement:\s*\S", req):
                if later and "…" not in req:
                    problems.append(f'{where}: rule(s) "{rule}" name no requirement and no reason')
                continue
            covered |= {int(n) for n in re.findall(r"\d+", rule)}
            for i in ids:
                here.add(i)
                if i not in by_id:
                    problems.append(f"{where}: {i} has no file in docs/requirements/")
                    continue
                rf, _, rs, back, hand_only = by_id[i]
                if num not in back:
                    problems.append(f"{rf}: doesn't name ADR-{num} back in its Trace")
                if BUILT.match(status) and rs not in ("Done", "Cancelled") and not (status.startswith(("Implemented", "Deprecated")) and hand_only):
                    problems.append(f"{where} is {status.split()[0]} but {i} is {rs or 'unset'}")
            for ac in re.findall(r"\b(?:AC|SEC|QAS)-\d+\b", acs):
                if ids and not any(i in by_id and re.search(r"\|\s*" + ac + r"\s*\|", by_id[i][1]) for i in ids):
                    problems.append(f"{where}: {ac} isn't a criterion of {', '.join(ids)}")
        if later:
            for n in re.findall(r"^(\d+)\.\s", without_code(section(t, "Decision") or ""), flags=re.M):
                if int(n) not in covered:
                    problems.append(f"{where}: rule {n} of the Decision has no row in the Requirements table")
            listed[num] = here
    for i, (rf, rt, _, _, _) in by_id.items():
        row = re.search(r"^\|\s*Decision\s*\|.*$", rt, flags=re.M)
        for n in adr_numbers(row.group(0) if row else ""):
            if n in listed and i not in listed[n]:
                problems.append(f"{rf}: traces to ADR-{n}, whose Requirements table doesn't list {i}")
    return problems


def _adr(status, rows):
    return ("docs/adr/0002-x.md", f"# ADR-0002: x\n\n**Status:** {status}\n\n## 2. Decision\n\n1. **A.** x\n2. **B.** y\n\n"
            f"## 11. Requirements\n\n| Rule (§2) | Requirement | Acceptance criteria | Notes |\n|---|---|---|---|\n{rows}\n\n## 12. Reviews\n")


def _req(status, ref="ADR-0002"):
    return ("docs/requirements/REQ-001-x.md", f"# REQ-001: x\n\n**Status:** {status}\n\n| ID | Criterion | Proof | Evidence |\n|---|---|---|---|\n"
            f"| AC-1 | x | t | — |\n\n| Kind | Link |\n|---|---|\n| Decision | {ref}, rule 1 |\n")


class Docs(unittest.TestCase):
    def test_the_trace_checker_catches_bad_traces(self):
        ok = "| 1 | REQ-001 | AC-1 | |\n| 2 | No requirement: enforced by `tests/test_x.py` | — | |"
        acc = "Accepted (2027-01-01)"
        self.assertEqual(trace_problems([_adr(acc, ok)], [_req("Open")], 2), [])
        self.assertEqual(len(trace_problems([_adr(acc, "| 1 | REQ-001 | AC-1 | |")], [_req("Open")], 2)), 1, "rule 2 uncovered")
        self.assertEqual(len(trace_problems([_adr(acc, ok)], [_req("Open", "ADR-0009")], 2)), 1, "no link back")
        self.assertEqual(len(trace_problems([_adr(acc, "| 1 | REQ-001 | AC-7 | |\n| 2 | No requirement: x | — | |")], [_req("Open")], 2)), 1)
        self.assertEqual(len(trace_problems([_adr("Implemented (merged 2027-02-01)", ok)], [_req("Partial")], 2)), 1, "built before Done")
        self.assertEqual(trace_problems([_adr("Implemented (merged 2027-02-01)", ok)], [_req("Partial (only the check by hand is left)")], 2), [], "Implemented may wait for the check by hand")
        self.assertEqual(len(trace_problems([_adr("Verified (checked by hand 2027-02-01)", ok)], [_req("Partial (only the check by hand is left)")], 2)), 1, "Verified may not")
        quoted = _req("Open")
        quoted = (quoted[0], quoted[1] + "\n**Status:** Partial (only the check by hand is left)\n")
        self.assertEqual(len(trace_problems([_adr("Implemented (merged 2027-02-01)", ok)], [quoted], 2)), 1, "only the first status line counts")
        self.assertEqual(len(trace_problems([("docs/adr/0003-y.md", "# ADR-0003: y\n\n**Status:** Accepted\n\n## 2. Decision\n\n1. x\n")], [], 2)), 1)
        self.assertEqual(trace_problems([("docs/adr/0001-b.md", "# ADR-0001: b\n\n**Status:** Accepted\n\n## Decision\n\n1. x\n")], [], 2), [])
        self.assertEqual(trace_problems([_adr("Proposed", "| 1 | REQ-… | AC-1 | |")], [], 2), [])
        name, text = _req("Open")
        scenario = (name, text.replace("| AC-1 | x | t | — |", "| AC-1 | x | t | — |\n| QAS-01 | 100 callers at once: 95% answered in 300 ms | t | — |"))

        def qas(i):
            return _adr(acc, f"| 1 | REQ-001 | AC-1, {i} | |\n| 2 | No requirement: x | — | |")
        self.assertEqual(trace_problems([qas("QAS-01")], [scenario], 2), [], "a quality scenario is a criterion")
        self.assertEqual(len(trace_problems([qas("QAS-02")], [scenario], 2)), 1, "one that doesn't exist fails")
        self.assertEqual(trace_problems([("docs/adr/0003-y.md", "# ADR-0003: y\n\n**Status:** Rejected (2027-01-01: too costly)\n\n## 2. Decision\n\n1. x\n")], [], 2), [], "a rejected one needs no trace")
        self.assertEqual(trace_problems([_adr("Deprecated (built 2027-02-01; use ADR-0009)", ok)], [_req("Done")], 2), [], "a deprecated one that was built")
        self.assertEqual(len(trace_problems([_adr("Deprecated (built 2027-02-01; use ADR-0009)", ok)], [_req("Open")], 2)), 1, "with an unmet requirement")
        f, text = _adr("Deprecated (2027-02-01)", ok)
        self.assertEqual(len(trace_problems([(f, text.replace("\n\n**Status:**", "\n\n**Revisit when:** x\n**Status:**"))], [_req("Done")], 2)), 1, "never built")
        self.assertEqual(trace_problems([("docs/adr/0002-x.md", "# ADR-0002: x\n\n**Status:** Deprecated by ADR-0009\n")], [], 2), [], "one from before this template keeps its own wording")
        extra = ("docs/requirements/REQ-002-y.md", "# REQ-002: y\n\n**Status:** Open\n\n| Kind | Link |\n|---|---|\n| Decision | ADR-0002, rule 2 |\n")
        self.assertEqual(len(trace_problems([_adr(acc, ok)], [_req("Open"), extra], 2)), 1, "a requirement the ADR doesn't list")

    def test_guard_adr_trace_every_accepted_adr_traces_to_criteria(self):
        def load(folder, keep):
            d = os.path.join(ROOT, folder)
            return [(f"{folder}/{f}", open(os.path.join(d, f)).read()) for f in sorted(os.listdir(d)) if keep(f)] if os.path.isdir(d) else []
        adrs = load("docs/adr", lambda f: f.endswith(".md"))
        reqs = load("docs/requirements", lambda f: re.match(r"REQ-\d+.*\.md$", f))
        self.assertEqual(trace_problems(adrs, reqs, getattr(C, "ADR_TRACE_FROM", None)), [], "map each rule to a requirement's criteria, or say why not")

    def test_guard_docs_relative_links_lead_to_files_that_exist(self):
        bad = []
        for f in md_files():
            if "/docs/templates/" in f:
                continue
            for u in re.findall(r"\]\(([^)\s]+)\)", without_code(open(f).read())):
                if re.match(r"(https?|mailto|#)", u):
                    continue
                if not os.path.exists(os.path.normpath(os.path.join(os.path.dirname(f), u.split("#")[0]))):
                    bad.append(f"{os.path.relpath(f, ROOT)} → {u}")
        self.assertEqual(bad, [])

    def test_guard_docs_the_index_lists_every_page(self):
        index = open(os.path.join(ROOT, "docs/README.md")).read()
        # A page the playbook syncs may arrive with an upgrade before the project's own index (a seed file) lists it.
        rec = os.path.join(ROOT, ".playbook.json")
        synced = {d for d, f in (json.load(open(rec)).get("files") or {}).items() if f.get("mode") == "sync"} if os.path.exists(rec) else set()
        missing = []
        for folder in C.INDEXED_DOC_FOLDERS:
            d = os.path.join(ROOT, "docs", folder)
            for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
                rel = f if not folder else f"{folder}/{f}"
                if f.endswith(".md") and rel != "README.md" and f"({rel})" not in index and f"docs/{rel}" not in synced:
                    missing.append(rel)
        self.assertEqual(missing, [], "link these from docs/README.md")

    def test_paths_named_in_current_docs_exist(self):
        files = []
        for p in C.CURRENT_DOCS:
            a = os.path.join(ROOT, p)
            files += [os.path.join(a, x) for x in os.listdir(a) if x.endswith(".md")] if os.path.isdir(a) else ([a] if os.path.exists(a) else [])
        rx = re.compile(r"`((?:" + "|".join(re.escape(x) for x in C.PATH_PREFIXES) + r")/[\w./-]+)`")
        missing = [f"{os.path.relpath(f, ROOT)}: {p}" for f in files for p in rx.findall(open(f).read()) if "<" not in p and not os.path.exists(os.path.join(ROOT, p.rstrip("/")))]
        self.assertEqual(missing, [])

    def test_diagrams_start_with_a_known_type(self):
        blocks = [b for f in md_files() for b in re.findall(r"```mermaid\n(.*?)```", open(f).read(), flags=re.S)]
        self.assertGreaterEqual(len(blocks), C.MIN_DIAGRAMS)
        for b in blocks:
            self.assertRegex(b.strip().split()[0], r"^(flowchart|graph|sequenceDiagram|erDiagram|stateDiagram(-v2)?|classDiagram|gantt|timeline|mindmap)$")

    def test_the_ci_page_names_every_workflow(self):
        d = os.path.join(ROOT, ".github/workflows")
        if not os.path.isdir(d):
            self.skipTest("no workflows")
        page = open(os.path.join(ROOT, C.CI_PAGE)).read()
        self.assertEqual([f for f in os.listdir(d) if f not in page], [], f"describe these workflows in {C.CI_PAGE}")
