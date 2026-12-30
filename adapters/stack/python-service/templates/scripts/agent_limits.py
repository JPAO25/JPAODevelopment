"""The agent's limits (playbook: ADR-0002 rule 3): does the project's own AI tool config still hold every limit the
playbook ships? Used by tests/test_agent_limits.py (guard:agent-limits) and the Check workflow's summary
(scripts/playbook_guards.py). The shipped copy it compares with is under tests/agent-limits/; both arrive with the
agentLimits opt-in. The config catches mistakes and asks the owner; it isn't a security boundary."""
import json
import os
import re

# Each AI adapter's config files, and the shipped copy of each.
SHIPPED = {
    "claude": {".claude/settings.json": "tests/agent-limits/claude-settings.json"},
    "codex": {".codex/config.toml": "tests/agent-limits/codex-config.toml", ".codex/rules/playbook.rules": "tests/agent-limits/codex-playbook.rules"},
    "generic": {},
}
# The control files that matter once the limits are on (guard:control-files only warns about them until then).
AGENT_CONTROL_FILES = [".claude/", ".codex/", ".mcp.json", "AGENTS.md", "scripts/agent_limits.py"]
TURN_ON = f"set optIns.controlFiles and optIns.agentLimits to true in .playbook.json, give the owner a line in .github/CODEOWNERS for each of {', '.join('/' + f for f in AGENT_CONTROL_FILES)}, then run node scripts/playbook-drift.mjs --playbook <dir> --apply"
APPLY = "run node scripts/playbook-drift.mjs --playbook <dir> --apply: it writes the file (the owner runs it, if the agent's own limits forbid the write)"


def _parse(text):
    def refuse(value):
        raise ValueError(value)
    try:
        v = json.loads(text, parse_constant=refuse)  # NaN and Infinity aren't JSON
    except (ValueError, RecursionError):
        return None
    return v if isinstance(v, dict) else None


def _json(v, ordered=False):
    return json.dumps(v, separators=(",", ":"), ensure_ascii=False, sort_keys=ordered)


def _show(v):
    return _json(v, ordered=True)


def _list(v):
    return v if isinstance(v, list) else []


def _dict(v):
    return v if isinstance(v, dict) else {}


def missing_from(own, shipped):
    """What the shipped Claude config has that this one lacks, as JSON to merge in: deny and ask rules, the sandbox's
    on/off values, and the credential files and variables it hides. {} when nothing is missing."""
    add, box = {}, _dict(own.get("sandbox"))
    for k in ("deny", "ask"):
        have = _list(_dict(own.get("permissions")).get(k))
        gone = [r for r in _list(_dict(shipped.get("permissions")).get(k)) if "(!" not in r and r not in have]
        if gone:
            add.setdefault("permissions", {})[k] = gone
    for k, v in _dict(shipped.get("sandbox")).items():
        if isinstance(v, bool) and box.get(k) is not v:
            add.setdefault("sandbox", {})[k] = v
    for k, key in (("files", "path"), ("envVars", "name")):
        hidden = [h for h in _list(_dict(box.get("credentials")).get(k)) if isinstance(h, dict)]
        gone = [s for s in _list(_dict(_dict(shipped.get("sandbox")).get("credentials")).get(k))
                if not any(h.get(key) == s[key] and h.get("mode") == s["mode"] for h in hidden)]
        if gone:
            add.setdefault("sandbox", {}).setdefault("credentials", {})[k] = gone
    return add


def claude_problems(path, text, shipped_text):
    own, shipped = _parse(text), _parse(shipped_text)
    if own is None:
        return [f"{path}: isn't a JSON object, so none of its limits apply: fix it"]
    problems, permissions = [], _dict(own.get("permissions"))
    rules = {k: [r for r in _list(permissions.get(k)) if isinstance(r, str)] for k in ("deny", "ask", "allow")}
    for k in rules:
        if k in permissions and not (isinstance(permissions[k], list) and len(rules[k]) == len(permissions[k])):
            problems.append(f"{path}: permissions.{k} isn't a list of rules")
    add = missing_from(own, shipped)
    if add:
        problems.append(f"{path}: a limit is missing. Merge this in: {_json(add)}")
    for k in ("deny", "ask"):
        for r in rules[k]:
            if "(!" in r and r not in _list(_dict(shipped.get("permissions")).get(k)):
                problems.append(f"{path}: remove {_show(r)} from permissions.{k}: it lets through what a rule above it stops")
    for r in rules["allow"]:
        if re.match(r"mcp__.*production", r, re.I):
            problems.append(f"{path}: remove {_show(r)} from permissions.allow: the owner says yes to each production action")
    for c in _list(_dict(own.get("sandbox")).get("excludedCommands")):
        if isinstance(c, str) and c.strip().startswith("*"):
            problems.append(f"{path}: remove {_show(c)} from sandbox.excludedCommands: it lets every command run outside the sandbox")
    if "PermissionRequest" in _dict(own.get("hooks")):
        problems.append(f"{path}: remove hooks.PermissionRequest: such a hook can answer a permission prompt in the owner's place")
    return problems


def _lines(text):
    """Codex's formats aren't parsed: each shipped line must still be there as a line of its own."""
    return [line.strip() for line in re.split(r"\r?\n", text) if line.strip() and not line.strip().startswith("#")]


def codex_problems(path, text, shipped_text):
    own = _lines(text)
    gone = [line for line in _lines(shipped_text) if line not in own]
    one = len(gone) == 1
    return [f"{path}: a limit is missing. Add {'this line' if one else 'these lines'} where the playbook's file has {'it' if one else 'them'}: {' | '.join(gone)}"] if gone else []


def _read(root, path):
    with open(os.path.join(root, path), encoding="utf-8") as f:
        return f.read()


def limit_problems(root, record):
    """Everything guard:agent-limits fails on, for a project whose record has agentLimits on."""
    opt = _dict(record.get("optIns"))
    if opt.get("agentLimits") is not True:
        return []
    problems, ai = [], _dict(record.get("adapters")).get("ai")
    if opt.get("controlFiles") is not True:
        problems.append("optIns.agentLimits needs optIns.controlFiles: without the owner's review, an agent can change its own limits")
    if ai not in SHIPPED:
        return problems + [f".playbook.json: adapters.ai is {_show(ai)}, not one of {', '.join(SHIPPED)}"]
    for path, copy in SHIPPED[ai].items():
        absent = [p for p in (path, copy) if not os.path.exists(os.path.join(root, p))]
        if absent:
            problems.extend(f"{p} is missing: {APPLY}" for p in absent)
        else:
            check = claude_problems if ai == "claude" else codex_problems
            problems.extend(check(path, _read(root, path), _read(root, copy)))
    if os.path.exists(os.path.join(root, ".mcp.json")) and not isinstance(_dict(_parse(_read(root, ".mcp.json"))).get("mcpServers"), dict):
        problems.append(".mcp.json: has no mcpServers object that can be read, so its servers can't be listed: fix it")
    return problems


def _code(s):
    """Text from the config, shown as data."""
    t = re.sub(r"[\x00-\x1f\x7f]", " ", s.replace("`", "'"))
    return f"`{t[:200] + '…' if len(t) > 200 else t}`"


def differences(own, shipped, at=""):
    """For the owner's review: every way own differs from shipped, one line each."""
    out = []
    for k in sorted(set(own) | set(shipped)):
        name, inn, was = f"{at}.{k}" if at else k, k in own, k in shipped
        a, b, n = own.get(k), shipped.get(k), _code(name)
        if inn and isinstance(a, dict) and a and (isinstance(b, dict) or not was):
            out += differences(a, b or {}, name)
        elif inn and isinstance(a, list) and (isinstance(b, list) or not was) and (a or not was):
            has = lambda items, v: any(_show(x) == _show(v) for x in items)
            out += [f"{n} adds {_code(_show(v))}" for v in a if not has(b or [], v)] + [f"{n} lacks {_code(_show(v))}" for v in b or [] if not has(a, v)]
            if not a:
                out.append(f"{n} adds an empty list")
        elif not was:
            out.append(f"{n} is {_code(_show(a))}")
        elif not inn:
            out.append(f"{n} is missing")
        elif _show(a) != _show(b):
            out.append(f"{n} is {_code(_show(a))}, not {_code(_show(b))}")
    return out


def codex_differences(text, shipped_text):
    own, shipped = _lines(text), _lines(shipped_text)
    extra = [f"adds {_code(line)}" for line in own if line not in shipped]
    return extra + [f"lacks {_code(line)}" for line in shipped if line not in own] + (["beyond the playbook's lines, the rest wasn't read"] if extra else [])


def servers(text):
    """One line for each server in .mcp.json. An address loses its sign-in and query, which can hold a secret."""
    every = _dict(_parse(text)).get("mcpServers")
    if not isinstance(every, dict):
        return ["can't be read"]
    out = []
    for k in sorted(every):
        s = _dict(every[k])
        if isinstance(s.get("url"), str):
            how = re.sub(r"(?s)[?#].*$", "", re.sub(r"^([\w+.-]+://)[^/@]*@", r"\1", s["url"]))
        else:
            how = " ".join(x for x in [s.get("command"), *_list(s.get("args"))] if isinstance(x, str))
        out.append(f"server {_code(k)}: {_code(how or 'nothing it runs is named')}")
    return out


def limits_summary(root, record):
    """The Check summary's section (Markdown)."""
    record = _dict(record)
    out, ai, there = [], _dict(record.get("adapters")).get("ai"), lambda p: os.path.exists(os.path.join(root, p))
    if _dict(record.get("optIns")).get("agentLimits") is not True:
        out.append("Off: `optIns.agentLimits` isn't on in `.playbook.json`.")
    elif ai not in SHIPPED:
        out.append(f"`adapters.ai` is {_code(_show(ai))}, which the playbook doesn't know.")
    elif not SHIPPED[ai]:
        out.append(f"Nothing to check: the `{ai}` adapter ships no config.")
    else:
        for path, copy in SHIPPED[ai].items():
            if not there(path) or not there(copy):
                out.append(f"`{path}`: the file or the playbook's copy of it is missing.")
                continue
            own, shipped = _read(root, path), _read(root, copy)
            if ai == "claude":
                diff = ["can't be read"] if _parse(own) is None else differences(_parse(own), _dict(_parse(shipped)))
            else:
                diff = codex_differences(own, shipped)
            out += [f"`{path}`: {d}" for d in diff] or [f"`{path}`: the same as the playbook's."]
    if there(".claude/settings.local.json"):
        out.append("`.claude/settings.local.json` is in the repository: it outranks the shared file, and nothing here checks it.")
    for folder, _, files in sorted(os.walk(os.path.join(root, ".codex"))):
        for f in sorted(files):
            p = os.path.relpath(os.path.join(folder, f), root).replace(os.sep, "/")
            if p not in SHIPPED["codex"]:
                out.append(f"{_code(p)}: not the playbook's, and not read.")
    if there(".mcp.json"):
        out += [f"`.mcp.json`: {s}" for s in servers(_read(root, ".mcp.json"))]
    return "### The agent's limits\n\n" + "\n".join(f"- {line}" for line in out)
