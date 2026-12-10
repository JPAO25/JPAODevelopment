"""guard:openapi (core/engineering/api-design.md, "One contract for every interface"). From optIns.openApi on,
docs/api/openapi.json describes every route src/service/app.py serves, and nothing else; each operation is tagged
external or internal, says who may call it, and lists a success and an error response. Internal routes are the ones
named in INTERNAL_ROUTES in tests/playbook_config.py. `node scripts/api-docs.mjs` renders the document locally."""
import json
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
        if not any(re.fullmatch(r"2\d\d", c) for c in codes):
            out.append(f"{at}: no success (2xx) response")
        if not any(re.fullmatch(r"[45]\d\d", c) or c == "default" for c in codes):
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
            if aud == ["internal"] and not any(req for req in sec):
                out.append(f"{at}: an internal operation must require a security scheme")
    outbound = spec.get("x-outbound")
    if outbound is not None and not isinstance(outbound, list):
        out.append("x-outbound is a list of { host, purpose, docs }")
    for i, o in enumerate(outbound if isinstance(outbound, list) else []):
        o = o if isinstance(o, dict) else {}
        if not re.fullmatch(r"[a-z0-9.-]+", str(o.get("host", ""))):
            out.append(f"x-outbound[{i}]: host is a bare host name")
        if not str(o.get("purpose", "")).strip():
            out.append(f"x-outbound[{i}] ({o.get('host')}): purpose is missing")
        if not str(o.get("docs", "")).startswith("https://"):
            out.append(f"x-outbound[{i}] ({o.get('host')}): docs is the https link to that API's own documentation")
    return out


def routes(app_source, internal=()):
    """[(method, path, audience)] from the app's `path == "..."` checks. A path checked without a method is a GET,
    unless method-specific checks for it exist (then the bare check is its 405 fallback)."""
    found = re.findall(r'path\s*==\s*"(/[^"]*)"(?:\s+and\s+method\s*==\s*"([A-Z]+)")?', app_source)
    with_method = {p for p, m in found if m}
    out = []
    for p, m in found:
        if not m and p in with_method:
            continue
        r = ((m or "GET").lower(), p, "internal" if p in internal else "external")
        if r not in out:
            out.append(r)
    return out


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
    return sorted({h.lower() for h in re.findall(r"https://([a-z0-9.-]+\.[a-z]{2,})", source or "", re.I)})


def internal_routes():
    sys.path.insert(0, os.path.join(ROOT, "tests"))
    try:
        import playbook_config
        return tuple(getattr(playbook_config, "INTERNAL_ROUTES", ()) or ())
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
        src = "".join(read(os.path.join("src", "service", f)) or "" for f in sorted(os.listdir(os.path.join(ROOT, "src", "service"))) if f.endswith(".py"))
        have = routes(read("src/service/app.py") or "", internal_routes())
        self.assertEqual(spec_problems(spec) + coverage_problems(spec, have, outbound_hosts(src)), [])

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
        src = 'if path == "/health":\nif path == "/api/items" and method == "GET":\nif path == "/api/items" and method == "POST":\nif path == "/api/items":\nif path == "/admin/purge" and method == "POST":\n'
        self.assertEqual(routes(src, ("/admin/purge",)), [("get", "/health", "external"), ("get", "/api/items", "external"), ("post", "/api/items", "external"), ("post", "/admin/purge", "internal")])


if __name__ == "__main__":
    unittest.main()
