#!/usr/bin/env python3
"""guard:own-workflows: the playbook's own .github/workflows/ meet the rules it gives projects (ADR-0002 rule 9). The
hardening rules are the python-service stack's own copy (tests/workflow_rules.py); this adds the older ones: read-only
by default, actions pinned to a commit, no privileged pull request run, and a time limit the runner honours. Run by
scripts/selftest.sh, in quick mode too. It also protects how release files are built and checked (rule 10); scripts/test_own_workflows.py has a bad example for each."""
import glob
import hashlib
import json
import os
import re
import sys

sys.dont_write_bytecode = True
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "adapters/stack/python-service/templates/tests"))
import workflow_rules as rules  # noqa: E402

# Release's publishing job attests the files it publishes. Adding a job here is a security decision.
ID_TOKEN_JOBS = ["release.yml:release"]
# What that job does, step by step, and the fingerprint of the whole job without the actions' versions. It holds the only
# token that can attest and publish, so it fetches no code and runs nothing else. Changing it on purpose: read the
# change as a security decision, then copy the new fingerprint from the failure.
ATTEST_STEPS = ["actions/download-artifact", "Verify the read-only build outputs", "Attest the exact release assets before publication", "Tag and publish"]
ATTEST_JOB = "d8909cd9ceae1ef4c4efa0e915699902b7fa913256add34e36462f37040ecc91"
# The one way to check a downloaded file (BOOTSTRAP.md): each part refuses something the others don't.
REPO = "JPAO25/JPAODevelopment"
VERIFY = ["--repo", REPO, "--signer-workflow", f"{REPO}/.github/workflows/release.yml", "--source-ref", "refs/heads/main", "--deny-self-hosted-runners"]
VERIFY_LINE = f"--repo {REPO} \\\n{{0}}  --signer-workflow {REPO}/.github/workflows/release.yml \\\n{{0}}  --source-ref refs/heads/main --deny-self-hosted-runners"
JPAO_BLOCK = 'asset=jpao-macos-arm64\ngh attestation verify "$asset" ' + VERIFY_LINE.format("") + '\nchmod +x "$asset" && mv "$asset" ~/bin/jpao   # any folder on your PATH'
SKILL_BLOCK = 'for f in *.skill; do\n  gh attestation verify "$f" ' + VERIFY_LINE.format("  ") + ' || echo "DON\'T ADD $f"\ndone'
# Where release files may be built, and the only secrets-free way to do it.
RUNNERS = ("ubuntu-slim", "ubuntu-latest", "ubuntu-24.04-arm", "macos-latest")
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


def fingerprint(job):
    steps = [{**s, **({"uses": s["uses"].split("@")[0]} if "uses" in s else {})} for s in job["steps"]]
    return hashlib.sha256(json.dumps({**job, "steps": steps}, sort_keys=True).encode()).hexdigest()


def release_problems(text):
    """release.yml: only the attesting job can write, and it does only what's on its list (ADR-0002 rule 10)."""
    try:
        w = rules.read(text)
        jobs = {n: j for n, j in w["jobs"].items() if isinstance(j, dict)}
        attest = jobs["release"]
        steps = [s.get("name") or s.get("uses", "a run step with no name").split("@")[0] for s in attest["steps"]]
    except (rules.Unreadable, KeyError, TypeError, AttributeError) as e:
        return [f"release.yml: no `release` job could be read: {e!r}"]
    out = []
    # The attesting job's fingerprint covers the job. Anything above the jobs that reaches into it is refused.
    for k in set(w) - {"name", "on", "permissions", "concurrency", "jobs"}:
        out.append(f"release.yml: a top-level `{k}:` would change what the attesting job runs")
    for t in rules.texts([w]):
        if any(re.search(r"\bsecrets\b", e, re.I) for e in rules.expressions(t)):
            out.append(f"release.yml: no job here takes a secret: {t.strip()[:60]!r}")
    for name, job in jobs.items():
        matrix = (job.get("strategy") or {}).get("matrix") or {}
        include = (matrix.get("include") if isinstance(matrix, dict) and set(matrix) == {"include"} else None) or []
        runners = [m.get("os") for m in include] if job.get("runs-on") == "${{ matrix.os }}" and isinstance(include, list) else [job.get("runs-on")]
        if not runners or any(r not in RUNNERS for r in runners):
            out.append(f'release.yml: job "{name}" runs on {runners}, and release files are built only on {list(RUNNERS)}')
        if "environment" in job or "container" in job or "services" in job or "uses" in job:
            out.append(f'release.yml: job "{name}" uses an environment, a container or another workflow')
        for s in job.get("steps") or []:
            if str(s.get("uses", "")).lower().startswith("actions/checkout@") and {"ref", "repository"} & {str(k).lower() for k in s.get("with") or {}}:
                out.append(f'release.yml: job "{name}" checks out something other than the commit being released')
        granted = job.get("permissions", w.get("permissions"))
        if name != "release" and (not isinstance(granted, dict) or any(v not in ("read", "none") for v in granted.values())):
            out.append(f'release.yml: job "{name}" builds release files, so it can only read the repository')
    if steps != ATTEST_STEPS:
        out.append(f"release.yml: the attesting job runs {steps}, and only {ATTEST_STEPS} may run there")
    elif fingerprint(attest) != ATTEST_JOB:
        out.append(f"release.yml: the attesting job changed. Read it as a security decision, then set ATTEST_JOB in scripts/own_workflows.py to {fingerprint(attest)}")
    return out


def verify_problems(file, md, least=1, blocks=()):
    """Every `gh attestation` in a guide verifies one named file with the whole command, and nothing that could loosen
    it. blocks: commands the guide must show exactly as they are, each as a whole code block."""
    out, found = [], 0
    md = re.sub(r"<!--.*?(?:-->|\Z)", "", md.replace("\r\n", "\n"), flags=re.S)
    shown = [re.sub(r"(?m)^" + m.group(1), "", m.group(3)).rstrip("\n") for m in re.finditer(r"(?ms)^( *)(```|~~~)sh\n(.*?)^\1\2 *$", md)]
    for b in blocks:
        if b not in shown:
            out.append(f"{file}: this command isn't there as a whole code block, word for word:\n{b}")
    for rest in re.split(r"\bgh\s+attestation\s", re.sub(r"\\\n", " ", md))[1:]:
        found += 1
        args = re.split(r" *(?:\|\||&&|[;|`&<>#\n])", rest)[0].split()
        if args[:1] != ["verify"] or len(args) < 2 or args[1].startswith("-") or args[2:] != VERIFY:
            out.append(f"{file}: `gh attestation` needs exactly: verify <file> {' '.join(VERIFY)}; it has {' '.join(args) or 'nothing'}")
    for loose in re.findall(r"\bGH_(?:HOST|REPO|CONFIG_DIR)\b|\bgh\s+at\s|\|\|\s*(?:true|:)(?=\s|$)", md):
        out.append(f"{file}: {loose.strip()!r} can make a check of a release file pass or ask another server")
    if found < least:
        out.append(f"{file}: {found} `gh attestation verify` command(s), and it needs {least}")
    return out


def main():
    files = sorted(f for f in glob.glob(os.path.join(ROOT, ".github/workflows/*")) if f.endswith((".yml", ".yaml")))
    found = [] if files else ["no workflows found in .github/workflows/"]
    for f in files:
        with open(f, encoding="utf-8", newline="") as h:
            found += problems(os.path.basename(f), h.read())
    read = lambda f: open(os.path.join(ROOT, f), encoding="utf-8").read()
    found += release_problems(read(".github/workflows/release.yml"))
    found += verify_problems("BOOTSTRAP.md", read("BOOTSTRAP.md"), 2, (JPAO_BLOCK, SKILL_BLOCK)) + verify_problems("docs/adr/verify-by-hand.md", read("docs/adr/verify-by-hand.md"), 2)
    if "](../../../BOOTSTRAP.md#check-a-skill-file-before-you-add-it)" not in read("adapters/ai/claude/README.md"):
        found.append("adapters/ai/claude/README.md: it doesn't send the reader to BOOTSTRAP.md to check a .skill file")
    if found:
        sys.exit("\n".join(found))
    print(f"  {len(files)} workflows read")


if __name__ == "__main__":
    main()
