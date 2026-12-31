"""The agent's limits (playbook: ADR-0002 rule 3): does the project's own AI tool config still hold every limit the
playbook ships? Used by tests/test_agent_limits.py (guard:agent-limits) and the Check workflow's summary
(scripts/playbook_guards.py). The shipped copy it compares with is under tests/agent-limits/; both arrive with the
agentLimits opt-in. The config catches mistakes and asks the owner; it isn't a security boundary."""
import hashlib
import json
import os
import re
import subprocess

# Each AI adapter's config files, and the shipped copy of each.
SHIPPED = {
    "claude": {".claude/settings.json": "tests/agent-limits/claude-settings.json"},
    "codex": {".codex/config.toml": "tests/agent-limits/codex-config.toml", ".codex/rules/playbook.rules": "tests/agent-limits/codex-playbook.rules"},
    "generic": {},
}
# The control files that matter once the limits are on (guard:control-files only warns about them until then).
AGENT_CONTROL_FILES = [".claude/", ".codex/", ".mcp.json", "AGENTS.md", "scripts/agent_limits.py"]
# What to set optIns.agentLimits to, and what goes with it.
TURN_ON = f"true, once controlFiles is on and .github/CODEOWNERS gives the owner a line for each of {', '.join('/' + f for f in AGENT_CONTROL_FILES)}. Then run node scripts/playbook-drift.mjs --playbook <dir> --apply, which adds your AI tool's settings file; guard:agent-limits names anything missing"
APPLY = "run node scripts/playbook-drift.mjs --playbook <dir> --apply: it writes the file (the owner runs it, if the agent's own limits forbid the write)"

# One wrong type and the tool can drop the whole settings file, limits and all, so the keys that matter are checked.
TYPES = {
    "permissions": "object", "permissions.deny": "strings", "permissions.ask": "strings", "permissions.allow": "strings", "permissions.additionalDirectories": "strings", "permissions.defaultMode": "mode",
    "sandbox": "object", "sandbox.enabled": "boolean", "sandbox.failIfUnavailable": "boolean", "sandbox.allowUnsandboxedCommands": "boolean", "sandbox.autoAllowBashIfSandboxed": "boolean", "sandbox.excludedCommands": "strings",
    "sandbox.credentials": "object", "sandbox.credentials.files": "hidden", "sandbox.credentials.envVars": "hidden",
    "sandbox.network": "object", "sandbox.network.allowedDomains": "strings", "sandbox.network.deniedDomains": "strings", "sandbox.network.allowUnixSockets": "strings", "sandbox.network.allowAllUnixSockets": "boolean", "sandbox.network.allowLocalBinding": "boolean",
    "sandbox.filesystem": "object", "sandbox.filesystem.allowWrite": "strings", "sandbox.filesystem.denyWrite": "strings", "sandbox.filesystem.allowRead": "strings", "sandbox.filesystem.denyRead": "strings",
    "hooks": "object", "env": "object", "enabledPlugins": "object", "cleanupPeriodDays": "number", "model": "string",
}
MODES = ["acceptEdits", "auto", "bypassPermissions", "default", "dontAsk", "manual", "plan"]
KINDS = {
    "object": ("an object", lambda v: isinstance(v, dict)),
    "hidden": ("a list of objects, each with a mode of deny or mask", lambda v: isinstance(v, list) and all(isinstance(x, dict) and x.get("mode") in ("deny", "mask") for x in v)),
    "mode": (f"one of {', '.join(MODES)}", lambda v: v in MODES),
    "strings": ("a list of strings", lambda v: isinstance(v, list) and all(isinstance(x, str) for x in v)),
    "string": ("a string", lambda v: isinstance(v, str)),
    "boolean": ("true or false", lambda v: isinstance(v, bool)),
    "number": ("a number", lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)),
}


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


def wrong_types(own):
    out = []
    for path, kind in TYPES.items():
        v, there = own, True
        for k in path.split("."):
            there = isinstance(v, dict) and k in v
            if not there:
                break
            v = v[k]
        if there and not KINDS[kind][1](v):
            out.append(f"{path} isn't {KINDS[kind][0]}")
    return out


def missing_from(own, shipped):
    """What the shipped Claude config has that this one lacks, as JSON to merge in: deny and ask rules, the sandbox's
    on/off values, and the credential files and variables it hides. {} when nothing is missing. What goes with them
    comes along: a rule that carves an exception ("(!"), and the network the check needs once the sandbox is on."""
    add, box = {}, _dict(own.get("sandbox"))
    for k in ("deny", "ask"):
        have = _list(_dict(own.get("permissions")).get(k))
        gone = [r for r in _list(_dict(shipped.get("permissions")).get(k)) if r not in have]
        if any("(!" not in r for r in gone):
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
    network = _dict(shipped.get("sandbox")).get("network")
    if add and network and "network" not in box:
        add.setdefault("sandbox", {})["network"] = network
    return add


def claude_problems(path, text, shipped_text):
    own, shipped = _parse(text), _parse(shipped_text)
    if own is None:
        return [f"{path}: isn't a JSON object, so none of its limits apply: fix it, or delete it and {APPLY}"]
    problems, permissions = [], _dict(own.get("permissions"))
    rules = {k: [r for r in _list(permissions.get(k)) if isinstance(r, str)] for k in ("deny", "ask", "allow")}
    problems += [f"{path}: {w}: one wrong type can switch off the whole file" for w in wrong_types(own)]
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


_KEY = r"""(?:[^ \t"'\[\],=.#]+|"(?:[^"\\]|\\.)*"|'[^']*')"""
_HEADING = re.compile(rf"\[\[?[ \t]*{_KEY}(?:[ \t]*\.[ \t]*{_KEY})*[ \t]*\]\]?[ \t]*(?:#[^\n]*)?$")


def _lines(text, path):
    """Codex's formats aren't parsed: each shipped line must still be there as a line of its own and, in a .toml file,
    under the same [table] heading: the same line under another heading sets something else."""
    out, table, quote, toml = [], "", "", path.endswith(".toml")
    for line in re.split(r"\r?\n", text.removeprefix("\ufeff")):
        line = line.strip()
        if quote and line:
            out.append(f"{line} (inside a string)")
            quote = "" if quote in line else quote
            continue
        if not line or line.startswith("#"):
            continue
        if toml and _HEADING.match(line):
            table = line
        elif toml and (q := re.search(r'"""|\'\'\'', line)) and q[0] not in line[q.end():]:
            quote = q[0]
        out.append(f"{line} (under {table})" if table and table != line else line)
    return out


def codex_problems(path, text, shipped_text):
    own = _lines(text, path)
    gone = [line for line in _lines(shipped_text, path) if line not in own]
    one = len(gone) == 1
    return [f"{path}: a limit is missing. Add {'this line' if one else 'these lines'} where the playbook's file has {'it' if one else 'them'}: {' | '.join(gone)}"] if gone else []


def _read(root, path):
    with open(os.path.join(root, path), encoding="utf-8", errors="replace", newline="") as f:
        return f.read()


def _linked(root, path):
    """A file or folder on the way to path that is a link: the owner's review of path doesn't cover what it points to."""
    parts = path.split("/")
    return next((p for p in ("/".join(parts[:i + 1]) for i in range(len(parts))) if os.path.islink(os.path.join(root, p))), None)


def other_files(root, compared=()):
    """Every other agent settings file in the repository, wherever it is: skills, agents, hooks, a second tool's, a subfolder's."""
    try:
        every = subprocess.run(["git", "ls-files", "-z"], cwd=root, capture_output=True, check=True).stdout.decode("utf-8", "replace").split("\0")
    except (OSError, subprocess.CalledProcessError):
        return []  # not a repository yet
    return sorted(f for f in every if (re.search(r"(^|/)\.(claude|codex)(/|$)", f, re.I) or re.search(r"/\.mcp\.json$", f, re.I))
                  and not f.startswith(".playbook/") and f not in compared)


def _answers(text):
    m = re.match(r"\ufeff?---[ \t]*\r?\n(.*?)\r?\n---", text, re.S)
    return bool(m) and bool(re.search(r"""(^|[\n{,])\s*(?:\?\s+)?(?:[!&]\S{0,200}\s+){0,3}["']?PermissionRequest["']?\s*(?:#[^\n]*\s*)?:""", m.group(1)))


def _matches(text, base):
    """Is text what base (a sha256 in the project's record) was taken from? Either kind of line ending will do."""
    lf = text.replace("\r\n", "\n")
    return any(hashlib.sha256(t.encode("utf-8", "replace")).hexdigest() == base for t in (lf, lf.replace("\n", "\r\n")))


def limit_problems(root, record):
    """Everything guard:agent-limits fails on, for a project whose record has agentLimits on."""
    opt = _dict(record.get("optIns"))
    if opt.get("agentLimits") is not True:
        return []
    problems, ai = [], _dict(record.get("adapters")).get("ai")
    if opt.get("controlFiles") is not True:
        problems.append("optIns.agentLimits needs optIns.controlFiles: without the owner's review, an agent can change its own limits")
    if not (isinstance(ai, str) and ai in SHIPPED):
        return problems + [f".playbook.json: adapters.ai is {_show(ai)}, not one of {', '.join(SHIPPED)}"]
    for path, copy in SHIPPED[ai].items():
        absent = [p for p in (path, copy) if not os.path.exists(os.path.join(root, p))]
        link = _linked(root, path) or _linked(root, copy)
        if link:
            problems.append(f"{link} is a link, and the owner's review doesn't cover what it points to: put the file itself there")
        elif absent:
            problems.extend(f"{p} is missing: {APPLY}" for p in absent)
        elif not _matches(_read(root, copy), _dict(_dict(record.get("files")).get(copy)).get("base")):
            problems.append(f"{copy} isn't the copy the playbook shipped, so nothing can be compared with it: delete it and {APPLY}")
        else:
            check = claude_problems if ai == "claude" else codex_problems
            problems.extend(check(path, _read(root, path), _read(root, copy)))
    others = other_files(root, SHIPPED[ai])
    for link in dict.fromkeys(filter(None, (_linked(root, f) for f in others))):
        problems.append(f"{link} is a link, and the owner's review doesn't cover what it points to: put the files themselves there")
    for f in others:
        if f.endswith(".md") and not _linked(root, f) and os.path.exists(os.path.join(root, f)) and _answers(_read(root, f)):
            problems.append(f"{f}: remove the PermissionRequest hook: such a hook can answer a permission prompt in the owner's place")
    if _linked(root, ".mcp.json"):
        problems.append(".mcp.json is a link, and the owner's review doesn't cover what it points to: put the file itself there")
    elif os.path.exists(os.path.join(root, ".mcp.json")) and not isinstance(_dict(_parse(_read(root, ".mcp.json"))).get("mcpServers"), dict):
        problems.append(".mcp.json: has no mcpServers object that can be read, so its servers can't be listed: fix it")
    return problems


def _code(s):
    """Text from the config, shown as data."""
    t = re.sub(r"[\x00-\x1f\x7f]", " ", s.replace("`", "'"))
    t = re.sub("[\ud800-\udfff\u200b-\u200f\u202a-\u202e\u2066-\u2069]", "\ufffd", t)
    return f"`{t[:200]}… ({len(t)} characters in all)`" if len(t) > 200 else f"`{t}`"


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


def codex_differences(path, text, shipped_text):
    own, shipped = _lines(text, path), _lines(shipped_text, path)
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
        runs, how = " ".join(x for x in [s.get("command"), *_list(s.get("args"))] if isinstance(x, str)), []
        if runs:
            how.append(_code(runs))
        if isinstance(s.get("url"), str):
            url = re.sub(r"^([\w+.-]+://)[^/\\]*@", r"\1", re.sub(r"(?s)[?#].*$", "", s["url"]))
            how.append(_code(re.sub(r"(?s)^([\w+.-]+://)[^/\\\[]*:(?![0-9]*([/\\]|\Z)).*$", r"\1… (can't be read)", url)))
        if "headersHelper" in s:
            how.append(f"runs {_code(_show(s['headersHelper']))} for its headers")
        if _dict(s.get("env")):
            how.append(f"sets {_code(', '.join(sorted(s['env'])))}")
        out.append(f"server {_code(k)}: {', '.join(how) or 'nothing it runs is named'}")
    return out


def limits_summary(root, record):
    """The Check summary's section (Markdown)."""
    record = _dict(record)
    out, ai, there = [], _dict(record.get("adapters")).get("ai"), lambda p: os.path.exists(os.path.join(root, p))
    if _dict(record.get("optIns")).get("agentLimits") is not True:
        out.append("Off: `optIns.agentLimits` isn't on in `.playbook.json`.")
    elif not (isinstance(ai, str) and ai in SHIPPED):
        out.append(f"`adapters.ai` is {_code(_show(ai))}, which the playbook doesn't know.")
    elif not SHIPPED[ai]:
        out.append(f"Nothing to check: the `{ai}` adapter ships no config.")
    else:
        for path, copy in SHIPPED[ai].items():
            if not there(path) or not there(copy):
                out.append(f"`{path}`: the file or the playbook's copy of it is missing.")
                continue
            own, shipped = _read(root, path), _read(root, copy)
            try:
                diff = codex_differences(path, own, shipped) if ai == "codex" else ["can't be read"] if _parse(own) is None else differences(_parse(own), _dict(_parse(shipped)))
            except RecursionError:
                diff = ["can't be read"]
            out += [f"`{path}`: {d}" for d in diff] or [f"`{path}`: the same as the playbook's."]
            if diff and ai == "claude":
                out.append(f"`{path}`: the types of added settings aren't all checked, and one wrong type can switch off the whole file: `claude doctor` says so.")
    on = _dict(record.get("optIns")).get("agentLimits") is True and isinstance(ai, str) and ai in SHIPPED
    for f in other_files(root, SHIPPED[ai] if on else ()):
        out.append(f"{_code(f)}: not the playbook's, and not read." + (" It outranks the shared settings file." if f.endswith("settings.local.json") else ""))
    if there(".mcp.json"):
        out += [f"`.mcp.json`: {s}" for s in servers(_read(root, ".mcp.json"))]
    return "### The agent's limits\n\n" + "\n".join(f"- {line}" for line in out)
