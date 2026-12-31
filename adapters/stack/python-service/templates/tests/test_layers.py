"""guard:layers (playbook: core/engineering/coding-and-naming.md; ADR-0004 rule 6). Every code file is in exactly one
layer of config/architecture.json, no layer imports or uses what it may not, and docs/architecture/overview.md names
every layer. The rules are in scripts/layers.py. It waits for optIns.layers."""
import ast
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from layers import code_files, config_problems, layer_problems, py_imports, py_names  # noqa: E402


def kinds(text):
    return [k if k == "unreadable" else m for k, m, _, _, _ in py_imports(ast.parse(text))]


def project(files=None, overview="The Rules and the Web layer.", **config):
    """A small project in a scratch folder: two layers, a test and an overview, changed by files and config."""
    every = {
        "config/architecture.json": json.dumps({"layers": [
            {"name": "Rules", "paths": ["src/app/rules.py"], "packages": ["time"], "forbiddenNames": ["open", "os.environ"]},
            {"name": "Web", "paths": ["src/app/__init__.py", "src/app/web/**"], "mayImport": ["Rules"], "packages": ["stdlib"]}], **config}),
        "docs/architecture/overview.md": overview, "src/app/__init__.py": "", "src/app/rules.py": "import time\n",
        "src/app/web/__init__.py": "", "src/app/web/main.py": "import json\nfrom ..rules import x\nfrom app import rules\nimport app.rules\n",
        "tests/test_a.py": "import app\n", "scripts/synced.py": "", ".playbook.json": json.dumps({"files": {"scripts/synced.py": {"mode": "sync"}}}), **(files or {})}
    with tempfile.TemporaryDirectory() as d:
        for f, text in every.items():
            if text is not None:
                os.makedirs(os.path.dirname(os.path.join(d, f)) or d, exist_ok=True)
                with open(os.path.join(d, f), "w") as h:
                    h.write(text)
        return layer_problems(d)


class Layers(unittest.TestCase):
    def one(self, found, pattern, why=None):
        self.assertEqual(len(found[0]), 1, (why, found[0]))
        self.assertRegex(found[0][0], pattern, why)

    def test_the_import_reader_finds_every_import(self):
        self.assertEqual(kinds("import a.b, c\nfrom d import e\ndef f():\n    import g\n"), ["a.b", "c", "d", "g"])
        self.assertEqual(kinds("import importlib\nimportlib.import_module('x')\n__import__('y')"), ["importlib", "x", "y"])
        self.assertEqual(kinds("s = 'import a'  # import b"), [])
        for s in ("__import__(name)", "importlib.import_module('a' + b)", "importlib.import_module('.x', 'a')", "f = __import__", "f = importlib.import_module",
                  "from importlib import import_module as f", "importlib.util.spec_from_file_location('a', p)", "runpy.run_path(p)"):
            self.assertIn("unreadable", kinds(s), s)

    def test_the_name_reader_finds_a_forbidden_name(self):
        names = {"open", "os.environ"}
        for s in ("open('x')", "f = open", "os.environ['A']", "from os import environ", "from io import open", "import os as o\no.environ", "from os import *"):
            self.assertTrue(py_names(ast.parse(s), names), s)
        for s in ("from subprocess import run", "import subprocess as sp", "import subprocess", "from subprocess.x import y"):
            self.assertTrue(py_names(ast.parse(s), {"subprocess"}), s)
        for s in ("import os", "import os as os", "from os import path", "import opener", "x.open()", "'open'", "os.path", "class A:\n    def open(self):\n        pass"):
            self.assertEqual(py_names(ast.parse(s), names), [], s)

    def test_every_code_file_is_in_exactly_one_layer_or_left_out_with_a_reason(self):
        self.assertEqual(project(), ([], 4))
        self.one(project({"src/new.py": ""}), r"src/new\.py: in no layer")
        for e in ("js", "mjs", "cjs", "jsx", "ts", "mts", "cts", "tsx", "pyw"):
            self.one(project({f"src/new.{e}": ""}), "in no layer", e)
        self.one(project({"bin/run": "#!/usr/bin/env python3\n"}), r"bin/run: in no layer", "a script with no extension")
        self.assertEqual(project({"src/new.py": ""}, leftOut=[{"path": "src/new.py", "reason": "generated"}])[0], [])
        self.one(project(leftOut=[{"path": "src/new.py", "reason": ""}]), "needs a reason")
        self.one(project({"src/app/web/main.py": ""}, layers=[{"name": "Rules", "paths": ["src/**"], "packages": ["stdlib"]}, {"name": "Web", "paths": ["src/app/rules.py"]}]), r"rules\.py: in Rules and Web")
        self.one(project({"src/app/web/a.js": ""}), "can't read JavaScript")
        self.one(project({"src/app/web/a.py": "def ("}), "can't be parsed")
        self.one(project({"src/app/web/a.py": "x = " + "(" * 5000 + "1" + ")" * 5000}), "can't be parsed")
        self.one(project({"config/architecture.json": None}), "is missing")
        self.one(project({"config/architecture.json": "{"}), "can't be read")
        self.assertTrue(any("proves nothing" in p for p in project({f: None for f in ("src/app/__init__.py", "src/app/rules.py", "src/app/web/__init__.py", "src/app/web/main.py")})[0]))
        for n in ("open ", "open(", "a..b", "1a"):
            self.assertEqual(len(config_problems({"layers": [{"name": "A", "paths": ["a"], "forbiddenNames": [n]}]})), 1, n)
        self.assertEqual(len(config_problems({"layers": [{"name": "A", "paths": [], "mayimport": []}, {"name": "A", "paths": ["a"], "mayImport": ["B"]}], "other": 1})), 5)

    def test_a_layer_imports_only_what_its_row_allows(self):
        for text, pattern in (("from .web import main", r"rules\.py:1: Rules may not import Web"), ("from app.web.main import x", "Rules may not import Web"),
                              ("import json", "outside package json"), ("__import__('left')", "outside package left"), ("__import__(n)", "can't be read"),
                              ("from .gone import x", "isn't a file here"), ("\nx = open('a')", r"rules\.py:2: Rules may not use open")):
            found = project({"src/app/rules.py": text})[0]
            self.assertTrue(found and all(__import__("re").search(pattern, p) or "may not import Web" in p for p in found), (text, found))
        self.one(project({"src/app/web/main.py": "import scripts.synced"}), "a playbook file")
        self.one(project({"src/app/web/main.py": "import tests.test_a"}), "a test")
        self.one(project({"src/app/web/main.py": "import app.gen", "src/app/gen.py": ""}, leftOut=[{"path": "src/app/gen.py", "reason": "generated"}]), "in no layer")

    def test_the_overview_names_every_layer_outside_its_diagrams(self):
        self.one(project(overview="The Rules.\n\n```mermaid\nflowchart LR\n a[Web]\n```\n"), 'doesn\'t name the layer "Web"')
        self.one(project(overview="The Rules.\n\n```mermaid\nflowchart LR\n a[Web]\n"), 'doesn\'t name the layer "Web"', "never closes")
        self.one(project(overview="The Rules.\n\n> ```mermaid\n> flowchart LR\n> a[Web]\n> ```\n"), 'doesn\'t name the layer "Web"', "in a quote")
        self.one(project(overview="The Rules.\n\n- ```mermaid\n  flowchart LR\n  a[Web]\n  ```\n"), 'doesn\'t name the layer "Web"', "in a list")
        self.assertEqual(project(overview="1. ```sh\n   run\n   ```\n\nThe Rules and the Web layer.")[0], [], "text after a list's code block")
        self.one(project(overview="The Rules. <!-- <!-- a --> <!-- the Web"), 'doesn\'t name the layer "Web"')
        self.one(project({"docs/architecture/overview.md": None}), r"overview\.md is missing")

    def test_guard_layers_every_code_file_is_in_one_layer_and_the_overview_names_each(self):
        p = os.path.join(ROOT, ".playbook.json")
        if not (os.path.exists(p) and (json.load(open(p)).get("optIns") or {}).get("layers") is True):
            print("- guard:layers is off: optIns.layers isn't set")
            return
        problems, count = layer_problems(ROOT)
        print(f"- guard:layers read {count} of {len(code_files(ROOT)['source'])} code file(s)")
        self.assertEqual(problems, [])
