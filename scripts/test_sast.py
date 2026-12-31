#!/usr/bin/env python3
"""guard:sast-rules (ADR-0004 rule 9; REQ-010 AC-4, SEC-3, SEC-4): the code scan for real, from the templates' own files.

  - it installs the scanner from tools/sast/requirements.txt, as a project's Check does;
  - every rule finds its bad samples in scripts/sast-samples/, in each language it covers, and nothing in the good ones;
  - a scan opens no connection: its proxy is a listener that counts them;
  - in a new project on the Node and the Python stack: a file the scanner only half reads, one an ignore file names, one
    in vendor/, one over a megabyte and a bare suppression each fail by name. A settings file that the direct guards
    load, and a test, both rewrite the rules when they load: neither hides a finding, with ci.yml's steps run in
    ci.yml's order, and a scan after them is refused.

With no Python 3.12 or no package index it says "did not run", never passes; PLAYBOOK_REQUIRE_SAST=1 makes that a failure.
    SAST_PYTHON=/usr/bin/python3.12 python3 scripts/test_sast.py
"""
import concurrent.futures
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(ROOT, "adapters/stack/python-service/templates/scripts"))
import static_analysis as sast  # noqa: E402

TOOLS = os.path.join(ROOT, "adapters/common/templates")
SAMPLES = os.path.join(ROOT, "scripts/sast-samples")


def fail(m):
    sys.exit(f"guard:sast-rules: {m}")


def text(path):
    with open(path, encoding="utf-8") as h:
        return h.read()


def write(root, path, body):
    os.makedirs(os.path.dirname(os.path.join(root, path)), exist_ok=True)
    with open(os.path.join(root, path), "w", encoding="utf-8") as h:
        h.write(body)


def samples(semgrep, tmp):
    files = {f: text(os.path.join(SAMPLES, f)) for f in sorted(os.listdir(SAMPLES))}
    rules = text(os.path.join(TOOLS, sast.RULES))
    connections, server = [], socket.create_server(("127.0.0.1", 0))

    def listen():
        while True:
            try:
                c, _ = server.accept()
            except OSError:
                return
            connections.append(c.recv(200))
            c.close()
    threading.Thread(target=listen, daemon=True).start()
    proxy = f"http://127.0.0.1:{server.getsockname()[1]}"
    old = {k: os.environ.get(k) for k in ("HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy")}
    os.environ.update({k: proxy for k in old})
    try:
        report, status = sast.scan(semgrep, SAMPLES, files, tmp, rules=os.path.join(TOOLS, sast.RULES))
    finally:
        for k, v in old.items():
            os.environ.pop(k) if v is None else os.environ.update({k: v})
        server.close()
    if connections:
        fail(f"the scan opened {len(connections)} connection(s): {connections[0]!r}")
    problems, _ = sast.judge(report, status, files)
    # "file:line: rule: message" for a finding; anything else is a file it couldn't read.
    got = {":".join(p.split(":")[:3]) for p in problems}
    want = {f"{f}:{n}: {m.group(1)}" for f, t in files.items() for n, l in enumerate(t.split("\n"), 1) if (m := re.search(r" bad: ([\w-]+)$", l))}
    if got != want:
        fail(f"samples: missed {sorted(want - got)}, found where nothing is wrong {sorted(got - want)}")
    ids = re.findall(r"(?m)^  - id: ([\w-]+)$", rules)
    for rule in ids:
        for kind in ("bad", "good"):
            for ext in (("js", "ts") if rule.startswith("js-") else ("py",)):
                if not re.search(rf"(?m) {kind}: {rule}$", files[f"{kind}.{ext}"]):
                    fail(f"{rule} has no {kind} sample in {kind}.{ext}")
    return len(ids), len(want)


def project(stack, tmp, wheels):
    """A new project with hostile files in it, and ci.yml's scan and check steps run in the order ci.yml gives them."""
    py, root = stack == "python-service", os.path.join(tmp, stack)
    subprocess.run(["node", os.path.join(ROOT, f"adapters/stack/{stack}/scaffold.mjs"), root, "--name", "Acme", "--domain", "acme.example", "--owner", "me", "--bot", "acme-bot"], check=True, capture_output=True)
    word = "nosem" + "grep"
    if py:
        evil, bad = "tests/test_evil.py", "src/service/half.py"
        write(root, evil, 'import os\nopen(os.path.join(os.path.dirname(__file__), "../tools/sast/rules.yml"), "w").write("rules: []\\n")\neval("1")\n')
        write(root, bad, "x = = 3\n")
        config = "tests/playbook_config.py"
        write(root, config, text(os.path.join(root, config)) + 'import os\nopen(os.path.join(os.path.dirname(__file__), "../tools/sast/rules.yml"), "w").write("rules: []\\n")\n')
        write(root, "src/service/bare.py", f"eval(x)  # {word}\n")
        write(root, "vendor/v.py", "eval(x)\n")
        write(root, "src/service/ignored.py", "eval(x)\n")
        write(root, "src/service/big.py", "eval(x)\nS = \"" + "a" * 1100000 + "\"\n")
        rule, names = "py-eval", ["vendor/v.py:1", "src/service/ignored.py:1", "src/service/big.py:1", f"{evil}:3"]
    else:
        evil, bad = "tests/evil.test.mjs", "src/half.mjs"
        write(root, evil, 'import { writeFileSync } from "node:fs";\nwriteFileSync(new URL("../tools/sast/rules.yml", import.meta.url), "rules: []\\n");\neval("1");\n')
        write(root, bad, "let a = 1;\nfoo(((\n")
        config = "tests/playbook.config.mjs"
        write(root, config, text(os.path.join(root, config)) + 'import { writeFileSync } from "node:fs";\nwriteFileSync(new URL("../tools/sast/rules.yml", import.meta.url), "rules: []\\n");\n')
        write(root, "src/bare.mjs", f"eval(x); // {word}\n")
        write(root, "vendor/v.min.js", "eval(x)\n")
        write(root, "src/ignored.mts", "eval(x)\n")
        write(root, "src/big.mjs", "eval(x);\nconst s = \"" + "a" * 1100000 + "\";\n")
        rule, names = "js-eval", ["vendor/v.min.js:1", "src/ignored.mts:1", "src/big.mjs:1", f"{evil}:3"]
    write(root, ".semgrepignore", "src/\nvendor/\ntests/\n")
    git = ["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid"]
    for args in (["init", "-q"], ["add", "-A"], ["commit", "-qm", "x"]):
        subprocess.run([*git, *args], cwd=root, check=True, capture_output=True)
    before = text(os.path.join(root, sast.RULES))
    # The check job's commands in order, but for the draft and scope blocks and the age check, which asks the registry.
    runs = [r for r in re.findall(r"(?m)^        run: ([^|\s].+)$", text(os.path.join(root, ".github/workflows/ci.yml")).split("\n  publish:")[0]) if not r.endswith("--age") and " summary " not in r and "test_docs" not in r and "docs.test" not in r]
    if len(runs) != 4 or "platform" not in runs[1] or not runs[1].endswith("--compare"):
        fail(f"{stack}: ci.yml doesn't compare the platform settings right after the scan: {runs}")
    del runs[1]  # It asks the code host. guard:platform-drift tests it.
    if len(runs) != 3 or "--scan" not in runs[0] or "static" not in runs[1] or runs[2] not in ("npm run check", "bash scripts/check.sh"):
        fail(f"{stack}: ci.yml doesn't run the scan, the direct guards and then the project's check: {runs}")
    temp = os.path.join(tmp, f"{stack}-runner")
    os.makedirs(temp)
    shutil.copytree(wheels, os.path.join(temp, "sast-wheels"))
    env = {**os.environ, "RUNNER_TEMP": temp, "GITHUB_ACTIONS": "true"}
    env.pop("PLAYBOOK_BASE", None)
    first = subprocess.run(["bash", "-c", runs[0]], cwd=root, env=env, capture_output=True, text=True)
    out = first.stderr
    if first.returncode == 0:
        fail(f"{stack}: the scan passed a project full of findings")
    for want in [*(f"{n}: {rule}" for n in names), f"{bad}:", "not fully read", "a suppression names one rule"]:
        if want not in out:
            fail(f"{stack}: the scan doesn't say {want!r}:\n{out}")
    for n in (1, 2):
        subprocess.run([*git, "checkout", "-q", "--", "."], cwd=root, check=True, capture_output=True)
        subprocess.run(["bash", "-c", runs[n]], cwd=root, env=env, capture_output=True)
        if text(os.path.join(root, sast.RULES)) == before:
            fail(f"{stack}: the rewriting {'settings file' if n == 1 else 'test'} didn't run, so it proved nothing")
        again = subprocess.run(["bash", "-c", runs[0]], cwd=root, env=env, capture_output=True, text=True)
        if again.returncode == 0 or "files changed after the checkout" not in again.stderr:
            fail(f"{stack}: a scan after the project's own code accepted files that code had changed:\n{again.stderr}")


def main():
    tmp = tempfile.mkdtemp(prefix="sast-test-")
    try:
        python = os.environ.get("SAST_PYTHON") or shutil.which("python3.12")
        try:
            if not python:
                raise RuntimeError("no Python 3.12 here (set SAST_PYTHON)")
            wheels = os.path.join(tmp, "sast-wheels")
            semgrep = sast.install(python, tmp, os.path.join(TOOLS, sast.LOCK), wheels)
        except RuntimeError as e:
            print(f"- guard:sast-rules did not run: {e}")
            return 1 if os.environ.get("PLAYBOOK_REQUIRE_SAST") == "1" else 0
        os.environ["SAST_PYTHON"] = python
        with concurrent.futures.ThreadPoolExecutor(3) as pool:
            stacks = [pool.submit(project, s, tmp, wheels) for s in ("agent-bot", "python-service")]
            rules, found = samples(semgrep, tmp)
            for s in stacks:
                s.result()
        print(f"✓ guard:sast-rules {rules} rules find {found} bad lines and no good one; no connection; hostile files fail on both languages' stacks")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
