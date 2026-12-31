#!/usr/bin/env python3
"""guard:platform-drift (playbook ADR-0004 rule 11): the code host's branch and tag rules, compared with what
config/platform.json declares. Read-only.

    python3 scripts/platform_drift.py --compare              in CI's check job on a pull request, or by the owner
    python3 scripts/platform_drift.py --compare --repo o/r   the same, when the repository can't be read from git

By hand, give it a token that can read the repository: GH_TOKEN=$(gh auth token) python3 scripts/platform_drift.py --compare
"Couldn't read" fails; it's never "matches". In a public repository, or when that can't be read, a run in CI says only
that the settings differ: the log is public, and the detail would tell everyone what's unprotected.
"""
import datetime
import errno
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILE, REGISTER, NO_RULESETS = "config/platform.json", "docs/security/risk-register.md", "platform.rulesets"
BY_HAND_DAYS, ROLES = 92, ["owner", "maintainer", "security reviewer"]
MAX_PAGES, CALL_S, ALL_S = 20, 8, 45
ORDER = f"If it was changed on purpose: change the setting, merge the matching {FILE}, then update the other open branches. If it wasn't, put the setting back."
DIFFER = f"The code host's settings differ from {FILE}. The detail isn't shown here, because others could read it. The owner sees it by running this script on their own machine."


def _is_date(d):
    try:
        return isinstance(d, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", d) is not None and bool(datetime.date.fromisoformat(d))
    except ValueError:
        return False


def _strings(v):
    return isinstance(v, list) and all(isinstance(x, str) for x in v)


def _text(v):
    return isinstance(v, str) and v != ""


def _show(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))


def file_problems(text, today=None):
    """What's wrong with the file itself. text: its content, or None when it isn't there."""
    today = today or datetime.date.today().isoformat()
    if text is None:
        return [f"{FILE} is missing: start it with node scripts/playbook-drift.mjs --playbook <dir> --seed {FILE}"]
    try:
        f = json.loads(text)
    except ValueError as e:
        return [f"{FILE} isn't valid JSON: {e}"]
    if not isinstance(f, dict) or not isinstance(f.get("rulesets"), list) or not isinstance(f.get("byHand"), list):
        return [f'{FILE} holds "rulesets" and "byHand", both lists']
    out, names = [f'{FILE}: unknown key "{k}"' for k in f if k not in ("about", "rulesets", "byHand")], set()
    main = None
    for i, r in enumerate(f["rulesets"]):
        name = r.get("name") if isinstance(r, dict) else None
        at = f"{FILE}: ruleset {i + 1}" + (f" ({name})" if isinstance(name, str) else "")
        if not (isinstance(r, dict) and _text(name) and r.get("target") in ("branch", "tag") and r.get("enforcement") == "active" and _strings(r.get("include")) and r["include"] and _strings(r.get("exclude"))
                and isinstance(r.get("rules"), dict) and r["rules"] and all(isinstance(p, dict) for p in r["rules"].values()) and _text(r.get("bypass"))):
            out.append(f'{at} needs a name, a target (branch or tag), "enforcement": "active", the include and exclude lists, its rules, and in words who may bypass it')
            continue
        out += [f'{at}: unknown key "{k}"' for k in r if k not in ("name", "target", "enforcement", "include", "exclude", "bypass", "rules")]
        if name in names:
            out.append(f"{at} is listed twice")
        names.add(name)
        if main is None and r["target"] == "branch" and {"~DEFAULT_BRANCH", "refs/heads/main"} & set(r["include"]):
            main = r["rules"]
    checks = ((main or {}).get("required_status_checks") or {}).get("required_status_checks")
    if main is None or "pull_request" not in main or not any(isinstance(c, dict) and c.get("context") == "check" for c in (checks if isinstance(checks, list) else [])):
        out.append(f'{FILE} declares no ruleset for main that requires a pull request and the check "check"')
    if not f["byHand"]:
        out.append(f"{FILE}: byHand lists what a read-only token can't see, and it's empty")
    for i, b in enumerate(f["byHand"]):
        at = f"{FILE}: byHand entry {i + 1}"
        if not isinstance(b, dict) or set(b) - {"setting", "role", "date"}:
            out.append(f"{at} holds only a setting, a role and a date")
            continue
        s = b.get("setting")
        if not isinstance(s, str) or not s.strip() or len(s) > 120 or "@" in s:
            out.append(f"{at}: the setting's name, in at most 120 characters, with no person in it")
        if b.get("role") not in ROLES:
            out.append(f"{at}: the role that checked it is one of {', '.join(ROLES)}, never a person's name")
    return out + [f"{FILE}: {x['what']} {x['bad']}" for x in by_hand_items(f, today) if "bad" in x]


def by_hand_items(file, today):
    """The settings checked by hand, as dated items: {what, due} or {what, bad}."""
    out = []
    for b in file.get("byHand") or []:
        if not isinstance(b, dict):
            continue
        what, d = f'the check by hand of "{str(b.get("setting"))[:120]}"', b.get("date")
        if d is None:
            out.append({"what": what, "bad": "has no date: check the setting, then write the day it was right. If your repository or plan doesn't have that setting, remove the entry"})
        elif not _is_date(d):
            out.append({"what": what, "bad": f"has a date that isn't one ({_show(d)[:20]})"})
        elif d > today:
            out.append({"what": what, "bad": f"has a date in the future ({d})"})
        else:
            out.append({"what": f"{what} is due", "due": (datetime.date.fromisoformat(d) + datetime.timedelta(days=BY_HAND_DAYS)).isoformat()})
    return out


_MISSING = object()


def _differences(want, have, at):
    """Where the host's answer differs from what's declared. Only what the file declares is compared, one setting at a
    time. A list of plain values is the same in any order; in a list of objects, each declared one must be there."""
    if isinstance(want, list):
        if not isinstance(have, list):
            return [f"{at} is missing"]
        if not any(isinstance(x, dict) for x in want):
            return [] if sorted(map(_show, want)) == sorted(map(_show, have)) else [f"{at} is {_show(have)}, not {_show(want)}"]
        return [f"{at} has no {_show(w)}" for w in want if not any(not _differences(w, h, "") for h in have)]
    if isinstance(want, dict):
        if not isinstance(have, dict):
            return [f"{at or 'it'} is missing"]
        return [d for k, v in want.items() for d in _differences(v, have.get(k, _MISSING), f"{at}.{k}" if at else k)]
    if type(want) is type(have) and want == have:
        return []
    return [f"{at} is {'undefined' if have is _MISSING else _show(have)}, not {_show(want)}"]


def compare(want, live, default_branch):
    """One declared ruleset against the host's answer for it. "main" and "the default branch" are the same."""
    def refs(names):
        return ["~DEFAULT_BRANCH" if r == f"refs/heads/{default_branch}" else r for r in names]
    names, rules, out = live["conditions"]["ref_name"], {r.get("type"): r.get("parameters") or {} for r in live["rules"]}, []
    if live.get("target") != want["target"]:
        out.append(f"it covers a {live.get('target')}, not a {want['target']}")
    if live.get("enforcement") != want["enforcement"]:
        out.append(f"its enforcement is {live.get('enforcement')}, not {want['enforcement']}")
    out += _differences(refs(want["include"]), refs(names["include"]), "what it covers")
    out += _differences(refs(want["exclude"]), refs(names["exclude"]), "what it leaves out")
    for kind, p in want["rules"].items():
        out += _differences(p, rules[kind], kind) if kind in rules else [f"the rule {kind} is missing"]
    return [f"{want['name']}: {line}" for line in out]


class Unread(Exception):
    pass


class NoPlan(Exception):
    pass


def _ask(get, path, wait):
    for n in (1, 2):
        try:
            status, body = get(path)
            if status == 200:
                return body
            message = body.get("message") if isinstance(body, dict) else ""
            if status == 403 and re.search(r"upgrade to github|make this repository public", str(message), re.I):
                raise NoPlan()
            raise Unread(f"it answered {status}: the repository has moved, so give its new name with --repo" if 300 <= status < 400 else f"it answered {status}")
        except NoPlan:
            raise
        except Exception:   # any failure is tried once more, then told
            if n == 2:
                raise
            time.sleep(wait)


def _why(e):
    if isinstance(e, Unread):
        return str(e)
    reason = getattr(e, "reason", e)
    if isinstance(reason, TimeoutError) or re.search(r"timed out|timeout", str(reason), re.I):
        return "it timed out"
    # Never the library's own words: they may quote the header it refused, and the token with it.
    code = errno.errorcode.get(getattr(reason, "errno", None) or 0, "") or str(reason)
    return f"no answer ({code if re.fullmatch(r'[A-Z][A-Z0-9_]{2,40}', code) else type(reason).__name__})"


def _bypass(live):
    actors = live.get("bypass_actors")
    if not isinstance(actors, list):
        return "not visible to this token"
    return ", ".join(re.sub("  +", " ", f"{a.get('actor_type')} {a.get('actor_id') or ''} ({a.get('bypass_mode')})") for a in actors) or "nobody"


def run(file, record, get, repo, today, register="", ci=True, wait=2):
    """Reads and compares. get(path) returns (status, body) or raises. Returns (code, lines): what may be shown."""
    bad = file_problems(file, today)
    if bad:
        return 1, [f"Problem: {p}" for p in bad]
    f, found, notes, hidden = json.loads(file), [], [], []
    is_open = True   # whether others may read this output, until the host says the repository is private
    try:
        about = _ask(get, f"/repos/{repo}", wait)
        if not isinstance(about, dict) or not isinstance(about.get("private"), bool) or not isinstance(about.get("default_branch"), str):
            raise Unread("its answer about the repository isn't complete")
        is_open, rulesets, page = not about["private"], [], 1
        if about["default_branch"] != "main":
            found.append(f"The default branch is {about['default_branch']}, not main: a ruleset for \"the default branch\" no longer protects main")
        while True:
            if page > MAX_PAGES:
                raise Unread(f"it lists more than {MAX_PAGES} pages of rulesets")
            more = _ask(get, f"/repos/{repo}/rulesets?per_page=100&page={page}", wait)
            if not isinstance(more, list) or not all(isinstance(r, dict) for r in more):
                raise Unread("its list of rulesets isn't a list")
            if not more:
                break
            rulesets, page = rulesets + more, page + 1
        if not rulesets:
            found.append("Couldn't compare: the code host lists no ruleset at all. Either none exists, or this token can't see them")
        for want in f["rulesets"] if rulesets else []:
            same, least = [r for r in rulesets if r.get("name") == want["name"]], None
            if not same:
                found.append(f"{want['name']}: this ruleset is missing")
                continue
            for r in same:
                live = _ask(get, f"/repos/{repo}/rulesets/{r.get('id')}", wait)
                names = ((live.get("conditions") or {}).get("ref_name") or {}) if isinstance(live, dict) else {}
                if not _strings(names.get("include")) or not _strings(names.get("exclude")) or not isinstance(live.get("rules"), list):
                    raise Unread("its answer about a ruleset doesn't say which branches or tags it covers, or its rules")
                d = compare(want, live, about["default_branch"])
                if least is None or len(d) < len(least[0]):
                    least = d, _bypass(live), [x.get("type") for x in live["rules"] if x.get("type") not in want["rules"]]
            found += least[0]
            hidden.append(f"{want['name']}: who may bypass it: {least[1]}. It should be: {want['bypass']}")
            if least[2]:
                notes.append(f"{want['name']}: it also has rules nobody declared: {', '.join(map(str, least[2]))}")
        declared = {w["name"] for w in f["rulesets"]}
        notes += [f"a ruleset nobody declared: {r.get('name')}" for r in rulesets if r.get("name") not in declared]
    except NoPlan:
        # Free private repositories have none. That's a risk the owner accepts for a while, never a match.
        listed = record.get("exceptions")
        for x in listed if isinstance(listed, list) else []:
            if isinstance(x, dict) and x.get("rule") == NO_RULESETS and isinstance(x.get("expires"), str) and x["expires"] >= today:
                risk = next((r for r in re.findall(r"\bR-[0-9]+\b", str(x.get("reason") or "")) if re.search(rf"(?m)^\|\s*{r}\s*\|", register)), None)
                if risk:
                    return 0, [f"Not available: this repository's plan has no rulesets (exception {x.get('id')}, {risk}, until {x['expires']}). Nothing was compared."]
        return 1, [f'Problem: Not available: this repository\'s plan has no rulesets, so nothing protects main. Upgrade the plan, or record a risk in {REGISTER} and an exception in .playbook.json with the rule "{NO_RULESETS}", an expiry, and the risk\'s ID in its reason']
    except Exception as e:   # the program's own or the network's: its words hold no setting
        return 1, [f"Problem: Couldn't read the code host's settings: {_why(e)}. Nothing was compared, so this isn't a match. Run it again; if it lasts, check the token and the host's status page."]
    short = ci and is_open
    if not found:
        rest = ([f"Warning: {DIFFER}"] if notes else []) if short else [f"Warning: {n}" for n in notes] + hidden
        return 0, [f"The code host's settings match {FILE} ({len(f['rulesets'])} rulesets).", *rest]
    return 1, [f"Problem: {DIFFER} {ORDER}"] if short else [*(f"Problem: {x}" for x in found), *(f"Warning: {n}" for n in notes), *hidden, ORDER]


class _Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kw):
        return None


def host(base, token, seconds=CALL_S, limit=ALL_S):
    """The host's API, with this job's token. Redirects aren't followed: the token goes to one host only."""
    opener, until = urllib.request.build_opener(_Stay), time.monotonic() + limit

    def get(path):
        if re.search(r"\s", token or ""):
            raise Unread("GH_TOKEN holds a space or a line break")
        left = min(seconds, until - time.monotonic())
        if left <= 0:
            raise TimeoutError("timed out")
        got = {}

        def work():
            try:
                got["ok"] = call(path, left)
            except Exception as e:   # raised again in the caller's thread
                got["error"] = e
        # The library's own limit is for each read, so a slow trickle could outlast it. This one is for the whole call.
        t = threading.Thread(target=work, daemon=True)
        t.start()
        t.join(left)
        if "error" in got:
            raise got["error"]
        if "ok" not in got:
            raise TimeoutError("timed out")
        return got["ok"]

    def call(path, left):
        head = {"accept": "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "playbook-platform-drift", **({"authorization": f"Bearer {token}"} if token else {})}
        try:
            with opener.open(urllib.request.Request(base + path, headers=head), timeout=left) as r:
                status, text = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, text = e.code, e.read()
        try:
            return status, json.loads(text)
        except ValueError:
            if status == 200:
                raise Unread("its answer isn't JSON") from None
            return status, None
    return get


def _read(f):
    p = os.path.join(ROOT, f)
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as h:
        return h.read()


def main(args):
    named = len(args) == 3 and args[1] == "--repo"
    if args[:1] != ["--compare"] or not (len(args) == 1 or named):
        print("usage: python3 scripts/platform_drift.py --compare [--repo owner/name]", file=sys.stderr)
        return 2
    ci, record = os.environ.get("GITHUB_ACTIONS") == "true", json.loads(_read(".playbook.json") or "{}")
    if ci and (record.get("optIns") or {}).get("platformDrift") is not True:
        print("- guard:platform-drift: off. It waits for optIns.platformDrift in .playbook.json.")
        return 0
    repo = args[2] if named else os.environ.get("GITHUB_REPOSITORY")
    if not repo:
        r = subprocess.run(["git", "remote", "get-url", "origin"], cwd=ROOT, capture_output=True, text=True)
        m = re.search(r"github\.com[:/]([\w.-]+/[\w.-]+?)(?:\.git)?/?$", r.stdout.strip())
        repo = m.group(1) if m else ""
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
        print("Which repository? Give it with --repo owner/name.", file=sys.stderr)
        return 2
    code, lines = run(_read(FILE), record, host(os.environ.get("GITHUB_API_URL") or "https://api.github.com", os.environ.get("GH_TOKEN")), repo,
                      datetime.date.today().isoformat(), register=_read(REGISTER) or "", ci=ci)
    print("\n".join(lines))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as h:
            h.write("\n".join(["### Platform settings", *(f"- {x}" for x in lines), "", ""]))
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
