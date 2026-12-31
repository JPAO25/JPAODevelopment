"""Guard registries and the "Enforced by" grammar (core/validation.md, "Writing a new guard test"; ADR-0001 rule 1).

Two registries say which checks exist:
- project guards: each stack's adapter.json maps a guard ID to {"file": <a sync file>} that holds a test or step whose
  name starts with the ID, or to {"none": <a reason from NULL_REASONS>} when the stack has nothing to guard;
- playbook guards: index.json maps a guard ID to the script (validate.py or selftest.sh) that prints the ID when it runs.

Every "Enforced by" in core/ and in a stack's seeded ADRs starts with registered guard IDs in backticks, or with
"review". It takes three forms: a "## Enforced by" section, a table column headed "Enforced by", and an inline
**Enforced by** paragraph. validate.py calls these functions; scripts/test_guards.py feeds them fixtures.
"""
import glob
import json
import os
import re

# Names that tie text to one vendor, tool brand or AI platform. core/ and SKILL.md stay free of them.
VENDORS = re.compile(r"\b(claude|anthropic|cloudflare|wrangler|supabase|github|dependabot|playwright|openai|codex|gemini|copilot|vercel|netlify|aws|azure)\b", re.I)

# One code host's, CI system's or hosting platform's own words, which carry no brand name.
HOST_TERMS = re.compile(r"\bgh (?:pr|api|run|issue)\b|\bmergeable_state\b|\bworkflow_run\b|\bService Auth\b|\b1xxx\b|\bREST API\b")

TYPES = {"object": dict, "array": list, "string": str, "integer": int, "boolean": bool, "number": (int, float)}


def schema_check(value, schema, root, where, errors):
    """The subset of JSON Schema the playbook's schemas use; appends problems to errors."""
    if "$ref" in schema:
        name = schema["$ref"].split("/")[-1]
        return schema_check(value, root["$defs"][name], root, where, errors)
    t = schema.get("type")
    if t and not (isinstance(value, TYPES[t]) and not (t == "integer" and isinstance(value, bool))):
        errors.append(f"{where}: expected {t}"); return
    if "const" in schema and value != schema["const"]: errors.append(f"{where}: must be {schema['const']!r}")
    if "enum" in schema and value not in schema["enum"]: errors.append(f"{where}: {value!r} not one of {schema['enum']}")
    if isinstance(value, str):
        if "pattern" in schema and not re.search(schema["pattern"], value): errors.append(f"{where}: {value!r} doesn't match {schema['pattern']}")
        if len(value) < schema.get("minLength", 0): errors.append(f"{where}: too short")
    if isinstance(value, int) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]: errors.append(f"{where}: below {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]: errors.append(f"{where}: above {schema['maximum']}")
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0): errors.append(f"{where}: needs at least {schema['minItems']} item(s)")
        if "maxItems" in schema and len(value) > schema["maxItems"]: errors.append(f"{where}: at most {schema['maxItems']} item(s)")
        for i, v in enumerate(value):
            if "items" in schema: schema_check(v, schema["items"], root, f"{where}[{i}]", errors)
    if isinstance(value, dict):
        for k in schema.get("required", []):
            if k not in value: errors.append(f"{where}: missing {k}")
        props = schema.get("properties", {})
        extra = schema.get("additionalProperties", True)
        for k, v in value.items():
            if k in props: schema_check(v, props[k], root, f"{where}.{k}", errors)
            elif extra is False: errors.append(f"{where}: unexpected field {k}")
            elif isinstance(extra, dict): schema_check(v, extra, root, f"{where}.{k}", errors)


GUARD_PATTERN = r"guard:[a-z0-9]+(?:-[a-z0-9]+)*"
GUARD_ID = re.compile(r"^" + GUARD_PATTERN + r"$")
ANY_GUARD = re.compile(r"`(guard:[^`]*)`")  # every backticked guard token, well-formed or not
START = re.compile(r"^(?:review\b|`" + GUARD_PATTERN + r"`)")
# Guards no stack may opt out of (ADR-0001 rule 1). Only those already registered are checked.
NEVER_NULL = {"guard:secrets", "guard:workflows", "guard:opt-in", "guard:control-files", "guard:risk-register", "guard:dependencies"}
# The only reasons a stack may give for having nothing to guard.
NULL_REASONS = {"no database", "no site", "no public endpoint", "no outbound fetch", "no fetch pipeline", "nothing autonomous", "no health workflow", "no release record"}
# The only reason a shipped guard may only warn: a stack with neither Health nor Release (ADR-0001 rules 9 and 12).
WARN_ONLY_REASONS = {"no Health or Release"}
WARN_ONLY_GUARDS = {"guard:dated", "guard:risk-register"}
# A reason can't contradict a guard the same stack ships: "no outbound fetch" beside a shipped fetch allowlist.
CONTRADICTS = {"no outbound fetch": "guard:fetch-allowlist", "no database": "guard:db-grants", "no site": "guard:html-escape"}

HEADER = re.compile(r"^\**\s*enforced by\b", re.I)
INLINE = re.compile(r"(?:^\s*(?:[-*+]\s+)?|\*{1,2})enforced by:?\*{0,2}:?\s+(.*)", re.I)


def enforced_by(md):
    """Yield (line number, text) for every "Enforced by" statement in a Markdown page: each line of a "## Enforced by"
    section, each cell of a table column headed "Enforced by" (any case, bold or with more words), and each inline
    statement that starts a line or follows a bold "Enforced by" (with or without a colon)."""
    lines = md.split("\n")
    in_code = in_section = False
    col = None  # index of the "Enforced by" column while inside a table
    for i, line in enumerate(lines):
        if line.lstrip().startswith("```"):
            in_code = not in_code
            continue
        if in_code:
            continue
        stripped = line.strip()
        if stripped.startswith("#"):
            in_section = bool(re.match(r"^#{2,6}\s+enforced by\s*$", stripped, re.I))
            col = None
            continue
        cells = [c.strip() for c in stripped.strip("|").split("|")] if stripped.startswith("|") else None
        if cells is None:
            col = None
        elif col is None:
            hits = [k for k, c in enumerate(cells) if HEADER.match(c)]
            if hits:
                col = hits[0]
            continue
        else:
            if re.match(r"^:?-{3,}", cells[0]):
                continue
            if col < len(cells):
                yield i + 1, cells[col]
            continue
        if in_section and stripped:
            yield i + 1, stripped
            continue
        m = INLINE.search(line)
        if m:
            yield i + 1, m.group(1).strip()


def grammar_problems(path, md):
    """Statements that don't start with a well-formed guard ID or "review"."""
    return [f"{path}:{n}: \"Enforced by\" must start with a `guard:` ID or \"review\": {t[:70]!r}"
            for n, t in enforced_by(md) if not START.match(t)]


# guard:production-switch (ADR-0002 rule 1): the skills that change production start with the switch, ask before each
# action, and end with the switch off. Each step is one paragraph or list item that opens with its bold label and says
# what makes it hold. It can't see every contradiction in the text around them: a change to a skill needs a review
# (guard:skill-register).
SWITCH_SKILLS = ("release", "apply-migration", "production-incident")
SWITCH_STEPS = {
    "Switch on": (r"\b[Tt]he owner stops other agent threads and scheduled agent tasks\b", r"\bthen switches production on for this one session\b", r"\bAn unattended session never has it: it "),
    "Go-ahead": (r"\b(?:owner approves|waits for the owner's yes)\b", r"\b[Ee]ach action\b|\bexact list\b"),
    "Switch off": (r"\bThe owner disconnects it at the account or revokes the credential\b|\bthe owner disconnects it at the account or revokes the credential\b",
                   r"\bfrom this session, any thread opened before or messaged meanwhile, and a fresh one\b", r"\bnever with a real change\b"),
}


def switch_problems(path, md):
    md = re.sub(r"<!--.*?(?:-->|\Z)", "", md, flags=re.S)
    md = re.sub(r"(?ms)^ *(`{3,}|~{3,}).*?^ *\1[`~]* *$", "", md)
    out, at = [], {}
    for label, needs in SWITCH_STEPS.items():
        steps = list(re.finditer(r"^[ \t]*(?:[-*+] |\d+[.)] )?\*\*" + label + r"\b[^*\n]*\*\*(.*)$", md, re.M | re.I))
        if len(steps) != 1 or re.search(r"^[ \t]*(?:[-*+] |\d+[.)] )?__" + label + r"\b", md, re.M | re.I):
            out.append(f'{path}: needs exactly one step that opens "**{label}.**", on one line (it has {len(steps)})')
            continue
        at[label] = steps[0].start()
        out += [f'{path}: the "{label}" step, one line, no longer says {n!r}' for n in needs if not re.search(n, steps[0].group(1))]
    if at.get("Switch on", 0) > at.get("Switch off", len(md)):
        out.append(f"{path}: production is switched off before it is switched on")
    return out


def cited(md):
    """(line number, guard token) for every backticked guard token, malformed ones included."""
    return [(n, g) for n, line in enumerate(md.split("\n"), 1) for g in ANY_GUARD.findall(line)]


def _live(text):
    """The file's text without comment lines, so a commented-out test doesn't count."""
    return "\n".join(l for l in text.split("\n") if not l.lstrip().startswith(("//", "#")))


def names_test(gid, path, text):
    """True if the file holds a live, unskipped test or step whose name is the guard ID followed by its separator:
    `guard:x: …` in a Node test, `test_guard_x_…` or `test_guard_x(` in Python, `guard:x` then a space or the end in a
    workflow step. A test marked to skip doesn't count."""
    if path.endswith(".py"):
        name = re.escape(gid.replace(":", "_").replace("-", "_"))
        lines = text.split("\n")
        for k, line in enumerate(lines):
            if re.match(r"\s*def test_" + name + r"(?:_\w+)?\(", line):
                above = lines[k - 1].strip() if k else ""
                if not above.startswith("@unittest.skip") and not above.startswith("@skip"):
                    return True
        return False
    live = _live(text)
    if path.endswith((".yml", ".yaml")):
        return re.search(r"name:\s*['\"]?" + re.escape(gid) + r"(?=[\s'\":]|$)", live, re.M) is not None
    for m in re.finditer(r"test(\.\w+)?\(\s*[`'\"]" + re.escape(gid) + r":", live):
        call = live[m.start():m.start() + 400]
        if m.group(1) in (".skip", ".todo") or re.match(r"[^\n]*?,\s*\{[^}]*\bskip\s*:\s*true", call):
            continue
        return True
    return False


def prints_id(gid, text):
    """True if a live print or echo line names the guard ID as a whole word."""
    return re.search(r"^\s*[^#\n]*\b(?:print|echo)\b[^\n]*" + re.escape(gid) + r"(?![\w-])", text, re.M) is not None


def template_problems(root="."):
    """Every adapter that scaffolds files (stack and AI): each list in its files.json names templates that exist, with a
    mode, and every template is listed; and no two templates, shared ones included, hold the same bytes."""
    errors, used, seen, dests = [], set(), {}, {}
    folders = sorted(glob.glob(os.path.join(root, "adapters/stack/*/")) + glob.glob(os.path.join(root, "adapters/ai/*/")))
    shared = os.path.join(root, "adapters/common/templates")
    name = lambda f: os.path.relpath(f, root)
    under = lambda d: [os.path.normpath(os.path.join(b, f)) for b, _, fs in os.walk(d) if "__pycache__" not in b for f in sorted(fs)]
    for a in folders:
        listing, templates = os.path.join(a, "files.json"), os.path.join(a, "templates")
        entries = []
        if os.path.exists(listing):
            with open(listing, encoding="utf-8") as f:
                try:
                    lists = json.load(f)
                    entries = [e for v in lists.values() if isinstance(v, list) for e in v]
                    waiting = lists.get("optInFiles") or []
                except (ValueError, AttributeError) as e:
                    errors.append(f"{name(listing)}: can't be read: {e}")
                    continue
        elif not os.path.isdir(templates):
            continue   # an adapter that is only instructions
        mine = set()
        for e in entries:
            if not isinstance(e, dict) or not all(isinstance(e.get(k), str) for k in ("src", "dest", "mode")):
                errors.append(f"{name(listing)}: an entry needs a src, a dest and a mode: {json.dumps(e)}")
                continue
            src = os.path.normpath(os.path.join(templates, e["src"]))
            mine.add(src)
            dests.setdefault(a, []).append(e["dest"])
            if not os.path.isfile(src):
                errors.append(f"{name(listing)}: no template {e['src']}")
            if (e in waiting) != ("optIn" in e):
                errors.append(f"{name(listing)}: {e['src']}: an entry with an optIn key belongs in optInFiles, which an older drift script doesn't read, and only such an entry does")
            if e["mode"] not in ("sync", "seed"):
                errors.append(f"{name(listing)}: {e['src']} mode {e['mode']}")
        errors += [f"{name(listing)}: template not listed: {name(f)}" for f in under(templates) if f not in mine]
        used |= mine
    # A project takes one stack's files and one AI adapter's, so no path may come from both, or twice from one.
    for a, mine in dests.items():
        errors += [f"{name(a)}/files.json: {d} is listed twice" for d in sorted({d for d in mine if mine.count(d) > 1})]
        for b, theirs in dests.items():
            if "/stack/" in a and "/ai/" in b:
                errors += [f"{d} is in both {name(a)}/files.json and {name(b)}/files.json: a project would get two" for d in sorted(set(mine) & set(theirs))]
    errors += [f"{name(f)}: no adapter's files.json uses this shared template" for f in under(shared) if f not in used]
    for f in sorted(f for d in [shared, *(os.path.join(a, "templates") for a in folders)] for f in under(d)):
        with open(f, "rb") as h:
            data = h.read()
        if data:
            seen.setdefault(data, []).append(name(f))
    errors += [f"duplicate templates {', '.join(c)}: keep one in adapters/common/templates/ and point each files.json at it" for c in seen.values() if len(c) > 1]
    return errors


def registry_problems(stacks, playbook, citations, read):
    """stacks: {name: {"guards": {...}, "sync": {dest: src}}}; playbook: {id: script path};
    citations: [(where, guard token, stack or None)]; read(stack, src) returns a template's text, read(None, path) a repo file."""
    errors = []
    ids, shipped = set(), set()
    for s, info in stacks.items():
        gmap = info.get("guards") or {}
        for gid, entry in gmap.items():
            ids.add(gid)
            if not GUARD_ID.match(gid):
                errors.append(f"adapters/stack/{s}/adapter.json: {gid!r} isn't a guard ID (guard:<words-joined-by-hyphens>)")
                continue
            if not isinstance(entry, dict) or len({"file", "none"} & set(entry)) != 1 or set(entry) - {"file", "none", "warnOnly"} or ("warnOnly" in entry and "file" not in entry):
                errors.append(f"adapters/stack/{s}/adapter.json: {gid} needs exactly one of \"file\" or \"none\" (and \"warnOnly\" only beside \"file\")")
                continue
            if "warnOnly" in entry and gid not in WARN_ONLY_GUARDS:
                errors.append(f"adapters/stack/{s}/adapter.json: {gid} can't be warnOnly: only {sorted(WARN_ONLY_GUARDS)} may")
                continue
            if "warnOnly" in entry and entry["warnOnly"] not in WARN_ONLY_REASONS:
                errors.append(f"adapters/stack/{s}/adapter.json: {gid}: warnOnly {entry['warnOnly']!r} isn't one of {sorted(WARN_ONLY_REASONS)}")
                continue
            if "none" in entry:
                reason = entry["none"]
                if gid in NEVER_NULL:
                    errors.append(f"adapters/stack/{s}/adapter.json: {gid} can never be \"none\": every stack ships it")
                elif reason not in NULL_REASONS:
                    errors.append(f"adapters/stack/{s}/adapter.json: {gid}: {reason!r} isn't one of {sorted(NULL_REASONS)}")
                elif reason in CONTRADICTS and "file" in (gmap.get(CONTRADICTS[reason]) or {}):
                    errors.append(f"adapters/stack/{s}/adapter.json: {gid}: {reason!r} contradicts {CONTRADICTS[reason]}, which this stack ships")
                continue
            dest = entry["file"]
            uses = "; cited at " + ", ".join(w for w, g, _ in citations if g == gid) if any(g == gid for _, g, _ in citations) else ""
            if dest not in info.get("sync", {}):
                errors.append(f"adapters/stack/{s}/adapter.json: {gid} maps to {dest}, which isn't a sync file in its files.json{uses}")
                continue
            text = read(s, info["sync"][dest])
            if text is None or not names_test(gid, dest, text):
                errors.append(f"adapters/stack/{s}: {dest} has no live test or step named for {gid}{uses}")
                continue
            shipped.add(gid)
    for s, info in stacks.items():
        missing = sorted(ids - set(info.get("guards") or {}))
        if missing:
            errors.append(f"adapters/stack/{s}/adapter.json: no entry for {', '.join(missing)} (map it to a file, or \"none\" with a reason)")
    for gid, script in playbook.items():
        if not GUARD_ID.match(gid):
            errors.append(f"index.json: guards: {gid!r} isn't a guard ID")
            continue
        text = read(None, script)
        if text is None or not prints_id(gid, text):
            errors.append(f"index.json: guards: {script} doesn't print {gid} when it runs")
        if gid in ids:
            errors.append(f"index.json: guards: {gid} is also a project guard; use one registry")
    for where, gid, stack in citations:
        if not GUARD_ID.match(gid):
            errors.append(f"{where}: `{gid}` isn't a well-formed guard ID")
        elif stack is None:
            if gid not in shipped and gid not in playbook:
                errors.append(f"{where}: {gid} isn't shipped by any stack (mapped to a file) or listed in index.json's guards")
        else:
            entry = (stacks.get(stack, {}).get("guards") or {}).get(gid)
            if not isinstance(entry, dict) or "file" not in entry:
                errors.append(f"{where}: {gid} isn't a guard this stack ships")
    return errors
