#!/usr/bin/env python3
"""Software bill of materials (core/security/supply-chain.md), as CycloneDX 1.5 JSON in sbom.cdx.json: the packages
in pyproject.toml, the pinned CI steps in .github/workflows/, packages CI installs by name, and each tool installed
from its own npm lockfile (tools/*/package-lock.json, the local interface page's for one), and the code scan's packages
(tools/sast/requirements.txt). No timestamps, so the
same repository always gives the same file and tests/test_sbom.py can compare it on every check.

    python3 scripts/sbom.py            write sbom.cdx.json
    python3 scripts/sbom.py --check    fail if sbom.cdx.json isn't what the repository gives
"""
import base64
import json
import os
import re
import sys
import tomllib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SBOM = "sbom.cdx.json"
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from dependencies import SCAN_LOCK, scan_pins  # noqa: E402


def packages(project, ranges=False):
    """ranges: with optIns.dependencyGuard, an unpinned dependency is recorded as the range it is (no version in its
    purl), so the bill of materials says only what the repository proves."""
    out = []
    for spec in project.get("dependencies", []):
        m = re.match(r"\s*([A-Za-z0-9_.-]+)\s*==\s*([\w.+-]+)\s*$", spec)
        if not m and ranges:
            name = re.split(r"[<>=!~;@ \[]", spec.strip())[0]
            rng = spec.strip()[len(name):].strip() or "*"
            out.append({"type": "library", "bom-ref": f"pkg:pypi/{name.lower()}", "name": name, "version": rng, "purl": f"pkg:pypi/{name.lower()}", "scope": "required", "properties": [{"name": "cdx:pypi:range", "value": rng}]})
            continue
        name, version = (m.group(1), m.group(2)) if m else (re.split(r"[<>=!~; ]", spec.strip())[0], "unpinned")
        out.append({"type": "library", "bom-ref": f"pkg:pypi/{name.lower()}@{version}", "name": name, "version": version, "purl": f"pkg:pypi/{name.lower()}@{version}", "scope": "required"})
    return out


def ci_steps(yaml):
    out = []
    for name, sha, tag in re.findall(r"uses:\s*([\w.-]+/[\w./-]+)@([0-9a-f]{40})(?:\s*#\s*(\S+))?", yaml):
        owner, repo = name.split("/")[:2]
        out.append({"type": "application", "bom-ref": f"pkg:github/{owner}/{repo}@{sha}", "name": name, "version": tag or sha, "purl": f"pkg:github/{owner}/{repo}@{sha}", "scope": "excluded", "properties": [{"name": "cdx:ci:step", "value": "true"}]})
    for name, version in re.findall(r"pip install[^\n]*?\s([A-Za-z0-9_.-]+)==([\w.+-]+)", yaml):
        out.append({"type": "library", "bom-ref": f"pkg:pypi/{name.lower()}@{version}", "name": name, "version": version, "purl": f"pkg:pypi/{name.lower()}@{version}", "scope": "excluded", "properties": [{"name": "cdx:ci:install", "value": "true"}]})
    return out


def tool_lock(lock):
    out = []
    for path, e in ((lock or {}).get("packages") or {}).items():
        if not path or not isinstance(e, dict) or not e.get("version"):
            continue
        name, version = e.get("name") or path.split("node_modules/")[-1], e["version"]
        c = {"type": "library", "bom-ref": f"pkg:npm/{name}@{version}", "name": name, "version": version, "purl": f"pkg:npm/{name}@{version}", "scope": "excluded"}
        m = re.fullmatch(r"sha512-(.+)", str(e.get("integrity", "")))
        if m:
            c["hashes"] = [{"alg": "SHA-512", "content": base64.b64decode(m.group(1)).hex()}]
        c["properties"] = [{"name": "cdx:ci:install", "value": "true"}]
        out.append(c)
    return out


def scan_packages(text):
    """The code scan's lockfile. Each package has a hash per prebuilt file; CI installs one of them."""
    return [{"type": "library", "bom-ref": f"pkg:pypi/{n}@{v}", "name": n, "version": v, "purl": f"pkg:pypi/{n}@{v}", "scope": "excluded", "properties": [{"name": "cdx:ci:install", "value": "true"}]}
            for n, v, _ in scan_pins(text)]


def generate():
    pyproject = os.path.join(ROOT, "pyproject.toml")
    project = tomllib.load(open(pyproject, "rb")).get("project", {}) if os.path.exists(pyproject) else {}
    rec = os.path.join(ROOT, ".playbook.json")
    on = os.path.exists(rec) and (json.load(open(rec)).get("optIns") or {}).get("dependencyGuard") is True
    comps = packages(project, ranges=on)
    wf = os.path.join(ROOT, ".github/workflows")
    for f in sorted(os.listdir(wf)) if os.path.isdir(wf) else []:
        if f.endswith((".yml", ".yaml")):
            comps += ci_steps(open(os.path.join(wf, f)).read())
    tools = os.path.join(ROOT, "tools")
    for d in sorted(os.listdir(tools)) if os.path.isdir(tools) else []:
        lock = os.path.join(tools, d, "package-lock.json")
        if os.path.exists(lock):
            comps += tool_lock(json.load(open(lock)))
    if os.path.exists(os.path.join(ROOT, SCAN_LOCK)):
        comps += scan_packages(open(os.path.join(ROOT, SCAN_LOCK)).read())
    unique = {c["bom-ref"]: c for c in reversed(comps)}
    return {"bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1,
            "metadata": {"component": {"type": "application", "bom-ref": project.get("name", "project"), "name": project.get("name", "project"), "version": project.get("version", "0.0.0")}},
            "components": sorted(unique.values(), key=lambda c: c["bom-ref"])}


def render(bom):
    return json.dumps(bom, indent=2) + "\n"


if __name__ == "__main__":
    text, path = render(generate()), os.path.join(ROOT, SBOM)
    if "--check" in sys.argv:
        if not os.path.exists(path) or open(path).read() != text:
            sys.exit(f"{SBOM} is {'missing' if not os.path.exists(path) else 'out of date'}: run python3 scripts/sbom.py and commit it")
        print(f"{SBOM} is up to date")
    else:
        open(path, "w").write(text)
        print(f"{SBOM}: {len(json.loads(text)['components'])} components")
