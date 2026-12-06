"""Docs guard (core/process/documentation-standard.md): links that lead somewhere, an index that lists every page,
paths in current docs that exist, Mermaid diagrams that start with a known type, and a CI page naming every workflow."""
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


class Docs(unittest.TestCase):
    def test_relative_links_lead_to_files_that_exist(self):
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

    def test_the_index_lists_every_page(self):
        index = open(os.path.join(ROOT, "docs/README.md")).read()
        missing = []
        for folder in C.INDEXED_DOC_FOLDERS:
            d = os.path.join(ROOT, "docs", folder)
            for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
                rel = f if not folder else f"{folder}/{f}"
                if f.endswith(".md") and rel != "README.md" and f"({rel})" not in index:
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
