"""The workflow hardening rules (ADR-0002 rule 9; playbook: core/process/ci-standard.md), used by tests/test_workflows.py
as part of guard:workflows. problems(file, text, id_token_jobs) lists the ways a workflow could be turned against the
project. The Node stacks carry the same rules in tests/workflow-rules.mjs, and both run tests/workflow-cases.json.

There is no YAML library here, so read() takes the plain block style the playbook writes and refuses the rest (anchors,
quoted keys, block content on several lines without | or >): a workflow it can't fully read is itself a problem."""
import json
import re


class Unreadable(Exception):
    pass


# What a script may hold as an expression: values an outsider can't choose. Anything else reaches it through env.
SAFE = {"github.sha", "github.run_id", "github.run_number", "github.run_attempt", "github.repository", "github.repository_owner",
        "github.event.pull_request.number", "github.event.number", "runner.os", "runner.arch", "runner.temp", "job.status"}
# Events someone with no write access can cause, which still run with the repository's own token and secrets.
OUTSIDER = {"issue_comment", "issues", "discussion", "discussion_comment", "workflow_run", "pull_request_target",
            "pull_request_review", "pull_request_review_comment", "fork", "watch", "gollum", "check_run", "check_suite", "status"}
# An action's input that is itself a script or a command line.
SCRIPT_INPUT = re.compile(r"(?:(?<!type)(?<!java)(?<!tran)script|commands?|cmd|(?<!build)(?<!build-)args|entrypoint)$|^run$")
KEY = re.compile(r"([A-Za-z_][A-Za-z0-9_.-]*):(?: +(.*))?$")
# Line breaks other than a newline, and control characters: another reader may see lines here that this one doesn't.
ODD = "\x7f\x85\u2028\u2029\ufeff"


def _uncomment(s):
    quote = ""
    for i, ch in enumerate(s):
        if quote:
            if ch == quote:
                quote = ""
        elif ch in "\"'" and (i == 0 or s[i - 1] in " [{,"):
            quote = ch
        elif ch == "#" and (i == 0 or s[i - 1] == " "):
            return s[:i].rstrip()
    return s.rstrip()


def _split(s, n):
    """The items of a one-line [a, b] or { k: v }: split at commas outside quotes."""
    out, part, quote = [], "", ""
    for ch in s:
        if quote:
            quote = "" if ch == quote else quote
        elif ch in "\"'":
            quote = ch
        elif ch in "[]{}":
            raise Unreadable(f"line {n}: a list or map inside another on one line")
        if ch == "," and not quote:
            out.append(part.strip())
            part = ""
        else:
            part += ch
    if quote:
        raise Unreadable(f"line {n}: an unclosed quote")
    return out + [part.strip()] if part.strip() else out


def _scalar(s, n):
    if s[0] == "[" and s[-1] == "]":
        return [_scalar(x, n) if x else "" for x in _split(s[1:-1], n)]
    if s[0] == "{" and s[-1] == "}":
        out = {}
        for x in _split(s[1:-1], n):
            m = KEY.match(x)
            if not m or not m.group(2) or m.group(1) in out:
                raise Unreadable(f"line {n}: `{x}`")
            out[m.group(1)] = _scalar(m.group(2).strip(), n)
        return out
    if s[0] == '"':
        try:
            v = json.loads(s)
        except ValueError:
            raise Unreadable(f"line {n}: a double-quoted value that isn't plain text") from None
        return v
    if s[0] == "'":
        if len(s) < 2 or s[-1] != "'" or "'" in s[1:-1].replace("''", ""):
            raise Unreadable(f"line {n}: a quoted value that doesn't end")
        return s[1:-1].replace("''", "'")
    if s[0] in "&*!|>%@`[{]}," or ": " in s or s[-1] == ":" or s[:2] in ("- ", "? "):
        raise Unreadable(f"line {n}: `{s[:60]}`")
    return s


def read(text):
    """The workflow as nested dicts, lists and strings. Raises Unreadable on anything outside the plain block style."""
    lines = text.replace("\r\n", "\n").split("\n")
    pos = 0
    for n, line in enumerate(lines, 1):
        if any(ch in ODD or (ch < " " and ch != "\t") for ch in line):
            raise Unreadable(f"line {n}: a control character or an unusual line break")

    def peek():
        """(indent, text) of the next line that says something, or None at the end."""
        nonlocal pos
        while pos < len(lines):
            line = lines[pos]
            body = _uncomment(line.lstrip(" "))
            if body:
                if "\t" in line:
                    raise Unreadable(f"line {pos + 1}: a tab (use spaces)")
                return len(line) - len(line.lstrip(" ")), body
            pos += 1
        return None

    def literal(parent, folded):
        nonlocal pos
        out, inner = [], None
        while pos < len(lines):
            line = lines[pos]
            if line.strip(" "):
                indent = len(line) - len(line.lstrip(" "))
                if indent <= parent:
                    break
                inner = indent if inner is None else inner
                if indent < inner:
                    raise Unreadable(f"line {pos + 1}: a block that changes its indentation")
            out.append(line[inner or 0:])
            pos += 1
        if not folded:
            return "\n".join(out)
        text = ""   # a > block: neighbouring lines are one line; an empty or an indented line keeps its break
        for before, line in zip([""] + out, out):
            text += line if not text else (" " if before and line and before[0] != " " and line[0] != " " else "\n") + line
        return text

    def value(rest, indent, n):
        """What follows a key or a dash at `indent`: a block, one line, or the lines under it."""
        if re.fullmatch(r"[|>][+-]?", rest):
            return literal(indent, rest[0] == ">")
        if rest:
            v = _scalar(rest, n)
            after = peek()
            if after and after[0] > indent:
                raise Unreadable(f"line {pos + 1}: a value that goes on over several lines (use |)")
            return v
        after = peek()
        if after and after[0] > indent:
            return block(after[0])
        return None

    def block(indent):
        nonlocal pos
        out = None
        while True:
            at = peek()
            if not at or at[0] < indent:
                return out
            if at[0] > indent:
                raise Unreadable(f"line {pos + 1}: unexpected indentation")
            n, body = pos + 1, at[1]
            if body == "-" or body.startswith("- "):
                if isinstance(out, dict):
                    return out   # a list at its key's own indentation ends the map inside it
                out = [] if out is None else out
                rest = body[1:].lstrip(" ")
                if KEY.match(rest):
                    inner = indent + len(body) - len(rest)
                    lines[pos] = " " * inner + rest
                    out.append(block(inner))
                else:
                    pos += 1
                    out.append(value(rest, indent, n))
                continue
            m = KEY.match(body)
            if not m:
                raise Unreadable(f"line {n}: `{body[:60]}`")
            if isinstance(out, list):
                return out
            out = {} if out is None else out
            key, rest = m.group(1), (m.group(2) or "").strip()
            if key in out:
                raise Unreadable(f"line {n}: `{key}` twice")
            pos += 1
            after = peek() if not rest else None
            if after and after[0] == indent and (after[1] == "-" or after[1].startswith("- ")):
                out[key] = block(indent)
            else:
                out[key] = value(rest, indent, n)

    tree = block(0)
    if peek():
        raise Unreadable(f"line {pos + 1}: `{lines[pos].strip()[:60]}`")
    if not isinstance(tree, dict):
        raise Unreadable("it isn't a map of keys")
    return tree


def _shape(w, text):
    """Every part the rules look at is where they look for it, here and in the line-by-line checks beside this file."""
    def need(ok, what):
        if not ok:
            raise Unreadable(what)

    def keys(m, where):
        for k in m:
            need(k == k.lower(), f"{where} writes `{k}` with capitals")
    keys(w, "the top level")
    need(isinstance(w.get("jobs"), dict) and w["jobs"], "no jobs found")
    on = w.get("on")
    need(on and (isinstance(on, (str, dict)) or all(isinstance(e, str) for e in on)), "no `on:` found")
    need(w.get("env") is None or isinstance(w["env"], dict), "the top level's env isn't a map")
    for name, job in w["jobs"].items():
        need(isinstance(job, dict), f'job "{name}" is empty')
        need(re.search(rf"^  {re.escape(name)}: *(#.*)?$", text, re.M), f'job "{name}" is not indented two spaces')
        keys(job, f'job "{name}"')
        need(job.get("env") is None or isinstance(job["env"], dict), f'job "{name}": env isn\'t a map')
        need(isinstance(job.get("steps"), list) if "uses" not in job else "steps" not in job, f'job "{name}" has no steps')
        for step in job.get("steps") or []:
            need(isinstance(step, dict), f'job "{name}" has a step that isn\'t a map')
            keys(step, f'a step of job "{name}"')
            need(("run" in step) != ("uses" in step), f'job "{name}" has a step that neither runs a script nor uses an action')
            for k in ("env", "with"):
                need(step.get(k) is None or isinstance(step[k], dict), f'a step of job "{name}": {k} isn\'t a map')
            for k in ("run", "uses"):
                need(k not in step or isinstance(step[k], str), f'a step of job "{name}": {k} isn\'t text')
        for p in (job.get("permissions", {}), w.get("permissions", {})):
            need(isinstance(p, dict) and all(isinstance(v, str) for v in p.values()) or p in ("read-all", "write-all"), f'job "{name}": permissions can\'t be read')


KEYWORDS = {"then", "do", "else", "elif", "if", "while", "until", "!", "{", "exec", "command", "time", "sudo", "env", "nohup"}
HEREDOC = re.compile(r"(?<!<)<<(-?) *\\?[\"']?([A-Za-z_][A-Za-z0-9_]*)")


def _no_heredocs(script):
    """The script without the bodies of its heredocs: they are text, not commands."""
    out, lines, n = [], script.split("\n"), 0
    while n < len(lines):
        out.append(lines[n])
        n += 1
        for dash, end in HEREDOC.findall(out[-1]):
            at = next((i for i in range(n, len(lines)) if (lines[i].lstrip("\t") if dash else lines[i]) == end), None)
            n = n if at is None else at + 1
    return "\n".join(out)


def commands(script):
    """The commands of a shell script as word lists, with comments, leading VAR=x and keywords left out. A quoted word
    keeps its quotes, so text inside an echo isn't a command; one inside "$(...)" is."""
    out, words, word, quote, outer, comment, escaped = [], [], "", "", [], False, False

    def end():
        nonlocal words
        while words and (words[0] in KEYWORDS or words[0] == "timeout" or re.match(r"[A-Za-z_][A-Za-z0-9_]*=", words[0])):
            timed, words = words[0] == "timeout", words[1:]
            while timed and words and words[0].startswith("-"):
                words = words[2 if words[0] in ("-k", "-s", "--kill-after", "--signal") else 1:]
            words = words[1:] if timed else words
        if words:
            out.append(words)
        words = []
    for ch in re.sub(r"\\\n", " ", _no_heredocs(script)) + "\n":
        if comment and ch != "\n":
            continue
        comment = False
        if escaped:
            word, escaped = word + ch, False
        elif ch == "\\" and quote != "'":
            word, escaped = word + ch, True
        elif quote and not (quote == '"' and ch == "(" and word.endswith("$")):
            word += ch
            quote = "" if ch == quote else quote
        elif ch in " \t\n;&|()`":
            if word:
                words.append(word)
            word = ""
            if ch not in " \t":
                end()
            if ch == "(":
                outer.append(quote)
                quote = ""
            elif ch == ")" and outer:
                quote = outer.pop()
        elif ch == "#" and not word:
            comment = True
        else:
            word += ch
            quote = ch if ch in "\"'" else ""
    if word:
        words.append(word)
    end()
    return out


def pushes(script):
    """A live `git push`: not in a comment, an echo or a word of its own."""
    for words in commands(script):
        if words[0] != "git":
            continue
        rest = words[1:]
        while rest and rest[0].startswith("-"):
            rest = rest[2 if rest[0] in ("-C", "-c", "--git-dir", "--work-tree", "--namespace") else 1:]
        if rest and rest[0] == "push":
            return True
    return False


def texts(x):
    if isinstance(x, dict):
        for v in x.values():
            yield from texts(v)
    elif isinstance(x, list):
        for v in x:
            yield from texts(v)
    elif isinstance(x, str):
        yield x


def expressions(text):
    """What stands inside each ${{ }}; a }} in a quoted string doesn't end it, and one never closed runs to the end."""
    out, i = [], text.find("${{")
    while i >= 0:
        j, quoted = i + 3, False
        while j < len(text) and (quoted or not text.startswith("}}", j)):
            quoted ^= text[j] == "'"
            j += 1
        out.append(text[i + 3:j].strip())
        i = text.find("${{", j)
    return out


# Who started a run, and who re-ran it: as an expression, and as a name every script has.
STARTED = (r"github(?:\.actor(?:_id)?|\[ *'actor(?:_id)?' *\]|\.event\.sender\.(?:login|id))(?![A-Za-z0-9_])", ["GITHUB_ACTOR", "GITHUB_ACTOR_ID"])
RERAN = (r"github(?:\.triggering_actor|\[ *'triggering_actor' *\])(?![A-Za-z0-9_])", ["GITHUB_TRIGGERING_ACTOR"])
A_TEST = re.compile(r"(?:^|[;&|(!{]|\b(?:if|then|while|until|do|else|elif)\s)\s*(?:\[\[?|test|case|e?grep)\s|[!=]=|\.includes\(")


def _checks(job, top_env, who):
    """True when the job decides something by who that is: in an `if:`, or on a line of a script that tests it. Leaving
    out a bot's own runs ('name[bot]') doesn't count; letting one in does."""
    expr, names = who
    bot = re.compile(rf"{expr} *!= *'[^']*\[bot\]'|'[^']*\[bot\]' *!= *{expr}|! *(?:endsWith|contains)\( *{expr} *, *'[^']*\[bot\]' *\)", re.I)
    steps = job.get("steps") or []
    if any(re.search(expr, bot.sub("", str(x.get("if") or "")), re.I) for x in [job, *steps]):
        return True
    for step in steps:
        env = {**(top_env or {}), **(job.get("env") or {}), **(step.get("env") or {})}
        mine = names + [k for k, v in env.items() if isinstance(v, str) and re.fullmatch("[A-Za-z0-9_]+", k) and any(re.fullmatch(expr, e, re.I) for e in expressions(v))]
        named = re.compile(r"(?:\$\{?|process\.env\.)(?:%s)(?![A-Za-z0-9_])%s" % ("|".join(mine), r"|context\.actor(?![A-Za-z0-9_])" if who is STARTED else ""))
        no_bot = re.compile(rf"[\"']?(?:{named.pattern})[^\s\"']*[\"']? *!==? *[\"']?[^\s\"']*\[bot\][\"']?")
        for script in [step.get("run"), *(step.get("with") or {}).values()]:
            for line in (script if isinstance(script, str) else "").split("\n"):
                if A_TEST.search(line) and named.search(no_bot.sub("", line)):
                    return True
    return False


# The pull request's own copy of the scope script, by any of its usual names.
PR_SCOPE = re.compile(r"(?:(?:\./|\$\{?(?:GITHUB_WORKSPACE|PWD)\}?/)?scripts/|\./)?check-scope\.sh")
SHELL = re.compile(r"(?:/[a-z/]+/)?(?:bash|sh)|source|\.")


def runs_pr_scope(script):
    for words in commands(script):
        plain = [re.sub("[\"']", "", x) for x in words]
        if SHELL.fullmatch(plain[0]):
            plain = plain[1:]
            while plain and plain[0].startswith("-"):
                plain = [] if plain[0] == "-n" else plain[2 if plain[0].endswith("o") else 1:]   # -n only reads it
        if plain and PR_SCOPE.fullmatch(plain[0]):
            return True
    return False


def problems(file, text, id_token_jobs=()):
    text = text.replace("\r\n", "\n")
    try:
        w = read(text)
        _shape(w, text)
    except Unreadable as e:
        return [f"{file}: can't be fully read, so nothing vouches for it: {e}. Write it in the playbook's plain style"]
    out = []
    on = w["on"]
    events = {on} if isinstance(on, str) else set(on)
    outside = sorted(events & OUTSIDER)
    if w.get("permissions") == "write-all":
        out.append(f"{file}: `write-all` at the top gives every job every permission: name what each job needs")
    for name, job in w["jobs"].items():
        at = f'{file}: job "{name}"'
        add = lambda what: out.append(f"{at} {what}")
        granted = job.get("permissions", w.get("permissions"))
        if job.get("permissions") == "write-all":
            add("has `write-all`: name the permissions it needs")
        id_token = granted == "write-all" or isinstance(granted, dict) and granted.get("id-token") == "write"
        if id_token and f"{file}:{name}" not in id_token_jobs:
            add(f"can prove it is this project to other services (`id-token: write`, its own or inherited from the top): take it away, or name \"{file}:{name}\" in the project's idTokenJobs")
        steps = job.get("steps") or []
        scripts = []
        for d in (w.get("defaults"), job.get("defaults")):
            scripts += [("shell:", t) for r in ([d.get("run")] if isinstance(d, dict) else []) if isinstance(r, dict) for t in [r.get("shell")]]
        for step in steps:
            scripts += [("run:", step.get("run")), ("shell:", step.get("shell"))]
            scripts += [(f"a script input ({k})", v) for k, v in (step.get("with") or {}).items() if SCRIPT_INPUT.search(k.lower())]
        for where, script in scripts:
            how = "Check it in a step of its own first, or read it from env: if the action's script can" if "input" in where else 'Pass it through env:, and use "$NAME"'
            for e in expressions(script) if isinstance(script, str) else []:
                if e not in SAFE:
                    add(f"puts ${{{{ {e} }}}} straight into {where} (whoever chooses that value can run commands). {how}")
        for step in steps:
            given = {k.lower(): v for k, v in (step.get("with") or {}).items()}
            if (step.get("uses") or "").lower().startswith("actions/checkout@") and str(given.get("persist-credentials", "")).lower() != "false" \
                    and not any(pushes(s.get("run") or "") for s in steps):
                add("checks out without `persist-credentials: false`: the token stays on disk for every later step, and this job doesn't push")
            if runs_pr_scope(step.get("run") or ""):
                add("runs the pull request's own scripts/check-scope.sh, which could shrink its own check: run the base's copy (git show HEAD^1:scripts/check-scope.sh)")
        if outside:
            writes = granted is None or granted == "write-all" or isinstance(granted, dict) and "write" in granted.values()
            held = [w.get("env") or {}, job]
            secret = "environment" in job or "secrets" in job or any(
                re.search(r"\bsecrets\b", re.sub(r"\bsecrets(?:\.github_token\b|\[ *'github_token' *\])", "", e, flags=re.I), re.I) for t in texts(held) for e in expressions(t))
            if writes or secret:
                add(f"can be started by anyone ({', '.join(outside)}) and has {'write access' if writes else 'a secret'}: split that part into a job an outsider can't start")
        if _checks(job, w.get("env"), STARTED) and not _checks(job, w.get("env"), RERAN):
            add("checks who started it, not who re-ran it: compare github.triggering_actor too (a re-run keeps the first person's name)")
    return out
