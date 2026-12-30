#!/usr/bin/env python3
"""guard:own-workflows: the playbook's own .github/workflows/ meet the rules it gives projects (ADR-0002 rule 9). The
hardening rules are the python-service stack's own copy (tests/workflow_rules.py); this adds the older ones: read-only
by default, actions pinned to a commit, no privileged pull request run, and a time limit the runner honours. Run by
scripts/selftest.sh, in quick mode too; scripts/test_own_workflows.py has a bad example for each."""
import glob
import os
import re
import sys

sys.dont_write_bytecode = True
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "adapters/stack/python-service/templates/tests"))
import workflow_rules as rules  # noqa: E402

# Release's publishing job attests the files it publishes. Adding a job here is a security decision.
ID_TOKEN_JOBS = ["release.yml:release"]
SLIM_MINUTES = 15   # ubuntu-slim stops every job here, whatever timeout-minutes says


def problems(file, text):
    out = rules.problems(file, text, ID_TOKEN_JOBS)
    try:
        w = rules.read(text)
    except rules.Unreadable:
        return out
    if not isinstance(w.get("jobs"), dict) or not w.get("on"):
        return out   # reported above as unreadable
    top = w.get("permissions")
    if not isinstance(top, dict) or any(v not in ("read", "none") for v in top.values()):
        out.append(f"{file}: start from read-only `permissions:` above jobs:")
    events = [w["on"]] if isinstance(w["on"], str) else list(w["on"])
    if "pull_request_target" in events:
        out.append(f"{file}: pull_request_target runs outside code with this repository's access")
    for line in text.replace("\r\n", "\n").split("\n"):
        if re.match(r"\s*(- +)?uses: *[^.\s]", line) and not re.search(r"uses: *[\w./-]+@[0-9a-f]{40} +# *v?\d", line):
            out.append(f'{file}: pin to a commit, with "# vX.Y.Z": {line.strip()}')
    for name, job in w["jobs"].items():
        if not isinstance(job, dict) or "uses" in job:
            continue
        at = f'{file}: job "{name}"'
        granted = job.get("permissions", top)
        writes = granted == "write-all" or isinstance(granted, dict) and "write" in granted.values()
        secret = "environment" in job or any(re.search(r"\bsecrets\b", e, re.I) for t in rules.texts([w.get("env"), job]) for e in rules.expressions(t))
        if "pull_request" in events and (writes or secret):
            out.append(f"{at} runs on pull requests with write access or a secret")
        minutes = str(job.get("timeout-minutes", ""))
        if not minutes.isdigit():
            out.append(f"{at} sets no timeout-minutes")
        elif job.get("runs-on") == "ubuntu-slim" and int(minutes) > SLIM_MINUTES:
            out.append(f"{at} asks for {minutes} minutes, and ubuntu-slim stops at {SLIM_MINUTES}")
    return out


def main():
    files = sorted(f for f in glob.glob(os.path.join(ROOT, ".github/workflows/*")) if f.endswith((".yml", ".yaml")))
    found = [] if files else ["no workflows found in .github/workflows/"]
    for f in files:
        with open(f, encoding="utf-8", newline="") as h:
            found += problems(os.path.basename(f), h.read())
    if found:
        sys.exit("\n".join(found))
    print(f"  {len(files)} workflows read")


if __name__ == "__main__":
    main()
