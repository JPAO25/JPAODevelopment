"""Guard registries and the "Enforced by" grammar (core/validation.md, "Writing a new guard test"; ADR-0001 rule 1).

Two registries say which checks exist:
- project guards: each stack's adapter.json maps a guard ID to {"file": <a sync file>} that holds a test or step whose
  name starts with the ID, or to {"none": <a reason from NULL_REASONS>} when the stack has nothing to guard;
- playbook guards: index.json maps a guard ID to the script (validate.py or selftest.sh) that prints the ID when it runs.

Every "Enforced by" in core/ and in a stack's seeded ADRs starts with registered guard IDs in backticks, or with
"review". It takes three forms: a "## Enforced by" section, a table column headed "Enforced by", and an inline
**Enforced by** paragraph. validate.py calls these functions; scripts/test_guards.py feeds them fixtures.
"""
import re

GUARD_ID = re.compile(r"^guard:[a-z0-9]+(?:-[a-z0-9]+)*$")
CITED = re.compile(r"`(guard:[a-z0-9]+(?:-[a-z0-9]+)*)`")
START = re.compile(r"^(?:review\b|`guard:[a-z0-9-]+`)")
# Guards no stack may opt out of (ADR-0001 rule 1). Only those already registered are checked.
NEVER_NULL = {"guard:secrets", "guard:workflows", "guard:opt-in", "guard:control-files", "guard:risk-register", "guard:dependencies"}
# The only reasons a stack may give for having nothing to guard.
NULL_REASONS = {"no database", "no site", "no public endpoint", "no outbound fetch", "nothing autonomous"}


def enforced_by(md):
    """Yield (line number, text) for every "Enforced by" statement in a Markdown page, in all three forms."""
    lines = md.split("\n")
    in_code = False
    col = None  # index of the "Enforced by" column while inside a table
    for i, line in enumerate(lines):
        if line.lstrip().startswith("```"):
            in_code = not in_code
            continue
        if in_code:
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")] if line.lstrip().startswith("|") else None
        if cells is None:
            col = None
        elif col is None and "Enforced by" in cells:
            col = cells.index("Enforced by")
            continue
        elif col is not None:
            if re.match(r"^:?-{3,}", cells[0]):
                continue
            if col < len(cells):
                yield i + 1, cells[col]
            continue
        if line.strip() == "## Enforced by":
            for j in range(i + 1, len(lines)):
                if lines[j].strip():
                    yield j + 1, lines[j].strip()
                    break
            continue
        m = re.search(r"\*{1,2}Enforced by\*{1,2}:?\s*(.*)", line)
        if m and cells is None:
            yield i + 1, m.group(1).strip()


def grammar_problems(path, md):
    """Statements that don't start with a guard ID or "review"."""
    return [f"{path}:{n}: \"Enforced by\" must start with a `guard:` ID or \"review\": {t[:70]!r}"
            for n, t in enforced_by(md) if not START.match(t)]


def cited(md):
    """(line number, guard ID) for every guard ID in backticks."""
    return [(n, g) for n, line in enumerate(md.split("\n"), 1) for g in CITED.findall(line)]


def names_test(gid, path, text):
    """True if the file holds a test or step whose name starts with the guard ID, in that file's naming form."""
    if path.endswith(".py"):
        return re.search(r"def test_" + re.escape(gid.replace(":", "_").replace("-", "_")) + r"\w*\(", text) is not None
    if path.endswith((".yml", ".yaml")):
        return re.search(r"name:\s*['\"]?" + re.escape(gid) + r"\b", text) is not None
    return re.search(r"test\(\s*[`'\"]" + re.escape(gid) + r"\b", text) is not None


def registry_problems(stacks, playbook, citations, read):
    """stacks: {name: {"guards": {...}, "sync": {dest: src}}}; playbook: {id: script path};
    citations: [(where, guard ID, stack or None)]; read(stack, src) returns a template's text, read(None, path) a repo file."""
    errors = []
    ids = set()
    for s, info in stacks.items():
        for gid, entry in (info.get("guards") or {}).items():
            ids.add(gid)
            if not GUARD_ID.match(gid):
                errors.append(f"adapters/stack/{s}/adapter.json: {gid!r} isn't a guard ID (guard:<words-joined-by-hyphens>)")
                continue
            if not isinstance(entry, dict) or len(entry) != 1 or not ({"file", "none"} & set(entry)):
                errors.append(f"adapters/stack/{s}/adapter.json: {gid} needs exactly one of \"file\" or \"none\"")
                continue
            if "none" in entry:
                if gid in NEVER_NULL:
                    errors.append(f"adapters/stack/{s}/adapter.json: {gid} can never be \"none\": every stack ships it")
                elif entry["none"] not in NULL_REASONS:
                    errors.append(f"adapters/stack/{s}/adapter.json: {gid}: {entry['none']!r} isn't one of {sorted(NULL_REASONS)}")
                continue
            dest = entry["file"]
            uses = "; cited at " + ", ".join(w for w, g, _ in citations if g == gid) if any(g == gid for _, g, _ in citations) else ""
            if dest not in info.get("sync", {}):
                errors.append(f"adapters/stack/{s}/adapter.json: {gid} maps to {dest}, which isn't a sync file in its files.json{uses}")
                continue
            text = read(s, info["sync"][dest])
            if text is None or not names_test(gid, dest, text):
                errors.append(f"adapters/stack/{s}: {dest} has no test or step named for {gid}{uses}")
    for s, info in stacks.items():
        missing = sorted(ids - set(info.get("guards") or {}))
        if missing:
            errors.append(f"adapters/stack/{s}/adapter.json: no entry for {', '.join(missing)} (map it to a file, or \"none\" with a reason)")
    for gid, script in playbook.items():
        if not GUARD_ID.match(gid):
            errors.append(f"index.json: guards: {gid!r} isn't a guard ID")
            continue
        text = read(None, script)
        if text is None or not re.search(r"(print|echo)\b[^\n]*" + re.escape(gid) + r"\b", text):
            errors.append(f"index.json: guards: {script} doesn't print {gid} when it runs")
        if gid in ids:
            errors.append(f"index.json: guards: {gid} is also a project guard; use one registry")
    for where, gid, stack in citations:
        if stack is None:
            if gid not in ids and gid not in playbook:
                errors.append(f"{where}: {gid} isn't in any stack's adapter.json or in index.json's guards")
        else:
            entry = (stacks.get(stack, {}).get("guards") or {}).get(gid)
            if not isinstance(entry, dict) or "file" not in entry:
                errors.append(f"{where}: {gid} isn't a guard this stack ships")
    return errors
