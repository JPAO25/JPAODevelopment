"""Every example in docs/api/openapi.json is there, and is true (playbook: core/engineering/api-design.md; ADR-0004
rule 7). tests/test_contract_examples.py (guard:contract-examples) runs it.

Each request body and each response that has content needs an example: `example`, `examples`, or the schema's own
`examples`. One with no body (a 204) needs none, and neither does a file (an image, a zip). A parameter's or a header's
example is optional. Every example that is there is checked against its own schema.

The checker knows the schema words below and fails on any other, so it never passes over a rule it can't read. Use
made-up data: an example never holds a real person's.
"""
import datetime
import fractions
import json
import re
import urllib.parse

SPEC = "docs/api/openapi.json"
METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")
# Words that only describe. discriminator only helps a reader pick: oneOf or anyOf does the checking.
NOTES = {"title", "description", "default", "example", "examples", "deprecated", "readOnly", "writeOnly", "$comment", "externalDocs", "xml", "discriminator"}
# A body with a type like the first needs no example; one like the second always does; any other does once it has a schema.
FILE = re.compile(r"(?:(?:image|audio|video|font)/(?!.*[+]xml)|application/(?:octet-stream|pdf|msword|zip|epub\+zip|gzip|wasm|x-(?:tar|gzip|zip-compressed|7z-compressed|bzip2?)|vnd\.(?:ms-|openxmlformats-|oasis\.opendocument\.)[^+]*)\s*(?:;|\Z))", re.I)
READABLE = re.compile(r"\Atext/|[/*]\*|[/+.-](?:json5?|jsonl|xml|ya?ml|toml|csv|sql|graphql|javascript|ndjson|x-www-form-urlencoded|form-data)\b", re.I)


def _number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _whole(v):
    return _number(v) and v == v and abs(v) != float("inf") and v == int(v)


def _date(v):
    try:
        return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", v, re.A)) and bool(datetime.date.fromisoformat(v))
    except ValueError:
        return False


TYPES = {"null": lambda v: v is None, "boolean": lambda v: isinstance(v, bool), "object": lambda v: isinstance(v, dict), "array": lambda v: isinstance(v, list),
         "string": lambda v: isinstance(v, str), "number": _number, "integer": _whole}
FORMATS = {
    "date-time": lambda v: bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}[Tt]([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)", v, re.A)) and _date(v[:10]),
    "date": _date, "uuid": lambda v: bool(re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", v, re.I)),
    "email": lambda v: bool(re.fullmatch(r"[^\s@]+@[^\s@]+", v)), "uri": lambda v: bool(re.fullmatch(r"[a-z][a-z0-9+.-]*:[^\s]+", v, re.I)),
    "int32": lambda v: _whole(v) and -2147483648 <= v <= 2147483647, "int64": _whole,
    "float": lambda v: True, "double": lambda v: True, "password": lambda v: True, "byte": lambda v: bool(re.fullmatch(r"[A-Za-z0-9+/]*={0,2}", v)) and len(v) % 4 == 0}


def _same(v):
    """One text for one JSON value, whatever order its keys are in; 1 and 1.0 are one number, and true isn't 1."""
    if isinstance(v, dict):
        return "{" + ",".join(f"{json.dumps(k)}:{_same(v[k])}" for k in sorted(v)) + "}"
    if isinstance(v, list):
        return "[" + ",".join(map(_same, v)) + "]"
    return json.dumps(int(v) if _whole(v) else v)


def _show(v):
    s = json.dumps(v, ensure_ascii=False)
    return s[:57] + "…" if len(s) > 60 else s


# What \s, \S and . mean in the document's patterns, written out because Python's differ.
SPACE = r"\t-\r \xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
NOT_SPACE = r"\x00-\x08\x0e-\x1f\x21-\x9f\xa1-\u167f\u1681-\u1fff\u200b-\u2027\u202a-\u202e\u2030-\u205e\u2060-\u2fff\u3001-\ufefe\uff00-\U0010ffff"
ESCAPE = re.compile(r"\\(?:[dDwWsSnrtfv]|x[0-9a-fA-F]{2}|u(?![dD][89a-fA-F])[0-9a-fA-F]{4}|[$^\\.*+?()\[\]{}|/])")


def _regex(p):
    """The pattern as the document means it, or None. Patterns are held to what JavaScript and Python read alike, so a
    document means the same on every stack: no lookbehind, \\B, back reference, named group, inline flag or \\p{…}. Each
    character, class or group may be repeated once."""
    if not isinstance(p, str):
        return None
    out, opened, repeat, i = "", [], False, 0   # repeat: whether what came just before may be repeated
    while i < len(p):
        x = p[i]
        if x == "\\" and p[i + 1:i + 2] == "b":
            out, repeat, i = out + p[i:i + 2], False, i + 2
        elif x == "\\":
            m = ESCAPE.match(p, i)
            if not m:
                return None
            out += {r"\s": f"[{SPACE}]", r"\S": f"[{NOT_SPACE}]"}.get(m.group(), m.group())
            repeat, i = True, m.end()
        elif x == "[":
            n = 2 if p[i + 1:i + 2] == "^" else 1
            out, i = out + p[i:i + n], i + n
            if p[i:i + 1] == "]":
                return None
            while i < len(p) and p[i] != "]":
                if p[i] != "\\":
                    out, i = out + ("\\" if p[i] in "[&~|" else "") + p[i], i + 1
                    continue
                m = ESCAPE.match(p, i)
                word = m.group() if m else p[i:i + 2]
                if not m and word != r"\-":
                    return None
                out, i = out + {r"\s": SPACE, r"\S": NOT_SPACE}.get(word, word), i + len(word)
            if i >= len(p):
                return None
            out, repeat, i = out + "]", True, i + 1
        elif x == "(":
            kind = p[i + 2:i + 3] if p[i + 1:i + 2] == "?" else None
            if kind is not None and (not kind or kind not in ":=!"):
                return None
            opened.append(kind not in ("=", "!"))
            n = 3 if kind else 1
            out, repeat, i = out + p[i:i + n], False, i + n
        elif x == ")":
            if not opened:
                return None
            out, repeat, i = out + x, opened.pop(), i + 1
        elif x in "*+?{":
            m = re.compile(r"\{[0-9]{1,5}(?:,[0-9]{0,5})?\}|[*+?]").match(p, i)
            if not repeat or not m:
                return None
            n = len(m.group()) + (p[m.end():m.end() + 1] == "?")
            out, repeat, i = out + p[i:i + n], False, i + n
        elif x in "}]":
            return None
        else:
            out, repeat, i = out + {"$": r"\Z", ".": r"[^\n\r\u2028\u2029]"}.get(x, x), x not in "|^$", i + 1
    try:
        return None if opened else re.compile(out, re.A)
    except (re.error, OverflowError):
        return None


def _count(n):
    return _whole(n) and n >= 0


def _types(w):
    return w if isinstance(w, list) else [w]


def _multiple(v, w):
    """Compares the numbers as they're written, so 0.3 is a multiple of 0.1 and 3000000001 isn't one of 2."""
    if not _number(v):
        return None
    if not abs(v) <= 2 ** 53 - 1:   # JavaScript rounds a larger one before anything can look at it
        return f"is too large to check against multipleOf {w}"
    return None if (fractions.Fraction(str(v)) / fractions.Fraction(str(w))).denominator == 1 else f"isn't a multiple of {w}"


# Each word: whether the word itself is written right, and what's wrong with a value (None: nothing).
WORDS = {
    "type": (lambda w: bool(_types(w)) and all(isinstance(t, str) and t in TYPES for t in _types(w)), lambda v, w: None if any(TYPES[t](v) for t in _types(w)) else f"isn't {' or '.join(_types(w))}"),
    "enum": (lambda w: isinstance(w, list) and bool(w), lambda v, w: None if any(_same(x) == _same(v) for x in w) else f"isn't one of {_show(w)}"),
    "const": (lambda w: True, lambda v, w: None if _same(v) == _same(w) else f"isn't {_show(w)}"),
    "required": (lambda w: isinstance(w, list) and all(isinstance(k, str) for k in w), lambda v, w: None),
    "minLength": (_count, lambda v, w: f"is shorter than {w}" if isinstance(v, str) and len(v) < w else None),
    "maxLength": (_count, lambda v, w: f"is longer than {w}" if isinstance(v, str) and len(v) > w else None),
    "pattern": (lambda w: _regex(w) is not None, lambda v, w: f"doesn't match {w}" if isinstance(v, str) and not _regex(w).search(v) else None),
    "format": (lambda w: isinstance(w, str) and w in FORMATS, lambda v, w: f"isn't a {w}" if (_number(v) if w.startswith("int") else isinstance(v, str)) and not FORMATS[w](v) else None),
    "minimum": (_number, lambda v, w: f"is under {w}" if _number(v) and v < w else None),
    "maximum": (_number, lambda v, w: f"is over {w}" if _number(v) and v > w else None),
    "exclusiveMinimum": (_number, lambda v, w: f"isn't over {w}" if _number(v) and v <= w else None),
    "exclusiveMaximum": (_number, lambda v, w: f"isn't under {w}" if _number(v) and v >= w else None),
    "multipleOf": (lambda w: _number(w) and 0 < w < float("inf"), _multiple),
    "minItems": (_count, lambda v, w: f"has fewer than {w} items" if isinstance(v, list) and len(v) < w else None),
    "maxItems": (_count, lambda v, w: f"has more than {w} items" if isinstance(v, list) and len(v) > w else None),
    "uniqueItems": (lambda w: isinstance(w, bool), lambda v, w: "has the same item twice" if w and isinstance(v, list) and len({_same(x) for x in v}) < len(v) else None),
    "minProperties": (_count, lambda v, w: f"has fewer than {w} fields" if isinstance(v, dict) and len(v) < w else None),
    "maxProperties": (_count, lambda v, w: f"has more than {w} fields" if isinstance(v, dict) and len(v) > w else None),
}


def _is_schema(s):
    return isinstance(s, (bool, dict))


def _list(w):
    return isinstance(w, list) and bool(w) and all(map(_is_schema, w))


def _map(w):
    return isinstance(w, dict) and all(map(_is_schema, w.values()))


SCHEMAS = {"$ref": lambda w: isinstance(w, str), "properties": _map, "additionalProperties": _is_schema, "items": _is_schema, "allOf": _list, "anyOf": _list, "oneOf": _list, "not": _is_schema, "$defs": _map}


def _inner(s):
    every = [*(s.get("properties") or {}).values(), *(s.get("$defs") or {}).values(), s.get("additionalProperties"), s.get("items"), s.get("not"),
             *(s.get("allOf") or []), *(s.get("anyOf") or []), *(s.get("oneOf") or [])]
    return [x for x in every if _is_schema(x)]


def pointer(doc, ref):
    """What a "#/…" reference points to in doc, or None."""
    if not isinstance(ref, str) or not ref.startswith("#"):
        return None
    at = doc
    for k in urllib.parse.unquote(ref[1:]).split("/")[1:]:
        k = k.replace("~1", "/").replace("~0", "~")
        if isinstance(at, list) and k.isdigit() and int(k) < len(at):
            at = at[int(k)]
        elif isinstance(at, dict) and k in at:
            at = at[k]
        else:
            return None
    return at


def word_problems(doc, schema, at, seen=None):
    """The words in a schema (and every schema it leads to) that the checker can't read."""
    seen = set() if seen is None else seen
    if isinstance(schema, bool) or id(schema) in seen:
        return []
    if not isinstance(schema, dict):
        return [f"{at}: isn't a schema"]
    seen.add(id(schema))
    out = []
    for k, w in schema.items():
        if k.startswith("x-") or k in NOTES:
            continue
        known = WORDS[k][0] if k in WORDS else SCHEMAS.get(k)
        if not known:
            hint = ' (since OpenAPI 3.1: "type": ["string", "null"])' if k == "nullable" else ""
            out.append(f'{at}: the checker doesn\'t know the schema word "{k}"{hint}. Write it with words it knows, or ask for it in the playbook')
        elif not known(w):
            out.append(f'{at}: "{k}" can\'t be read: {_show(w)}')
    if out:
        return out
    if "$ref" in schema:
        to = pointer(doc, schema["$ref"])
        out += [f"{at}: {schema['$ref']} leads nowhere in this document"] if to is None else word_problems(doc, to, schema["$ref"], seen)
    for s in _inner(schema):
        out += word_problems(doc, s, at, seen)
    return out


def value_problems(doc, schema, v, side="response", path="$", depth=0):
    """What's wrong with a value under a schema whose words are all readable. side is "request" or "response": a request
    leaves out what is readOnly, a response what is writeOnly."""
    if schema is True:
        return []
    if schema is False:
        return [f"{path} isn't allowed"]
    if depth > 200:
        return [f"{path}: its schema refers to itself without end"]
    out = []

    def go(s, x=v, p=path):
        return value_problems(doc, s, x, side, p, depth + 1)
    for k, w in schema.items():
        m = WORDS[k][1](v, w) if k in WORDS else None
        if m:
            out.append(f"{path} {m}")
    if "$ref" in schema:
        out += go(pointer(doc, schema["$ref"]))
    if isinstance(v, dict):
        props, word = schema.get("properties") or {}, "readOnly" if side == "request" else "writeOnly"

        def hidden(s):
            to = pointer(doc, s["$ref"]) if isinstance(s, dict) and "$ref" in s else None
            return any(isinstance(x, dict) and x.get(word) is True for x in (s, to))
        out += [f"{path} has no {k}" for k in schema.get("required", []) if k not in v and not (k in props and hidden(props[k]))]
        for k, x in v.items():
            if k in props:
                out += go(props[k], x, f"{path}.{k}")
            elif schema.get("additionalProperties") is False:
                out.append(f"{path} has the unknown field {k}")
            elif "additionalProperties" in schema:
                out += go(schema["additionalProperties"], x, f"{path}.{k}")
    if isinstance(v, list) and "items" in schema:
        for i, x in enumerate(v):
            out += go(schema["items"], x, f"{path}[{i}]")
    for s in schema.get("allOf", []):
        out += go(s)
    if "anyOf" in schema and all(go(s) for s in schema["anyOf"]):
        out.append(f"{path} matches none of anyOf")
    if "oneOf" in schema:
        n = sum(not go(s) for s in schema["oneOf"])
        if n != 1:
            out.append(f"{path} matches {n} of oneOf, not one")
    if "not" in schema and not go(schema["not"]):
        out.append(f"{path} matches what it must not")
    return out


class _Reader:
    def __init__(self, doc):
        self.doc, self.problems, self.done, self.operations, self.examples = doc, {}, {}, 0, 0   # done: each schema, and the sides its own examples were checked for

    def bad(self, m):
        self.problems[m] = True

    def deref(self, o, at):
        n = 0
        while isinstance(o, dict) and isinstance(o.get("$ref"), str):
            to, n = pointer(self.doc, o["$ref"]), n + 1
            if to is None or n > 50:
                self.bad(f"{at}: {o['$ref']} leads nowhere in this document")
                return None
            o = to
        return o if isinstance(o, dict) else None

    def check(self, schema, value, side, at):
        self.examples += 1
        for p in value_problems(self.doc, schema, value, side):
            self.bad(f"{at}: {p}")

    def own(self, schema, side, at):
        """The examples written inside a schema, at any depth."""
        if not isinstance(schema, dict) or side in self.done.get(id(schema), ()):
            return
        self.done.setdefault(id(schema), set()).add(side)
        listed = schema.get("examples", [])
        if not isinstance(listed, list):
            self.bad(f"{at}: a schema's \"examples\" is a list")
            listed = []
        for v in listed + ([schema["example"]] if "example" in schema else []):
            self.check(schema, v, side, f"{at}, a schema's own example")
        if "$ref" in schema:
            self.own(pointer(self.doc, schema["$ref"]), side, schema["$ref"])
        for s in _inner(schema):
            self.own(s, side, at)

    def holder(self, h, side, at, needed):
        """A parameter, a header, or one media type of a body: its examples, checked. needed: having none is a problem."""
        given, named = [("example", h["example"])] if "example" in h else [], h.get("examples", {})
        if not isinstance(named, dict):
            self.bad(f'{at}: "examples" is an object of named examples')
            named = {}
        for name, e in named.items():
            x = self.deref(e, f"{at}, example {name}")
            if x and "value" in x:
                given.append((f"example {name}", x["value"]))
            elif x is not None:
                self.bad(f'{at}, example {name}: has no "value" (one kept elsewhere can\'t be checked)')
        if "schema" not in h:
            if given or needed:
                self.bad(f"{at}: has no schema to check an example against")
            return
        words = word_problems(self.doc, h["schema"], at)
        if words:
            for m in words:
                self.bad(m)
            return
        for name, v in given:
            self.check(h["schema"], v, side, f"{at}, {name}")
        top = h["schema"] if isinstance(h["schema"], dict) else {}
        target = pointer(self.doc, top["$ref"]) if "$ref" in top else None
        in_schema = any(isinstance(s, dict) and (s.get("examples") or "example" in s) for s in (top, target))
        self.own(h["schema"], side, at)
        if needed and not given and not in_schema:
            self.bad(f"{at}: has no example")

    def content(self, c, side, at):
        for kind, media in (c if isinstance(c, dict) else {}).items():
            self.holder(media if isinstance(media, dict) else {}, side, f"{at} ({kind})", not FILE.match(kind) and (bool(READABLE.search(kind)) or isinstance(media, dict) and "schema" in media))

    def path_item(self, raw, name):
        item = self.deref(raw, name)
        for m in METHODS if item else ():
            op = item.get(m)
            if not isinstance(op, dict):
                continue
            self.operations += 1
            at = f"{m.upper()} {name}"
            for raw_p in [*item.get("parameters", []), *op.get("parameters", [])]:
                p = self.deref(raw_p, at)
                if p:
                    self.holder(p, "request", f"{at}, parameter {p.get('name')}", False)
                    self.content(p.get("content"), "request", f"{at}, parameter {p.get('name')}")
            body = self.deref(op["requestBody"], f"{at}, request body") if "requestBody" in op else None
            if body:
                self.content(body.get("content"), "request", f"{at}, request body")
            for code, raw_r in (op.get("responses") or {}).items():
                r = self.deref(raw_r, f"{at}, response {code}")
                if not r:
                    continue
                self.content(r.get("content"), "response", f"{at}, response {code}")
                for n, h in (r.get("headers") or {}).items():
                    x = self.deref(h, f"{at}, response {code}, header {n}")
                    if x:
                        self.holder(x, "response", f"{at}, response {code}, header {n}", False)
            for n, raw_c in (op.get("callbacks") or {}).items():
                for url, it in (self.deref(raw_c, f"{at}, callback {n}") or {}).items():
                    self.path_item(it, f"{url} (callback {n} of {at})")


def contract_problems(doc):
    """Every problem in the document, and how many operations and examples were read."""
    if not isinstance(doc, dict):
        return [f"{SPEC}: isn't an object"], 0, 0
    r = _Reader(doc)
    for part in ("paths", "webhooks"):
        for name, item in (doc.get(part) or {}).items():
            if not name.startswith("x-"):
                r.path_item(item, name)
    for n, s in ((doc.get("components") or {}).get("schemas") or {}).items():
        at = f"#/components/schemas/{n}"
        words = word_problems(doc, s, at)
        for m in words:
            r.bad(m)
        if not words and id(s) not in r.done:
            r.own(s, "response", at)
    return list(r.problems), r.operations, r.examples
