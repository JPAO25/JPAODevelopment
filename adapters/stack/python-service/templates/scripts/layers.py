"""The parts of the code and what each may use (playbook: ADR-0004 rule 6). config/architecture.json declares them;
tests/test_layers.py (guard:layers) checks the code and docs/architecture/overview.md against it. The analyzer guard
reads the same list of source files.

    {
      "roots": ["", "src"],                   folders an absolute import starts from (this is the default)
      "layers": [
        { "name": "Rules",                    the name docs/architecture/overview.md uses for this part
          "paths": ["src/service/logic.py"],  files or patterns: * within a folder, ** across folders
          "mayImport": [],                    other layers, by name; "playbook" is the files the playbook syncs
          "packages": ["time"],               outside packages by their top name; "stdlib" is the whole standard library
          "forbiddenNames": ["open"]          names its code may not use
        } ],
      "leftOut": [{ "path": "tools/gen.py", "reason": "why no layer holds it" }]
    }

Python is read from its syntax tree. An import whose target isn't a plain string fails, and so does a file that can't be
parsed. It may report too much, never too little. It keeps honest code tidy; it isn't a security boundary: a name
handed to another variable, or built at run time, isn't seen.
"""
import ast
import json
import os
import re
import subprocess
import sys

CONFIG, OVERVIEW = "config/architecture.json", "docs/architecture/overview.md"
CODE = re.compile(r"\.(?:[cm]?[jt]s|[jt]sx|pyw?)$")
TEST = re.compile(r"^tests/|(?:^|/)(?:test_[^/]*\.py|[^/]*\.(?:test|spec)\.[cm]?[jt]sx?)$")
SHEBANG = re.compile(r"^#!.*\b(?:node|deno|bun|python[\d.]*)\b")
NAME = re.compile(r"[^\W\d]\w*(?:\.[^\W\d]\w*)*\Z")
LOADERS = {"import_module", "__import__"}                                   # read when the target is a plain string
UNREADABLE = {"spec_from_file_location", "SourceFileLoader", "run_path", "run_module"}         # they load code no import names


def _read(root, f):
    with open(os.path.join(root, f), encoding="utf-8", errors="replace") as h:
        return h.read()


def all_files(root):
    """Every file git tracks (and new ones it doesn't ignore yet). Outside a git checkout: every file but the usual output."""
    try:
        out = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=root, capture_output=True, check=True).stdout
        return [f for f in out.decode("utf-8", "surrogateescape").split("\0") if f and os.path.isfile(os.path.join(root, f))]
    except (OSError, subprocess.CalledProcessError):
        found = []
        for d, dirs, files in os.walk(root):
            dirs[:] = [x for x in dirs if x not in (".git", "node_modules", "dist", ".playbook", "__pycache__")]
            found += [os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/") for f in files]
        return found


def code_files(root):
    """The project's own code: {"source", "tests", "synced"}. source is what a layer must hold."""
    rec = os.path.join(root, ".playbook.json")
    files = (json.loads(_read(root, ".playbook.json")).get("files") or {}) if os.path.exists(rec) else {}
    out = {"source": [], "tests": [], "synced": []}
    for f in sorted(set(all_files(root))):
        if f.startswith(".playbook/"):
            continue
        if not CODE.search(f) and not ("." not in os.path.basename(f) and SHEBANG.match(_read(root, f)[:200])):
            continue
        out["synced" if (files.get(f) or {}).get("mode") == "sync" else "tests" if TEST.search(f) else "source"].append(f)
    return out


def _glob(p):
    return re.compile("^" + re.escape(p).replace(r"\*\*", "\0").replace(r"\*", "[^/]*").replace("\0", ".*") + r"\Z")


def config_problems(c):
    out = []

    def bad(m):
        out.append(f"{CONFIG}: {m}")

    def strings(v):
        return isinstance(v, list) and all(isinstance(x, str) and x.strip() for x in v)
    if not isinstance(c, dict) or not isinstance(c.get("layers"), list) or not c["layers"]:
        return [f'{CONFIG}: needs "layers", a list with at least one']
    for k in c:
        if k not in ("layers", "leftOut", "roots"):
            bad(f'unknown key "{k}"')
    if "roots" in c and not (isinstance(c["roots"], list) and c["roots"] and all(isinstance(x, str) for x in c["roots"])):
        bad("roots is a list of folders")
    names = [x.get("name") if isinstance(x, dict) else None for x in c["layers"]]
    for i, layer in enumerate(c["layers"]):
        if not isinstance(layer, dict):
            bad(f"layers[{i}]: isn't an object")
            continue
        at = f"layers[{i}] ({layer.get('name', '?')})"
        for k in layer:
            if k not in ("name", "paths", "mayImport", "packages", "forbiddenNames"):
                bad(f'{at}: unknown key "{k}"')
        if not isinstance(layer.get("name"), str) or not layer["name"].strip() or layer["name"] == "playbook":
            bad(f'{at}: needs a name ("playbook" is taken)')
        if names.index(layer.get("name")) != i:
            bad(f"{at}: the name is used twice")
        if not strings(layer.get("paths")) or not layer["paths"]:
            bad(f"{at}: paths lists at least one file or pattern")
        for k in ("mayImport", "packages", "forbiddenNames"):
            if k in layer and not strings(layer[k]):
                bad(f"{at}: {k} is a list of names")
        for n in layer.get("forbiddenNames", []) if strings(layer.get("forbiddenNames", [])) else []:
            if not NAME.match(n):
                bad(f'{at}: forbiddenNames holds "{n}", which isn\'t a name such as open or os.environ')
        for m in layer.get("mayImport", []) if strings(layer.get("mayImport", [])) else []:
            if m != "playbook" and m not in names:
                bad(f'{at}: mayImport names "{m}", which isn\'t a layer')
    left = c.get("leftOut", [])
    if not isinstance(left, list):
        return out + [f"{CONFIG}: leftOut is a list"]
    for i, e in enumerate(left):
        e = e if isinstance(e, dict) else {}
        if not isinstance(e.get("path"), str) or not e["path"].strip():
            bad(f"leftOut[{i}]: needs a path")
        if not isinstance(e.get("reason"), str) or not e["reason"].strip():
            bad(f"leftOut[{i}] ({e.get('path', '?')}): needs a reason")
        for k in e:
            if k not in ("path", "reason"):
                bad(f'leftOut[{i}]: unknown key "{k}"')
    return out


def _dotted(node):
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    return ".".join([node.id, *reversed(parts)]) if isinstance(node, ast.Name) else None


def py_imports(tree):
    """What a module imports: [(kind, module, names, level, line)]. kind is "import", "from" or "unreadable"."""
    out, called = [], set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            out += [("import", a.name, (), 0, n.lineno) for a in n.names]
        elif isinstance(n, ast.ImportFrom):
            out.append(("from", n.module or "", tuple(a.name for a in n.names), n.level, n.lineno))
            if any(a.name in LOADERS | UNREADABLE and a.asname for a in n.names):
                out.append(("unreadable", None, (), 0, n.lineno))
        elif isinstance(n, ast.Call):
            name = n.func.attr if isinstance(n.func, ast.Attribute) else n.func.id if isinstance(n.func, ast.Name) else None
            if name in LOADERS:
                called.add(id(n.func))
                target = n.args[0] if n.args else None
                if isinstance(target, ast.Constant) and isinstance(target.value, str) and not target.value.startswith(".") and len(n.args) + len(n.keywords) == 1:
                    out.append(("import", target.value, (), 0, n.lineno))
                else:
                    out.append(("unreadable", None, (), 0, n.lineno))
    for n in ast.walk(tree):   # a loader handed around under another name, or one that loads a file by path
        name = n.attr if isinstance(n, ast.Attribute) else n.id if isinstance(n, ast.Name) else None
        if (name in LOADERS and id(n) not in called) or name in UNREADABLE:
            out.append(("unreadable", None, (), 0, n.lineno))
    return out


def py_names(tree, names):
    """Where a module uses one of the names, "open" or "os.environ": [(name, line)]. A property isn't a use. Importing a
    forbidden module is one, and so is an alias or a star import that could hide one."""
    out = []

    def within(module):   # the forbidden names this module is, or belongs to
        return [q for q in names if module == q or module.startswith(q + ".")]

    def hides(module):
        return [q for q in names if q.startswith(module + ".")]
    for n in ast.walk(tree):
        name = n.id if isinstance(n, ast.Name) else _dotted(n) if isinstance(n, ast.Attribute) else None
        if name in names:
            out.append((name, n.lineno))
        elif isinstance(n, ast.ImportFrom) and n.level == 0:
            out += [(q, n.lineno) for q in within(n.module)]
            for a in n.names:
                out += [(q, n.lineno) for q in (a.name, f"{n.module}.{a.name}") if q in names]
                out += [(q, n.lineno) for q in (hides(n.module) if a.name == "*" else hides(f"{n.module}.{a.name}"))]
        elif isinstance(n, ast.Import):
            out += [(q, n.lineno) for a in n.names for q in within(a.name) + (hides(a.name) if a.asname and a.asname != a.name else [])]
    return sorted(set(out), key=lambda x: x[1])


def _targets(kind, module, names, level, f, roots, is_file):
    """The files of this project an import reaches, or None when it's an outside package."""
    if level:
        base = os.path.dirname(f)
        for _ in range(level - 1):
            base = os.path.dirname(base)
        bases = [base]
    else:
        bases = [r.strip("/") for r in roots]
    found = []
    for b in bases:
        path = "/".join(x for x in [b, *module.split(".")] if x)
        here = [p for p in (f"{path}.py", f"{path}/__init__.py" if path else "__init__.py") if is_file(p)]
        subs = [p for n in names for p in (f"{path}/{n}.py".lstrip("/"), f"{path}/{n}/__init__.py".lstrip("/")) if is_file(p)] if kind == "from" else []
        if kind == "import":   # import a.b.c runs a/__init__.py and a/b/__init__.py too
            parts = module.split(".")
            here += [p for i in range(1, len(parts)) for p in ["/".join(x for x in [b, *parts[:i], "__init__.py"] if x)] if is_file(p)]
        # `from . import logic` reaches logic; the package's own __init__ counts only when a name isn't a module.
        found += subs if subs and len(subs) >= len(names) else subs + here
    if found or level:
        return sorted(set(found))
    return None


def layer_problems(root):
    """Every problem in the project at root, and how many files were read."""
    if not os.path.exists(os.path.join(root, CONFIG)):
        return [f"{CONFIG} is missing: declare the parts of the code (start it with node scripts/playbook-drift.mjs --playbook <dir> --seed {CONFIG})"], 0
    try:
        config = json.loads(_read(root, CONFIG))
    except ValueError as e:
        return [f"{CONFIG} can't be read: {e}"], 0
    problems = config_problems(config)
    if problems:
        return problems, 0
    files, layer_of = code_files(root), {}
    left = [_glob(e["path"]) for e in config.get("leftOut", [])]
    for f in files["source"]:
        held = [x for x in config["layers"] if any(_glob(p).match(f) for p in x["paths"])]
        out = any(g.match(f) for g in left)
        if len(held) == 1 and not out:
            layer_of[f] = held[0]
        elif not held and not out:
            problems.append(f"{f}: in no layer. Add it to one in {CONFIG}, or to leftOut with a reason")
        elif held:
            problems.append(f"{f}: in {' and '.join(x['name'] for x in held)}{' and leftOut' if out else ''}. A file is in exactly one")
    count, roots = 0, config.get("roots", ["", "src"])
    for f, layer in layer_of.items():
        if not re.search(r"\.pyw?$", f) and not re.search(r"python", _read(root, f).split("\n")[0]):
            problems.append(f"{f}: this stack's guard can't read JavaScript. Leave it out with a reason in {CONFIG}")
            continue
        try:
            with open(os.path.join(root, f), "rb") as h:
                tree = ast.parse(h.read(), f)
        except (SyntaxError, ValueError, RecursionError, MemoryError) as e:
            problems.append(f"{f}: can't be parsed: {e}")
            continue
        count += 1
        may, packages = layer.get("mayImport", []), layer.get("packages", [])
        for kind, module, names, level, line in py_imports(tree):
            at = f"{f}:{line}"
            if kind == "unreadable":
                problems.append(f"{at}: an import whose target can't be read. Write it as a plain import, or a plain string")
                continue
            hits = _targets(kind, module, names, level, f, roots, lambda p: os.path.isfile(os.path.join(root, p)))
            if hits is None:
                top = module.split(".")[0]
                if not (top in packages or module in packages or ("stdlib" in packages and top in sys.stdlib_module_names)):
                    problems.append(f"{at}: {layer['name']} may not import the outside package {top}")
                continue
            if not hits:
                problems.append(f"{at}: imports {'.' * level}{module}, which isn't a file here")
            for to in hits:
                other = layer_of.get(to)
                if other is None and to not in files["source"]:   # a built file git ignores can be held by a layer's paths
                    held = [x for x in config["layers"] if any(_glob(p).match(to) for p in x["paths"])]
                    other = held[0] if len(held) == 1 else None
                if to in files["synced"]:
                    if "playbook" not in may:
                        problems.append(f'{at}: {layer["name"]} may not import {to} (a playbook file: "playbook" isn\'t in its mayImport)')
                elif to in files["tests"]:
                    problems.append(f"{at}: imports {to}, a test")
                elif other is None:
                    problems.append(f"{at}: imports {to}, which is in no layer")
                elif other is not layer and other["name"] not in may:
                    problems.append(f"{at}: {layer['name']} may not import {other['name']} ({to})")
        problems += [f"{f}:{line}: {layer['name']} may not use {name}" for name, line in py_names(tree, set(layer.get("forbiddenNames", [])))]
    if not count:
        problems.append("no code file was read: a run that read nothing proves nothing")
    return problems + overview_problems(config, _read(root, OVERVIEW) if os.path.exists(os.path.join(root, OVERVIEW)) else None), count


def overview_problems(config, page):
    """The overview names every layer, in its text (a diagram's label alone isn't enough to say what the part is). A
    diagram that never closes runs to the end of the page."""
    if page is None:
        return [f"{OVERVIEW} is missing: it names every layer in {CONFIG}"]
    text = re.sub(r"<!--.*?(?:-->|\Z)", "", re.sub(r"^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*(`{3,}|~{3,}).*?(?:^[ \t>]*\1[`~]*[ \t]*\r?$|\Z)", "", page, flags=re.S | re.M), flags=re.S)
    return [f'{OVERVIEW} doesn\'t name the layer "{x["name"]}" ({CONFIG})' for x in config["layers"] if not re.search(r"(?<![\w-])" + re.escape(x["name"]) + r"(?![\w-])", text)]
