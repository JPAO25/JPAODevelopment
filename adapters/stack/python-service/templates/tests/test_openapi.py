"""guard:openapi (core/engineering/api-design.md, "One contract for every interface"). From optIns.openApi on,
docs/api/openapi.json describes every route src/service/app.py serves, and nothing else; each operation is tagged
external or internal, says who may call it, and lists a success and an error response. Internal routes are the ones
named in INTERNAL_ROUTES in tests/playbook_config.py.

Routes are read from the app's syntax tree: comparisons of `path` and `method` with a string, in either order,
`path in ("/a", "/b")` and `method in ("PUT", "PATCH")`, joined by and/or. Anything else done with `path` (startswith,
a regex, a different name) fails the guard with its line, so a route is never missed in silence: write it as one of
those, or keep the route table elsewhere and have this test read it. Outside hosts are the https hosts in the code's
strings (comments and docstrings aside), plus OUTBOUND_HOSTS for names the code builds at run time.
`node scripts/api-docs.mjs` renders the document locally."""
import ast
import json
import shutil
import subprocess
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC = os.path.join(ROOT, "docs", "api", "openapi.json")
AUDIENCES = ("external", "internal")
METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")


def read(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as f:
        return f.read()


def operations(spec):
    return [(m, path, item[m]) for path, item in (spec.get("paths") or {}).items() if isinstance(item, dict) for m in METHODS if isinstance(item.get(m), dict)]


def spec_problems(spec):
    out = []
    if not isinstance(spec, dict):
        return ["docs/api/openapi.json isn't a JSON object"]
    if not re.fullmatch(r"3\.1\.\d+", str(spec.get("openapi"))):
        out.append(f'openapi is "{spec.get("openapi")}": write "3.1.0" (OpenAPI 3.1)')
    for k in ("title", "version"):
        if not str((spec.get("info") or {}).get(k, "")).strip():
            out.append(f"info.{k} is missing")
    for a in AUDIENCES:
        if not any(isinstance(t, dict) and t.get("name") == a and str(t.get("description", "")).strip() for t in spec.get("tags") or []):
            out.append(f'tags needs "{a}", with a description of who may call it')
    schemes = set(((spec.get("components") or {}).get("securitySchemes") or {}).keys())
    ids = {}
    for m, path, op in operations(spec):
        at = f"{m.upper()} {path}"
        oid = op.get("operationId")
        if not isinstance(oid, str) or not re.fullmatch(r"[A-Za-z]\w*", oid):
            out.append(f"{at}: operationId is missing or isn't a plain name")
        elif oid in ids:
            out.append(f"{at}: operationId {oid} is also {ids[oid]}")
        else:
            ids[oid] = at
        if not str(op.get("summary", "")).strip():
            out.append(f"{at}: summary is missing")
        aud = [t for t in op.get("tags") or [] if t in AUDIENCES]
        if len(aud) != 1:
            out.append(f"{at}: tag it exactly one of external or internal")
        codes = [str(c) for c in (op.get("responses") or {})]
        if not any(re.fullmatch(r"2(\d\d|XX)", c) for c in codes):
            out.append(f"{at}: no success (2xx) response")
        if not any(re.fullmatch(r"[45](\d\d|XX)", c) or c == "default" for c in codes):
            out.append(f"{at}: no error response: errors are part of the contract")
        sec = op.get("security", spec.get("security"))
        if sec is None:
            out.append(f"{at}: say who may call it: a security requirement, or security: [] for an open external operation")
        elif not isinstance(sec, list):
            out.append(f"{at}: security is a list")
        else:
            for req in sec:
                for name in (req or {}):
                    if name not in schemes:
                        out.append(f"{at}: security names {name}, which components.securitySchemes doesn't define")
            # An empty requirement ({}) means "no credential", so one of them leaves the whole operation open.
            if aud == ["internal"] and not (sec and all(req for req in sec)):
                out.append(f"{at}: an internal operation must require a security scheme in every requirement ({{}} means anyone)")
    outbound = spec.get("x-outbound")
    if outbound is not None and not isinstance(outbound, list):
        out.append("x-outbound is a list of { host, purpose, docs }")
    seen = set()
    for i, o in enumerate(outbound if isinstance(outbound, list) else []):
        o = o if isinstance(o, dict) else {}
        if not re.fullmatch(r"(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+", str(o.get("host", ""))):
            out.append(f"x-outbound[{i}]: host is a bare host name (a leading *. for its subdomains)")
        elif o["host"] in seen:
            out.append(f"x-outbound[{i}]: {o['host']} is listed twice")
        else:
            seen.add(o["host"])
        if not str(o.get("purpose", "")).strip():
            out.append(f"x-outbound[{i}] ({o.get('host')}): purpose is missing")
        if not str(o.get("docs", "")).startswith("https://"):
            out.append(f"x-outbound[{i}] ({o.get('host')}): docs is the https link to that API's own documentation")
    return out


class Unreadable(Exception):
    pass


def _strings(node):
    """The set of strings a comparison's other side holds: "x", or ("x", "y") as a tuple, list or set."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return {node.value}
    if isinstance(node, (ast.Tuple, ast.List, ast.Set)) and node.elts and all(isinstance(e, ast.Constant) and isinstance(e.value, str) for e in node.elts):
        return {e.value for e in node.elts}
    return None


def _names(node):
    return {n.id for n in ast.walk(node) if isinstance(n, ast.Name)} & {"path", "method"}


def _conditions(test):
    """[(paths or None, methods or None)]: the alternatives an if-test allows. Raises Unreadable for a use of path or
    method this reader can't turn into routes."""
    if isinstance(test, ast.BoolOp) and isinstance(test.op, ast.Or):
        return [c for v in test.values for c in _conditions(v)]
    parts = test.values if isinstance(test, ast.BoolOp) else [test]
    paths = methods = None
    for part in parts:
        if not _names(part):
            continue
        if isinstance(part, ast.BoolOp):
            alts = _conditions(part)
            if len(alts) != 1:
                raise Unreadable(part)
            p, m = alts[0]
        elif isinstance(part, ast.Compare) and len(part.ops) == 1:
            left, op, right = part.left, part.ops[0], part.comparators[0]
            if isinstance(right, ast.Name) and isinstance(op, ast.Eq):
                left, right = right, left
            if not (isinstance(left, ast.Name) and left.id in ("path", "method") and isinstance(op, (ast.Eq, ast.In))):
                raise Unreadable(part)
            vals = _strings(right)
            if vals is None or (isinstance(op, ast.Eq) and len(vals) != 1) or (isinstance(op, ast.In) and isinstance(right, ast.Constant)):
                raise Unreadable(part)
            p, m = (vals, None) if left.id == "path" else (None, vals)
        else:
            raise Unreadable(part)
        if p is not None:
            paths = p if paths is None else paths & p
        if m is not None:
            methods = m if methods is None else methods & m
    return [(paths, methods)]


def read_routes(app_source, internal=()):
    """([(method, path, audience)], [problems]) from the app's if-tests. A path checked without a method is a GET,
    unless method-specific checks exist for it (then the bare check is its 405 fallback)."""
    found, problems = [], []
    for node in ast.walk(ast.parse(app_source or "")):
        if not isinstance(node, (ast.If, ast.IfExp, ast.While)):
            continue
        try:
            for paths, methods in _conditions(node.test):
                for p in sorted(paths or ()):
                    found += [(p, m.upper()) for m in sorted(methods)] if methods else [(p, None)]
        except Unreadable as e:
            problems.append(f"src/service/app.py line {e.args[0].lineno}: the guard can't read this route check ({ast.unparse(e.args[0])}): compare path and method with strings")
    with_method = {p for p, m in found if m}
    out = []
    for p, m in found:
        if not m and p in with_method:
            continue
        r = ((m or "GET").lower(), p, "internal" if p in internal else "external")
        if r not in out:
            out.append(r)
    paths = {p for _, p, _ in out}
    problems += [f"INTERNAL_ROUTES names {p}, which src/service/app.py doesn't serve" for p in internal if p not in paths]
    return out, problems


def routes(app_source, internal=()):
    return read_routes(app_source, internal)[0]


def coverage_problems(spec, have, hosts=()):
    out = []
    documented = {(m, p): next((t for t in op.get("tags") or [] if t in AUDIENCES), None) for m, p, op in operations(spec)}
    for m, p, aud in have:
        if (m, p) not in documented:
            out.append(f"{m.upper()} {p} isn't in docs/api/openapi.json (an {aud} interface)")
        elif aud and documented[(m, p)] != aud:
            out.append(f"{m.upper()} {p} is tagged {documented[(m, p)]}, and the code makes it {aud}")
    served = {(m, p) for m, p, _ in have}
    for k in documented:
        if k not in served:
            out.append(f"{k[0].upper()} {k[1]} is in docs/api/openapi.json, and the code has no such interface (remove it, or build it)")
    listed = {o.get("host") for o in spec.get("x-outbound") or [] if isinstance(o, dict)}
    out += [f"the code calls {h}, which x-outbound doesn't list" for h in hosts if h not in listed]
    out += [f"x-outbound lists {h}, which the code doesn't call" for h in listed if h not in hosts]
    return out


def outbound_hosts(source):
    """The https hosts in the code's strings: comments aren't in the tree, and docstrings are left out."""
    tree = ast.parse(source or "")
    docs = {id(n.body[0].value) for n in ast.walk(tree) if isinstance(n, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
            and n.body and isinstance(n.body[0], ast.Expr) and isinstance(n.body[0].value, ast.Constant)}
    text = " ".join(n.value for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in docs)
    return sorted({h.lower() for h in re.findall(r"https://([a-z0-9.-]+\.[a-z]{2,})", text, re.I)})


def config(name):
    sys.path.insert(0, os.path.join(ROOT, "tests"))
    try:
        import playbook_config
        return tuple(getattr(playbook_config, name, ()) or ())
    except ImportError:
        return ()
    finally:
        sys.path.pop(0)


class OpenApi(unittest.TestCase):
    def test_guard_openapi_the_document_matches_the_routes(self):
        rec = json.loads(read(".playbook.json") or "{}")
        if (rec.get("optIns") or {}).get("openApi") is not True:
            self.skipTest("optIns.openApi isn't set in .playbook.json")
        self.assertTrue(os.path.exists(SPEC), "docs/api/openapi.json is missing: start it from the playbook's template")
        with open(SPEC, encoding="utf-8") as f:
            spec = json.load(f)
        hosts = {h.lower() for h in config("OUTBOUND_HOSTS")}
        for d, _, files in os.walk(os.path.join(ROOT, "src")):
            for f in sorted(files):
                if f.endswith(".py"):
                    with open(os.path.join(d, f), encoding="utf-8") as fh:
                        hosts |= set(outbound_hosts(fh.read()))
        have, unread = read_routes(read("src/service/app.py") or "", config("INTERNAL_ROUTES"))
        self.assertEqual(unread + spec_problems(spec) + coverage_problems(spec, have, sorted(hosts)), [])

    def base(self):
        return {"openapi": "3.1.0", "info": {"title": "x", "version": "1"},
                "tags": [{"name": "external", "description": "anyone"}, {"name": "internal", "description": "us"}],
                "components": {"securitySchemes": {"svc": {"type": "http", "scheme": "bearer"}}},
                "paths": {"/health": {"get": {"operationId": "health", "summary": "up", "tags": ["external"], "security": [], "responses": {"200": {}, "500": {}}}},
                          "/admin/purge": {"post": {"operationId": "purge", "summary": "purge", "tags": ["internal"], "security": [{"svc": []}], "responses": {"200": {}, "401": {}}}}}}

    def test_guard_openapi_the_documents_own_rules(self):
        self.assertEqual(spec_problems(self.base()), [])
        def bad(f, why):
            s = self.base(); f(s); self.assertTrue(spec_problems(s), why)
        bad(lambda s: s.update(openapi="3.0.3"), "not 3.1")
        bad(lambda s: s["paths"]["/health"]["get"].update(tags=[]), "no audience")
        bad(lambda s: s["paths"]["/health"]["get"].update(responses={"200": {}}), "no error response")
        bad(lambda s: s["paths"]["/admin/purge"]["post"].update(security=[]), "an open internal operation")
        bad(lambda s: s["paths"]["/admin/purge"]["post"].update(operationId="health"), "a duplicate operationId")
        bad(lambda s: s["paths"]["/health"]["get"].pop("security"), "no security said")

    def test_guard_openapi_missing_stale_and_mistagged_routes_fail(self):
        have = [("get", "/health", "external"), ("post", "/admin/purge", "internal")]
        self.assertEqual(coverage_problems(self.base(), have), [])
        self.assertTrue(coverage_problems(self.base(), have + [("get", "/api/new", "external")]), "a route the document lacks")
        self.assertTrue(coverage_problems(self.base(), have[:1]), "an operation the code doesn't have")
        self.assertTrue(coverage_problems(self.base(), [("get", "/health", "internal"), have[1]]), "mis-tagged")
        self.assertTrue(coverage_problems(self.base(), have, ["api.example.org"]), "an outbound host not listed")

    def test_guard_openapi_routes_are_read_from_the_app(self):
        src = "".join(f"if {t}:\n    pass\n" for t in ('path == "/health"', 'path == "/api/items" and method == "GET"', 'path == "/api/items" and method == "POST"', 'path == "/api/items"', 'path == "/admin/purge" and method == "POST"'))
        self.assertEqual(routes(src, ("/admin/purge",)), [("get", "/health", "external"), ("get", "/api/items", "external"), ("post", "/api/items", "external"), ("post", "/admin/purge", "internal")])

    def test_guard_openapi_route_forms_the_review_found(self):
        src = """
def app(path, method):
    # if path == "/old":
    if method == "POST" and path == '/admin/purge':
        pass
    elif "/v2/items" == path and method in ("PUT", "PATCH"):
        pass
    if path in ("/a", "/b"):
        pass
"""
        have, problems = read_routes(src, ("/admin/purge",))
        self.assertEqual(problems, [])
        self.assertEqual(sorted(have), [("get", "/a", "external"), ("get", "/b", "external"), ("patch", "/v2/items", "external"), ("post", "/admin/purge", "internal"), ("put", "/v2/items", "external")])
        for bad in ('if path.startswith("/admin/"):\n    pass\n', 'if re.match("/x", path):\n    pass\n', 'if path != "/x":\n    pass\n'):
            self.assertTrue(read_routes(bad)[1], f"silently skipped: {bad!r}")
        self.assertEqual(read_routes('if path == "/x":\n    pass\n', ("/typo",))[1], ["INTERNAL_ROUTES names /typo, which src/service/app.py doesn't serve"])

    def test_guard_openapi_hosts_in_code_not_comments_or_docstrings(self):
        src = '''"""See https://docs.example.com/guide."""
URL = "https://api.example.org/v1"  # https://nope.example.com
def f(host):
    """https://doc.example.net"""
    return f"https://{host}/x"
'''
        self.assertEqual(outbound_hosts(src), ["api.example.org"])

    def test_guard_openapi_review_rules(self):
        s = self.base(); s["paths"]["/admin/purge"]["post"]["security"] = [{}, {"svc": []}]
        self.assertTrue(spec_problems(s), "{} lets anyone call an internal operation")
        s = self.base(); s["x-outbound"] = [{"host": "a.example.org", "purpose": "x", "docs": "https://x"}] * 2
        self.assertTrue(spec_problems(s), "a host listed twice")
        s = self.base(); s["x-outbound"] = [{"host": "*.example.org", "purpose": "x", "docs": "https://x"}]
        s["paths"]["/health"]["get"]["responses"] = {"2XX": {}, "4XX": {}}
        self.assertEqual(spec_problems(s), [], "a wildcard host and range codes are fine")

    @unittest.skipUnless(shutil.which("node"), "node isn't installed")
    def test_guard_openapi_local_page_answers_only_this_machine(self):
        js = ("const m = await import(process.argv[1]);"
              "console.log(JSON.stringify([m.hostAllowed('127.0.0.1:8088', 8088), m.hostAllowed('evil.example:8088', 8088),"
              "m.tryOrigins({servers: [{url: 'http://127.0.0.1:8000'}, {url: 'https://p.example', 'x-production': true}]})]))")
        out = subprocess.run(["node", "--input-type=module", "-e", js, "file://" + os.path.join(ROOT, "scripts", "api-docs.mjs")], capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(out), [True, False, ["http://127.0.0.1:8000"]])


if __name__ == "__main__":
    unittest.main()
