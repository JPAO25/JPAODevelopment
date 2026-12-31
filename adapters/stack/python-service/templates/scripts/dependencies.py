"""Dependencies are exact, locked, from the registry, and old enough (playbook: core/security/supply-chain.md;
ADR-0001 rule 8 and D1). Everything here waits for optIns.dependencyGuard.

guard:dependencies (offline, tests/test_dependencies.py):
  - every dependency in pyproject.toml ([project] dependencies and optional-dependencies) is pinned: name==X.Y.Z;
  - requirements.txt (the lock: pip-compile --generate-hashes, or uv export) pins every package with ==, carries a
    --hash=sha256 for each, and names no index but INDEX (no other --index-url, --extra-index-url, --find-links, URL,
    path or -e line);
  - with docs/architecture/tech-stack.md (a seed file), every direct dependency has a row whose first cell is its name;
  - each tool installed from its own npm lockfile (tools/<name>/package.json and package-lock.json, the playbook's):
    exact versions, and every lock entry resolved from NPM_REGISTRY with a sha512 integrity hash.
guard:dependency-age (CI, a step of the required check job):
  python3 scripts/dependencies.py --age
  reads, from INDEX whatever pip.conf or requirements.txt say, the upload time of every requirements.txt pin that's new
  against $PLAYBOOK_BASE, and fails when younger than MIN_DAYS (MIN_DAYS_INSTALL_SCRIPT for a release with no wheel,
  which runs code to build). A network error fails it. A security patch that can't wait gets an expiring exception in
  .playbook.json: {"rule": "dependency-age:<name>@<version>", ...}.
The code scan's lockfile (tools/sast/requirements.txt) is held to the same rules in both guards, with one index and no
other option.
"""
import datetime
import json
import os
import re
import shlex
import subprocess
import sys
import tomllib
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = "https://pypi.org/simple"
NPM_REGISTRY = "https://registry.npmjs.org"
PYPI_JSON = "https://pypi.org/pypi"
SCAN_LOCK = "tools/sast/requirements.txt"
MIN_DAYS, MIN_DAYS_INSTALL_SCRIPT = 14, 30
NAME = r"[A-Za-z0-9][A-Za-z0-9._-]*"
EXACT = re.compile(rf"\s*({NAME})(\[[^\]]*\])?\s*==\s*(\d+(?:\.\d+)*(?:[a-z0-9.+-]*)?)\s*(;.*)?")


def norm(name):
    return re.sub(r"[-_.]+", "-", name).lower()


def requirement_lines(text):
    """Logical lines: continuations joined, comments dropped."""
    out, cur = [], ""
    for raw in text.splitlines():
        line = re.sub(r"(^|\s)#.*$", "", raw).rstrip()  # as pip strips comments: a # at the start or after any space
        if line.endswith("\\"):
            cur += line[:-1] + " "
            continue
        cur += line
        if cur.strip():
            out.append(cur.strip())
        cur = ""
    if cur.strip():
        out.append(cur.strip())
    return out


def pins(text):
    """[(name, version)] from requirements.txt."""
    out = []
    for l in requirement_lines(text):
        m = EXACT.match(l.split(" --hash")[0])
        if m:
            out.append((norm(m.group(1)), m.group(3)))
    return out


def offline_problems(pyproject, requirements, tech_stack):
    out, direct = [], []
    proj = (pyproject or {}).get("project", {})
    specs = list(proj.get("dependencies", []))
    for group in proj.get("optional-dependencies", {}).values():
        specs += list(group)
    for spec in specs:
        m = EXACT.fullmatch(spec)
        if not m:
            out.append(f'pyproject.toml: "{spec}" isn\'t pinned to one version from the index (write name==X.Y.Z)')
        else:
            direct.append(norm(m.group(1)))
    if specs or requirements is not None:
        if requirements is None:
            out.append("requirements.txt is missing: lock the dependencies with hashes (pip-compile --generate-hashes)")
        else:
            locked = set()
            for l in requirement_lines(requirements):
                if l.startswith("-"):
                    # Every option on the line, as pip reads it: a second one can't ride along unseen.
                    toks = shlex.split(l)
                    i = 0
                    while i < len(toks):
                        t = toks[i]
                        opt, _, val = t.partition("=")
                        if opt in ("--index-url", "-i") or (opt.startswith("-i") and len(opt) > 2 and not opt.startswith("--")):
                            if opt.startswith("-i") and len(opt) > 2 and opt != "-i":
                                val = opt[2:]
                            elif not val:
                                i += 1
                                val = toks[i] if i < len(toks) else ""
                            if val.rstrip("/") != INDEX:
                                out.append(f"requirements.txt: --index-url {val} isn't {INDEX}")
                        elif opt in ("--require-hashes", "--only-binary", "--prefer-binary"):
                            if opt == "--only-binary" and not val:
                                i += 1
                        else:
                            out.append(f"requirements.txt: {opt} reaches past the index or past the lock")
                        i += 1
                    continue
                m = EXACT.match(l.split(" --hash")[0])
                if not m or "://" in l.split(" --hash")[0] or " @ " in l:
                    out.append(f'requirements.txt: "{l[:60]}" isn\'t name==version from the index')
                    continue
                if not re.search(r"--hash[= ]sha256:[0-9a-f]{64}", l):
                    out.append(f"requirements.txt: {m.group(1)}=={m.group(3)} has no --hash=sha256")
                locked.add(norm(m.group(1)))
            for d in direct:
                if d not in locked:
                    out.append(f"{d}: in pyproject.toml but not in requirements.txt (lock it again)")
    if tech_stack is not None:
        for d in direct:
            if not re.search(rf"^\|\s*`?{re.escape(d)}`?\s*\|", tech_stack, re.M | re.I):
                out.append(f"{d}: no row in docs/architecture/tech-stack.md (what it is for, and who maintains it)")
    return out


PIN = re.compile(r"([A-Za-z0-9][\w.-]*)==(\d[\w.+!-]*)((?: --hash=sha256:[0-9a-f]{64})*)")


def scan_lock_problems(text):
    """The code scan's lockfile: every line is name==version with a sha256 hash, from INDEX. No other option, index or URL."""
    if text is None:
        return [f"{SCAN_LOCK} is missing"]
    # The installer ends a line at more characters than this reader does, so one could hide a package in a comment.
    odd = re.search(r"[^\t\n\x20-\x7e]", text.replace("\r\n", "\n"))
    if odd:
        return [f"{SCAN_LOCK}: holds a character that isn't plain text (code {ord(odd.group())}), which could hide a package"]
    out, seen = [], set()
    for l in (" ".join(x.split()) for x in requirement_lines(text)):
        if l.rstrip("/") == f"--index-url {INDEX}":
            continue
        m = PIN.fullmatch(l)
        if not m:
            out.append(f'"{l[:80]}" reaches past the one index, {INDEX}' if l.startswith("-") else f'"{l[:80]}" isn\'t name==version with sha256 hashes from the index')
            continue
        name = norm(m.group(1))
        if not m.group(3):
            out.append(f"{name}=={m.group(2)} has no --hash=sha256")
        if name in seen:
            out.append(f"{name} is there twice")
        seen.add(name)
    if not seen:
        out.append("no package in it")
    return [f"{SCAN_LOCK}: {m}" for m in out]


def scan_pins(text):
    """[(name, version, hashes)] of the code scan's lockfile."""
    found = (PIN.fullmatch(" ".join(l.split())) for l in requirement_lines(text or ""))
    return [(norm(m.group(1)), m.group(2), frozenset(re.findall(r"sha256:([0-9a-f]{64})", m.group(3)))) for m in found if m]


def new_pins(text, base):
    """New against the base: another version, or a hash that wasn't there."""
    had = {(n, v): h for n, v, h in scan_pins(base)}
    return [(n, v) for n, v, h in scan_pins(text) if (n, v) not in had or h - had[(n, v)]]


def age_problems(entries, meta, now, allowed=()):
    """entries: [(name, version)]. meta(name, version) -> PyPI's release JSON, raising on a network error."""
    out = []
    for name, version in entries:
        rid = f"{name}@{version}"
        try:
            doc = meta(name, version)
            files = doc.get("urls") or []
            times = [datetime.datetime.fromisoformat(f["upload_time_iso_8601"].replace("Z", "+00:00")) for f in files if f.get("upload_time_iso_8601")]
        except Exception as e:  # a network error is a failure, never a pass
            out.append(f"{rid}: couldn't read its upload time from {PYPI_JSON} ({e}): a check that didn't run isn't a pass")
            continue
        if not times or len(times) < len(files):
            out.append(f"{rid}: {PYPI_JSON} has no upload time for it")
            continue
        # The newest file: PyPI accepts new files for an old release, and a new file is new code.
        first = max(times)
        script = not any(f.get("packagetype") == "bdist_wheel" for f in files)
        need = MIN_DAYS_INSTALL_SCRIPT if script else MIN_DAYS
        days = (now - first).total_seconds() / 86400
        if days < need and rid not in allowed:
            out.append(f"{rid}: uploaded {days:.1f} days ago, under {need}{' (no wheel: it builds from source)' if script else ''}. Wait, or add an expiring exception \"dependency-age:{rid}\" (a security patch only)")
    return out


def tool_problems(tools):
    """tools: [(dir, package.json, package-lock.json)] as parsed JSON (None when missing)."""
    out = []
    for d, pkg, lock in tools:
        for name, ver in ((pkg or {}).get("dependencies") or {}).items():
            if not re.fullmatch(r"\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?", str(ver)):
                out.append(f"{d}package.json: {name} {ver} isn't one exact version")
        if lock is None:
            out.append(f"{d}package-lock.json is missing")
            continue
        for path, e in (lock.get("packages") or {}).items():
            if not path or not isinstance(e, dict) or e.get("link"):
                continue
            name = e.get("name") or path.split("node_modules/")[-1]
            want = f"{NPM_REGISTRY}/{name}/-/{name.split('/')[-1]}-{e.get('version')}.tgz"
            if e.get("resolved") != want:
                out.append(f"{d}{name}@{e.get('version')}: resolved from {e.get('resolved') or 'nowhere'}, not {want}")
            if not re.fullmatch(r"sha512-[A-Za-z0-9+/=]+", str(e.get("integrity", ""))):
                out.append(f"{d}{name}@{e.get('version')}: no sha512 integrity hash in package-lock.json")
    return out


def tools_here():
    base = os.path.join(ROOT, "tools")
    out = []
    for d in sorted(os.listdir(base)) if os.path.isdir(base) else []:
        if os.path.exists(os.path.join(base, d, "package.json")):
            lock = read(f"tools/{d}/package-lock.json")
            out.append((f"tools/{d}/", json.loads(read(f"tools/{d}/package.json")), json.loads(lock) if lock else None))
    return out


def read(rel):
    p = os.path.join(ROOT, rel)
    return open(p, encoding="utf-8").read() if os.path.exists(p) else None


def project():
    record = json.loads(read(".playbook.json") or "{}")
    pp = read("pyproject.toml")
    return {"record": record, "on": (record.get("optIns") or {}).get("dependencyGuard") is True,
            "pyproject": tomllib.loads(pp) if pp else {}, "requirements": read("requirements.txt"), "tech_stack": read("docs/architecture/tech-stack.md"),
            "tools": tools_here(), "scan_lock": read(SCAN_LOCK)}


def pypi_meta(name, version):
    # The fixed index, never the project's settings: pip.conf and requirements.txt index lines are ignored here.
    with urllib.request.urlopen(f"{PYPI_JSON}/{name}/{version}/json", timeout=20) as r:
        return json.load(r)


def main():
    p = project()
    if not p["on"]:
        print("- guard:dependency-age did not run: optIns.dependencyGuard isn't true")
        return 0
    # Tells the workflow whether to set the code scan up at all.
    if (p["record"].get("optIns") or {}).get("staticAnalysis") is True and os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as h:
            h.write("scan=true\n")
    # On every event: the code scan installs from this file only when this step passed.
    lock = scan_lock_problems(p["scan_lock"]) if p["scan_lock"] is not None else []
    if lock:
        for m in lock:
            print(f"guard:dependencies: {m}", file=sys.stderr)
        return 1
    base = os.environ.get("PLAYBOOK_BASE")
    event = os.environ.get("GITHUB_EVENT_NAME")
    if not base and event and event != "pull_request":
        # In CI, only a pull request has a base to compare with; its check already read every new pin before the merge.
        print(f"- guard:dependency-age did not run on {event}: the pull request that brought each pin checked it")
        return 0

    def at_base(path):
        """The file at the base, or "" when there's no base or no such file there: then every pin is new."""
        r = subprocess.run(["git", "show", f"{base}:{path}"], cwd=ROOT, capture_output=True, text=True) if base else None
        return r.stdout if r and r.returncode == 0 else ""
    had = set(pins(at_base("requirements.txt")))
    today = datetime.date.today().isoformat()
    allowed = {e["rule"][len("dependency-age:"):] for e in p["record"].get("exceptions", [])
               if isinstance(e, dict) and str(e.get("rule", "")).startswith("dependency-age:") and str(e.get("expires", "")) >= today}
    new = [x for x in pins(p["requirements"] or "") if x not in had]
    new += [x for x in new_pins(p["scan_lock"], at_base(SCAN_LOCK)) if x not in new]
    problems = age_problems(new, pypi_meta, datetime.datetime.now(datetime.timezone.utc), allowed)
    for m in problems:
        print(f"guard:dependency-age: {m}", file=sys.stderr)
    print(f"guard:dependency-age: {len(new)} new pin(s) against {base or 'no base'}, {len(problems)} too young or unreadable")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main() if sys.argv[1:] == ["--age"] else "usage: python3 scripts/dependencies.py --age")
