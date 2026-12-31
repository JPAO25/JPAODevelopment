"""Workflow guard (core/process/ci-standard.md): read-only by default, every action pinned to a commit SHA with its
version, no pull_request_target, nothing that can push or holds a secret on a pull request, a timeout on every job,
and Check never skipped for a draft and cancelling superseded runs."""
import json
import os
import re
import subprocess
import tempfile
import unittest

from tests import playbook_config as C
from tests import workflow_rules

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, ".github/workflows")
FILES = sorted(f for f in os.listdir(D) if f.endswith((".yml", ".yaml"))) if os.path.isdir(D) else []


def no_comments(y):
    return "\n".join(re.sub(r"(^|\s)#.*$", "", line) for line in y.split("\n"))


def jobs(y):
    out, name = {}, None
    after = y.split("\njobs:\n", 1)[1] if "\njobs:\n" in y else ""
    for line in after.split("\n"):
        m = re.match(r"^  ([\w-]+):\s*$", line)
        if m:
            name = m.group(1)
            out[name] = ""
        elif name and (line.startswith("    ") or not line.strip()):
            out[name] += line + "\n"
        elif line and not line.startswith(" "):
            break
    return out


NOT_DRAFT = "steps.draft.outputs.draft != 'true'"
# The first step, line for line as the playbook's ci.yml has it: a version that always answers "draft", or treats a
# failed call as one, would leave every pull request untested.
DRAFT_STEP = [
    "- name: Still a draft?",
    "id: draft",
    "if: github.event_name == 'pull_request' && github.event.action != 'ready_for_review'",
    "env:",
    "GH_TOKEN: ${{ github.token }}",
    "PR_URL: ${{ github.event.pull_request.url }}",
    "run: |",
    "if curl -fsS --max-time 15 -H \"authorization: Bearer $GH_TOKEN\" -H \"accept: application/vnd.github+json\" \"$PR_URL\" | grep -Eq '\"draft\": *true'; then",
    "echo \"draft=true\" >> \"$GITHUB_OUTPUT\"; echo \"**Still a draft:** nothing was tested. The tests run when it's marked ready.\" >> \"$GITHUB_STEP_SUMMARY\"",
    "else echo \"draft=false\" >> \"$GITHUB_OUTPUT\"; fi",
]


def steps(body):
    """Split only at the steps' own indentation: a "- " inside a run: | block isn't a step."""
    body = re.sub(r"\A.*?^    steps:[ \t]*\n", "", body, count=1, flags=re.S | re.M)
    first = re.search(r"^( *)- ", body, re.M)
    if not first:
        return []
    return [s for s in re.split(r"\n(?= {%d}- )" % len(first.group(1)), body) if re.match(r"^\s*- ", s)]


def waits(step):
    """True when the step's if: starts with NOT_DRAFT, alone or joined by && to conditions of its own. An || outside
    brackets could switch the step back on for a draft."""
    m = re.search(r"^\s*(?:- )?if:[ \t]*(.*?)[ \t]*$", step, re.M)
    c, was = re.sub(r"^\$\{\{\s*(.*?)\s*\}\}$", r"\1", m.group(1)) if m else "", None
    while was != c:
        was, c = c, re.sub(r"\([^()]*\)", "x", c)
    return c == NOT_DRAFT or (c.startswith(NOT_DRAFT + " && ") and "||" not in c)


def draft_problems(y):
    """GitHub counts a skipped required check as passed. On a past project, a job-level if on the event's draft flag,
    with runs that cancel each other, let two pull requests merge with nothing tested. So the job always starts, its
    first step reads the pull request's draft state as it is now, and every later step waits on that."""
    head, _, body = jobs(no_comments(y)).get("check", "").partition("    steps:\n")
    all_steps, out = steps(body), []
    cond = re.search(r"^    if:[ \t]*(.*)$", head, re.M)
    if cond and not re.fullmatch(r"github\.event_name != 'push' \|\| github\.actor != '[^']+\[bot\]'", cond.group(1).strip()):
        out.append("the check job's only if: is the one that leaves out the bot's own pushes: a skipped required check counts as passed")
    if re.search(r"^    needs:", head, re.M):
        out.append("the check job needs no other job: if that one fails, this one is skipped, and counts as passed")
    if [line.strip() for line in (all_steps or [""])[0].split("\n") if line.strip()] != DRAFT_STEP:
        out.append("the check job's first step must be \"Still a draft?\" exactly as in the playbook's ci.yml")
    for s in all_steps[1:]:
        if not waits(s):
            out.append(f"start this step's condition with `if: {NOT_DRAFT}` (add conditions of its own after &&): {s.strip().splitlines()[0]}")
    return out


class Workflows(unittest.TestCase):
    def test_guard_workflows_each_workflow(self):
        for f in FILES:
            raw = open(os.path.join(D, f)).read()
            y = no_comments(raw)
            with self.subTest(workflow=f):
                self.assertRegex(y.split("\njobs:")[0], r"(?m)^permissions:\s*(\{\}|\n\s+contents:\s*read)", "start from permissions: contents: read")
                for line in raw.split("\n"):
                    if re.match(r"^\s*-?\s*uses:\s*[^.\s]", line):
                        self.assertRegex(line, r"uses:\s*[\w./-]+@[0-9a-f]{40}\s+#\s*v?\d", f"pin to a SHA with '# vX.Y.Z': {line.strip()}")
                self.assertNotIn("pull_request_target", y)
                for name, body in jobs(y).items():
                    self.assertRegex(body, r"timeout-minutes:\s*\d+", f"job {name} sets timeout-minutes")
                    if "pull_request" in y:
                        self.assertNotRegex(body, r"contents:\s*write|\$\{\{(?:(?!\}\}).)*\bsecrets\b|^\s*secrets:\s*inherit", f"job {name} on a pull request can push or holds a secret")

    @unittest.skipUnless("ci.yml" in FILES, "no ci.yml")
    def test_guard_workflows_check_is_never_skipped_for_a_draft_and_cancels_superseded_runs(self):
        self.assertEqual(draft_problems(open(os.path.join(D, "ci.yml")).read()), [])
        y = no_comments(open(os.path.join(D, "ci.yml")).read())
        self.assertIn("ready_for_review", y)
        self.assertIn("cancel-in-progress:", y)
        self.assertNotRegex(y.split("\npermissions:")[0], r"\bpaths(-ignore)?\s*:", "never filter Check by path")
        if C.BOT_ACTOR:
            self.assertIn(C.BOT_ACTOR, y, "skip the bot's own pushes")

    MUST_RUN = ["tests.test_baseline", "tests.test_workflows", "tests.test_opt_in", "tests.test_control_files", "tests.test_agent_limits", "tests.test_platform_drift", "tests.test_dependencies", "tests.test_quarantine", "tests.test_static_analysis"]

    @staticmethod
    def missing_guard_runs(y, mods, command=r"^python3 -m unittest "):
        """The guards no stack may drop run by name in one step of the check job that runs the test command itself:
        no if: but the draft one, no continue-on-error, nothing after ||."""
        body = jobs(no_comments(y)).get("check", "")
        for step in [s for s in re.split(r"\n(?=\s*- )", body) if re.match(r"^\s*- ", s)]:
            m = re.search(r"^\s*(?:- )?run:\s*\|?\s*\n?([\s\S]*?)(?=\n\s*[\w-]+:|$)", step, re.M)
            run = re.sub(r"\s*\n\s*", " ", m.group(1).strip()) if m else ""
            if not all(x in run.split() for x in mods):
                continue
            if not re.match(command, run) or re.search(r"\|\||;|&", run) or re.search(r"^\s*(?:- )?(if|continue-on-error):", re.sub(r"(?m)^\s*(?:- )?if:\s*" + re.escape(NOT_DRAFT) + r"(?: && !cancelled\(\))?\s*$", "", step), re.M):
                return ["the step must run the test command itself, unconditionally"]
            return []
        return list(mods)

    def test_the_guard_run_checker_wants_the_real_command_always_on(self):
        job = lambda step: "on: push\njobs:\n  check:\n    steps:\n" + step
        mods = ["tests.a", "tests.b"]
        self.assertEqual(self.missing_guard_runs(job("      - name: x\n        run: python3 -m unittest tests.a tests.b\n"), mods), [])
        self.assertEqual(self.missing_guard_runs(job("      - run: python3 -m unittest tests.a\n      # - run: python3 -m unittest tests.b\n"), mods), mods)
        for bad in ("      - run: echo tests.a tests.b\n", "      - run: python3 -m unittest tests.a tests.b || true\n",
                    "      - if: false\n        run: python3 -m unittest tests.a tests.b\n", "      - continue-on-error: true\n        run: python3 -m unittest tests.a tests.b\n"):
            self.assertEqual(len(self.missing_guard_runs(job(bad), mods)), 1, bad)
        self.assertEqual(self.missing_guard_runs(job("      - name: x\n        run: |\n          python3 -m unittest tests.a tests.b\n"), mods), [])

        gated = f"      - name: x\n        if: {NOT_DRAFT}\n        run: python3 -m unittest tests.a tests.b\n"
        self.assertEqual(self.missing_guard_runs(job(gated), mods), [], "the draft step's own condition is allowed")
        self.assertEqual(self.missing_guard_runs(job(gated.replace("'true'", "'true' && !cancelled()")), mods), [], "and so is running after a failed step")
        self.assertEqual(len(self.missing_guard_runs(job(gated.replace("'true'", "'true' && false")), mods)), 1)

    def test_the_draft_checker_catches_a_skipped_job_a_changed_first_step_and_an_ungated_step(self):
        first = "\n".join(("        " if n else "      ") + line for n, line in enumerate(DRAFT_STEP)) + "\n"
        ok = f"      - run: x\n        if: {NOT_DRAFT}\n"
        y = lambda top, st: f"on: x\njobs:\n  check:\n{top}    steps:\n{st}"
        on = lambda c: y("", first + f"      - run: x\n        if: {c}\n")
        for good in (y("", first + ok), y("    if: github.event_name != 'push' || github.actor != 'acme-bot[bot]'\n", first + ok),
                     on(f"{NOT_DRAFT} && github.event_name == 'push'"), on(f"{NOT_DRAFT} && (a || (b && c))"), on("${{ " + NOT_DRAFT + " }}"),
                     y("", first + f"      - if: {NOT_DRAFT}\n        run: |\n          cat <<X\n          - a list\n          X\n")):
            self.assertEqual(draft_problems(good), [], good)
        for bad in (y("    if: ${{ !github.event.pull_request.draft }}\n", first + ok), y("    if: false\n", first + ok),
                    y("    if: github.event.action == 'ready_for_review'\n", first + ok), y("    needs: lint\n", first + ok), y("", ok),
                    y("", first.replace('else echo "draft=false"', 'else echo "draft=true"') + ok), y("", first.replace("curl -fsS", 'cat "$GITHUB_EVENT_PATH" #') + ok),
                    y("", first + "      - run: x\n"), on("github.event.pull_request.draft == false"), on(f"{NOT_DRAFT} || true"), on(f"{NOT_DRAFT} && a || b")):
            self.assertTrue(draft_problems(bad), bad)

    @staticmethod
    def docs_readers(root):
        """The playbook's tests that read a page under docs/, themselves or through a script they use."""
        def text(p):
            p = os.path.join(root, p)
            return open(p, encoding="utf-8").read() if os.path.isfile(p) else ""

        def reads(t):
            return re.search(r"""["'(/]docs(?:/|["'],)""", t)
        record = json.loads(text(".playbook.json") or "{}").get("files", {})
        return [p[:-3].replace("/", ".") for p, f in record.items() if f.get("mode") == "sync" and re.match(r"tests/test_\w+\.py$", p)
                and (reads(text(p)) or any(reads(text(s)) for s in re.findall(r"""["'/](scripts/[\w-]+\.py)""", text(p))))]

    def missing_docs_runs(self, y, readers):
        docs = next((s for s in re.split(r"\n(?= {6}- )", jobs(no_comments(y)).get("check", "")) if "scope.outputs.scope == 'docs'" in s), "")
        ok = "python3 -m unittest " in docs and "||" not in docs and "continue-on-error" not in docs
        named = (docs.split() if ok else []) + self.MUST_RUN
        return [p for p in readers if p not in named]

    @unittest.skipUnless("ci.yml" in FILES, "no ci.yml")
    def test_guard_workflows_a_docs_only_change_runs_every_guard_that_reads_the_docs(self):
        # A docs-only change skips the project's check (ADR-0004 rule 1).
        def ci(step):
            return f"on: push\njobs:\n  check:\n    steps:\n      - if: steps.scope.outputs.scope == 'docs'\n        run: {step}\n"
        self.assertEqual(self.missing_docs_runs(ci("python3 -m unittest tests.test_a"), ["tests.test_a", "tests.test_opt_in"]), [])
        for bad in ("python3 -m unittest tests.test_b", "echo tests.test_a", "python3 -m unittest tests.test_a || true"):
            self.assertEqual(self.missing_docs_runs(ci(bad), ["tests.test_a"]), ["tests.test_a"], bad)
        readers = self.docs_readers(ROOT)
        p = os.path.join(ROOT, ".playbook.json")
        record = json.load(open(p)).get("files", {}) if os.path.exists(p) else {}
        for m in ("docs", "layers", "openapi", "risk_register", "tech_stack"):
            # A project may have had a test of its own under one of these names: then it isn't the playbook's.
            if (record.get(f"tests/test_{m}.py") or {}).get("mode") == "sync":
                self.assertIn(f"tests.test_{m}", readers)
        self.assertEqual(self.missing_docs_runs(open(os.path.join(D, "ci.yml")).read(), readers), [], "name each of these in ci.yml's docs-only step")
        with tempfile.TemporaryDirectory() as d:   # what the scope script answers for one changed file
            def git(*a):
                subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", *a], cwd=d, check=True, capture_output=True)
            git("init", "-q")
            git("commit", "-q", "--allow-empty", "-m", "base")
            for path, scope in (("docs/api/openapi.json", "docs"), ("docs/architecture/overview.md", "docs"), ("docs/architecture/tech-stack.md", "docs"), ("config/architecture.json", "full")):
                os.makedirs(os.path.dirname(os.path.join(d, path)), exist_ok=True)
                open(os.path.join(d, path), "w").write("x")
                git("add", "-A")
                git("commit", "-q", "-m", path)
                got = subprocess.run(["bash", os.path.join(ROOT, "scripts/check-scope.sh"), "HEAD^1", "HEAD"], cwd=d, capture_output=True, text=True).stdout.strip()
                self.assertEqual(got, scope, path)

    @unittest.skipUnless("ci.yml" in FILES, "no ci.yml")
    def test_guard_workflows_the_required_job_runs_the_guards_no_check_script_can_drop(self):
        y = open(os.path.join(D, "ci.yml")).read()
        self.assertEqual(self.missing_guard_runs(y, self.MUST_RUN), [], "run each of these by name in one unconditional step of the check job (the playbook's ci.yml does)")
        self.assertEqual(self.missing_guard_runs(y, ["scripts/dependencies.py", "--age"], r"^python3 (?:-IB )?scripts/dependencies\.py --age$"), [], "guard:dependency-age runs as its own unconditional step of the required check job")
        self.assertRegex(jobs(no_comments(y)).get("check", ""), r"PLAYBOOK_BASE:\s*\$\{\{\s*github\.event_name == 'pull_request' && 'HEAD\^1' \|\| '' \}\}", "the check job gives the opt-in ratchet the pull request's base")

    NPM_FETCH = frozenset("install i in ins inst insta instal isnt isntall add update up upgrade exec x rebuild rb it install-test cit clean-install-test install-ci-test".split())

    @staticmethod
    def npm_words(args):
        # Keep adjacent quoted fragments in one option and stop at a shell separator.
        words, part, quote = [], [], ""
        redirect = False

        def finish():
            nonlocal redirect
            if part:
                if not redirect:
                    words.append("".join(part))
                part.clear()
                redirect = False

        i = 0
        while i < len(args):
            ch = args[i]
            i += 1
            if quote:
                if ch == quote:
                    quote = ""
                else:
                    part.append(ch)
            elif ch in "\"'":
                quote = ch
            elif ch in "<>" or (ch == "&" and args.startswith(">", i)):
                if part and all(c.isdigit() for c in part):
                    part.clear()
                finish()
                redirect = True
                while i < len(args) and args[i] in "<>&":
                    i += 1
            elif ch in ";&|()":
                break
            elif ch == " ":
                finish()
            else:
                part.append(ch)
        finish()
        return words

    @classmethod
    def npm_problems(cls, line):
        value_options = {"--prefix", "--workspace", "-w", "--cache", "--userconfig", "--registry"}
        for args in re.split(r"\bnpm\s+", line)[1:]:
            words = cls.npm_words(args)
            may_take_value = False
            indexes = iter(range(len(words)))
            for i in indexes:
                word = words[i]
                if word in value_options and i + 1 < len(words) and not words[i + 1].startswith("-"):
                    next(indexes)
                    may_take_value = False
                    continue
                if word in cls.NPM_FETCH:
                    yield f"npm without its lockfile, or running install scripts: {line}"
                    break
                if word in ("ci", "clean-install"):
                    if "--ignore-scripts" not in words or any(w in words for w in (
                            "--ignore-scripts=false", "--ignore-scripts=0", "--no-ignore-scripts")):
                        yield f"npm ci with install scripts on: {line}"
                    break
                if word.startswith("-"):
                    may_take_value = "=" not in word
                elif may_take_value:
                    may_take_value = False
                else:
                    break

    @classmethod
    def unlocked_installs(cls, y):
        """Supply chain (ADR-0001 rule 8): a workflow installs only from a lock, with hashes and scripts off."""
        out = []
        for raw in re.sub(r"\\\s*\n\s*", " ", no_comments(y)).split("\n"):
            l = re.sub(r"\s+", " ", raw.strip())
            if re.search(r"\b(pip3?|python3? -m pip|uv pip) install\b", l) and "--require-hashes" not in l:
                out.append(f"pip installs without hashes: {l}")
            out.extend(cls.npm_problems(l))
            if re.search(r"\bnpx\b", l) and not re.search(r"\bnpx --no-install\b", l):
                out.append(f"npx may fetch a package: {l}")
            if re.search(r"(^|[\s;&|])(yarn|pnpm|bun|bunx|pipx|uvx|corepack)(\s|$)", l) or re.search(r"\buv (tool run|run --with)\b", l):
                out.append(f"an installer that skips the lock: {l}")
        return out

    def test_install_checker_handles_long_option_lists_and_separate_commands(self):
        for option in ('--prefix="tool dir"', "--prefix='ci'", "--prefix ci"):
            self.assertEqual(self.unlocked_installs(f"npm {option} ci --ignore-scripts"), [])
            self.assertTrue(self.unlocked_installs(f"npm {option} install x"))
            self.assertTrue(self.unlocked_installs(f"npm {option} ci"))
        self.assertEqual(self.unlocked_installs("npm ci>build.log --ignore-scripts"), [])
        for cmd in ("npm install>log", "npm ci > --ignore-scripts", "npm 2>log install x", "npm ci<in", "npm install >> out"):
            self.assertTrue(self.unlocked_installs(cmd), cmd)
        prefix = "npm " + "--silent " * 2000
        self.assertEqual(self.unlocked_installs(prefix + "run check"), [])
        self.assertEqual(self.unlocked_installs(prefix + "ci --ignore-scripts"), [])
        for cmd in ("install x", "clean-install", "ci && npm ci --ignore-scripts", "ci)",
                    "--prefix 'tool dir' install x", "ci --ignore-scripts --ignore-scripts=false"):
            self.assertTrue(self.unlocked_installs(prefix + cmd), cmd)

    def test_the_install_checker_catches_what_it_should(self):
        for ok in ("pip install --require-hashes -r requirements.txt", "npm ci --ignore-scripts"):
            self.assertEqual(self.unlocked_installs(f"run: {ok}"), [], ok)
        for bad in ("pip install requests==2.32.3", "python3 -m pip install -r requirements.txt", "npx x", "pipx run x", "uvx x",
                    "pip \\\n  install x", "uv pip install x", "npm --prefix x install foo", "npm ci --ignore-scripts=false", "yarn", "pnpm i"):
            self.assertGreaterEqual(len(self.unlocked_installs(f"run: {bad}")), 1, bad)

    def test_guard_workflows_every_workflow_installs_only_from_a_lock(self):
        self.assertEqual([f"{f}: {p}" for f in FILES for p in self.unlocked_installs(open(os.path.join(D, f)).read())], [])

    def test_the_job_reader_finds_jobs(self):
        self.assertEqual(sorted(jobs("on: push\njobs:\n  a:\n    runs-on: x\n  b:\n    runs-on: y\n")), ["a", "b"])

    # Workflows are harder to turn against the project (ADR-0002 rule 9; tests/workflow_rules.py): a warning until
    # optIns.workflowHardening is on, then a failure.
    def test_guard_workflows_the_hardening_rules_catch_what_they_should(self):
        with open(os.path.join(ROOT, "tests/workflow-cases.json"), encoding="utf-8") as f:
            cases = json.load(f)["cases"]
        for c in cases:
            with self.subTest(c["name"]):
                found = workflow_rules.problems("x.yml", "\n".join(c["workflow"]), c.get("idTokenJobs", []))
                self.assertEqual(len(found), len(c["problems"]), found)
                for want, got in zip(c["problems"], found):
                    self.assertIn(want, got)

    def test_guard_workflows_no_workflow_can_be_turned_against_the_project(self):
        path, found = os.path.join(ROOT, ".playbook.json"), []
        record = {}
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                record = json.load(f)
        for name in FILES:
            with open(os.path.join(D, name), encoding="utf-8", newline="") as f:
                found += workflow_rules.problems(name, f.read(), getattr(C, "ID_TOKEN_JOBS", []))
        if (record.get("optIns") or {}).get("workflowHardening") is True and found:
            self.fail("\n".join(found))
        for p in found:
            print(f"guard:workflows (warning, a failure once optIns.workflowHardening is on): {p}")
