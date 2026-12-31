#!/usr/bin/env bash
# The playbook's own check: versions match, links and paths resolve, and a freshly scaffolded project passes its checks.
#
#   ./scripts/selftest.sh           everything (what Release runs before publishing)
#   ./scripts/selftest.sh --quick   steps 1-4 only, in seconds, no Node: for changes that can't affect the scaffold
set -euo pipefail
QUICK=0; [ "${1:-}" = "--quick" ] && QUICK=1
cd "$(dirname "$0")/.."
ROOT="$PWD"

# 1. One version for the family: the two versioned skills and every stack adapter.
a="$(cat skills/project-playbook/VERSION)"
for v in skills/new-project/VERSION adapters/stack/*/VERSION; do
  [ "$(cat "$v")" = "$a" ] || { echo "VERSION differs: project-playbook $a, $v $(cat "$v")"; exit 1; }
done
grep -q "^## v$a\$" skills/project-playbook/CHANGELOG.md || { echo "CHANGELOG.md has no section for v$a"; exit 1; }
# Work goes under "## Unreleased"; only a release turns it into a version. So the changelog's first two sections are
# always "## Unreleased" (empty or not) and then the current version: a bump without its section, or a section for a
# version that VERSION doesn't name, fails here.
heads="$(grep -E '^## ' skills/project-playbook/CHANGELOG.md | head -2 | tr '\n' '|')"
[ "$heads" = "## Unreleased|## v$a|" ] || { echo "CHANGELOG.md must start with '## Unreleased' then '## v$a' (found: $heads)"; exit 1; }
grep -q "playbook v$a\|v$a" skills/project-playbook/SKILL.md || { echo "project-playbook SKILL.md doesn't name v$a"; exit 1; }
# The engine's recorded results hold the version too, and Check and Release compare them with the built program.
python3 - <<'PYR'
import json, sys
want = open("skills/project-playbook/VERSION").read().strip()
got = sorted({v[1]["version"] for v in json.load(open("engine/tests/reference.json")).values() if isinstance(v, list) and len(v) == 2 and isinstance(v[1], dict) and "version" in v[1]})
if got != [want]: sys.exit(f"engine/tests/reference.json was recorded at {', '.join(got) or 'no version'}, not {want}: record it again (engine/README.md, \"At a release\")")
PYR
echo "✓ guard:versions version $a"

# 2. Every skill has a SKILL.md with a name that matches its folder, and a description.
for d in skills/*/; do
  s="$(basename "$d")"
  n="$(sed -n 's/^name: *"\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' "$d/SKILL.md" | head -1)"
  [ "$n" = "$s" ] || { echo "$d/SKILL.md: name '$n' isn't '$s'"; exit 1; }
  grep -q '^description: ' "$d/SKILL.md" || { echo "$d/SKILL.md has no description"; exit 1; }
done
echo "✓ skills"

# 3. Links resolve in every Markdown file outside the templates; backticked paths exist (core/ paths inside core,
#    core/ and adapters/ paths in the skills); each stack and AI adapter's files.json lists exactly the templates that exist (validate.py too).
python3 - <<'PY2'
import re, os, glob, json, sys
bad = []
md = [f for f in glob.glob('**/*.md', recursive=True) if '/templates/' not in f and not f.startswith(('dist/', 'node_modules/'))]
for f in md:
    s = re.sub(r'```.*?```', '', open(f).read(), flags=re.S)
    s = re.sub(r'<details>.*?</details>', lambda m: re.sub(r'```.*?```', '', m.group(0), flags=re.S), s, flags=re.S)
    for u in re.findall(r'\]\(([^)\s]+)\)', s):
        if re.match(r'(https?|mailto|#)', u): continue
        if not os.path.exists(os.path.normpath(os.path.join(os.path.dirname(f), u.split('#')[0]))): bad.append(f'{f}: link {u}')
for f in glob.glob('core/**/*.md', recursive=True):
    for p in re.findall(r'`((?:process|design|security|runbooks|engineering)/[\w./-]+\.\w+)`', open(f).read()):
        if not os.path.exists(os.path.join('core', p)): bad.append(f'{f}: path {p}')
for f in glob.glob('skills/*/SKILL.md') + glob.glob('adapters/**/*.md', recursive=True) + ['docs/how-it-works.md', 'docs/definition-of-success.md', 'docs/agent-trial.md', 'README.md', 'AGENTS.md']:
    if '/templates/' in f: continue
    for p in re.findall(r'`((?:core|adapters|schemas|scripts|workflows|skills)/[\w./*-]+)`', open(f).read()):
        if '*' in p: p = p.split('*')[0]
        if '<' in p: continue
        roots = ['', os.path.dirname(f)] + (['/'.join(f.split('/')[:3]), '/'.join(f.split('/')[:3]) + '/templates'] if f.startswith('adapters/') else []) + glob.glob('adapters/stack/*') + glob.glob('adapters/stack/*/templates') + ['adapters/common', 'adapters/common/templates']
        if not any(os.path.exists(os.path.join(r, p.rstrip('/'))) for r in roots): bad.append(f'{f}: path {p}')
sys.path.insert(0, 'scripts'); sys.dont_write_bytecode = True
import guards
bad += guards.template_problems()
if bad: print('\n'.join(bad)); sys.exit(1)
PY2
echo "✓ guard:links links, paths, files.json"

# 4. Contracts: skills, the index and workflows match their schemas; core/ and every SKILL.md are tool-free.
python3 scripts/validate.py

# 5. Project-independent: no names, handles or secrets in what gets packaged.
if grep -rniE "sleigh ?list|jpao25|agent-program" skills core adapters index.json; then echo "a project name or handle is in the skills, core or adapters"; exit 1; fi
echo "✓ guard:project-independent"

# 5b. The guard checks themselves catch what they should (scripts/guards.py, used by validate.py).
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest scripts/test_guards.py 2>&1 | tail -1 | grep -q '^OK' || { PYTHONDONTWRITEBYTECODE=1 python3 -m unittest scripts/test_guards.py; exit 1; }
for t in test_skill_register test_links test_own_workflows; do
  PYTHONDONTWRITEBYTECODE=1 python3 -m unittest "scripts/$t.py" 2>&1 | tail -1 | grep '^OK' > /dev/null || { PYTHONDONTWRITEBYTECODE=1 python3 -m unittest "scripts/$t.py"; exit 1; }
done
echo "✓ guard:guard-checks registries, the Enforced-by grammar, the skill register, the link checker and the own-workflows checks catch their fixtures"

# 5b'. This repository's own workflows meet the rules it gives projects (ADR-0002 rule 9; scripts/own_workflows.py).
python3 scripts/own_workflows.py
echo "✓ guard:own-workflows"

# 5c. Wrong claims stay fixed (ADR-0001 rule 2, REQ-001's list W-1 to W-12): the old text of each fixed claim is absent,
#     and no runbook or skill names a Release input the Release workflow doesn't have. Release A's later pull requests
#     add W-1, W-2 and W-5 here (W-11 is made true by guard:health-fails-loud) as they make each claim true.
python3 - <<'PYW'
import glob, re, sys
bad = []
def absent(wid, pattern, files, flags=0):
    for f in files:
        for n, line in enumerate(open(f), 1):
            if re.search(pattern, line, flags): bad.append(f"{wid} {f}:{n}: {line.strip()[:90]}")
core = glob.glob("core/**/*.md", recursive=True)
seeded_adrs = glob.glob("adapters/stack/*/templates/docs/adr/0001-*.md")
everything = core + glob.glob("skills/*/SKILL.md") + glob.glob("adapters/**/*.md", recursive=True)
absent("W-3", r"`baseline\.test\.mjs` rule 4", core)
absent("W-4", r"\b(security|site)\.test\b", ["core/security/security-baseline.md"] + seeded_adrs)
absent("W-6", r"import-boundary test or linter, named in that ADR|A layer guard \(`validation\.md`\) enforces", core)
absent("W-7", r"CDN files without integrity hashes", ["core/security/supply-chain.md"])
absent("W-8", r"keeps a free database project from pausing", everything)
absent("W-9", r"Top 10 \(2021\)|ASVS (?!5\.0)|LLM Applications 2025", everything)
absent("W-12", r"string_agg\(proname \|\| md5\(prosrc\)|over public functions, which health|Add a schema-fingerprint migration", everything + glob.glob("adapters/stack/*/templates/scripts/release-check.mjs"))
# W-13: installing needs no owner signing and no Python engine (ADR-0006, ADR-0007). Current guides don't describe them.
#       The code scan's own --scan (ADR-0004 rule 9) isn't the old engine's.
install_docs = ["README.md", "BOOTSTRAP.md", "AGENTS.md", "CONTRIBUTING.md", "terminal/README.md", "engine/README.md", "docs/how-it-works.md"]
absent("W-13", r"--authorization|--supplier\b|--proof\b|(?<!static-analysis\.mjs )(?<!static_analysis\.py )--scan\b|--release-authorization|/etc/jpao|jpao owner|jpao\.pyz|scripts/portable|python3 -I \S*jpao", install_docs + everything)
# W-15: the workflows pin the runtime; no stack ships a version file (ADR-0004 rule 12).
absent("W-15", r"\.node-version|\.python-version", everything + glob.glob("adapters/stack/*/templates/docs/**/*.md", recursive=True))
# W-14: the README's "In this repository" table names every top-level folder that holds the playbook.
readme = open("README.md").read().split("## In this repository", 1)[1].split("\n## ", 1)[0]
for folder in ["adapters", "core", "docs", "engine", "evals", "profiles", "schemas", "skills", "terminal", "workflows"]:
    if f"`{folder}/" not in readme: bad.append(f"W-14 README.md: the In this repository table doesn't name `{folder}/`")
# Lowercase snake_case names the release docs use that aren't workflow inputs (functions, settings, columns).
RELEASE_NAMES_NOT_INPUTS = {"set_setting", "read_guard", "app_metadata", "event_drops"}
inputs = {m for f in glob.glob("adapters/stack/*/templates/github/workflows/release.yml")
          for m in re.findall(r"^      (\w+):\s*$", open(f).read(), re.M)}
for f in ["skills/release/SKILL.md"] + glob.glob("adapters/stack/*/templates/docs/runbooks/release.md") + glob.glob("adapters/stack/*/skills/release.md"):
    for n, line in enumerate(open(f), 1):
        for name in re.findall(r"`([a-z]+(?:_[a-z]+)+)`", line):
            if name not in inputs and name not in RELEASE_NAMES_NOT_INPUTS: bad.append(f"W-10 {f}:{n}: `{name}` looks like a Release input, and release.yml has none by that name")
# The CI adapter's table row for Release names its inputs too.
for f in glob.glob("adapters/ci/*/*.md"):
    for n, line in enumerate(open(f), 1):
        if line.startswith("| **Release**"):
            for name in re.findall(r"`([a-z]+(?:_[a-z]+)+)`", line):
                if name not in inputs and name not in RELEASE_NAMES_NOT_INPUTS: bad.append(f"W-10 {f}:{n}: `{name}` looks like a Release input, and release.yml has none by that name")
if bad: print("\n".join(bad)); sys.exit(1)
PYW
echo "✓ guard:wrong-claims"

# 5d. This repository's own decisions trace to their requirements (the docs guard's ADR trace, run on docs/).
if [ -d docs/adr ]; then
  (cd adapters/stack/python-service/templates && PLAYBOOK_ROOT="$ROOT" PYTHONDONTWRITEBYTECODE=1 python3 -c "
import os, sys; sys.path.insert(0, '.')
from tests.test_docs import trace_problems
R = os.path.join(os.environ['PLAYBOOK_ROOT'], 'docs')
load = lambda d, keep: [(f'docs/{d}/{f}', open(os.path.join(R, d, f)).read()) for f in sorted(os.listdir(os.path.join(R, d))) if keep(f)] if os.path.isdir(os.path.join(R, d)) else []
p = trace_problems(load('adr', lambda f: f.endswith('.md')), load('requirements', lambda f: f.startswith('REQ-')), 1)
sys.exit('\n'.join(p) if p else 0)")
  echo "✓ guard:trace docs/adr traces to docs/requirements"
else
  echo "- guard:trace skipped: no docs/adr yet, nothing to trace"
fi

# 6. A fresh scaffold from each stack adapter, on each profile, passes its own checks, records a valid .playbook.json, and drift reports it current.
if [ "$QUICK" = 1 ]; then echo "- scaffold skipped (--quick)"; exit 0; fi
# The jpao command as a black box, and the project-side checker it installs (REQ-005, REQ-006). It needs the Rust
# engine: JPAO_CLI names a build (such as a release binary), or ./jpao builds one with cargo.
if [ -n "${JPAO_CLI:-}" ] || command -v cargo >/dev/null 2>&1 || [ -x engine/target/release/jpao ]; then
  # Build first, with the real HOME: the tests give jpao a private, empty one.
  [ -n "${JPAO_CLI:-}" ] || ./jpao --help > /dev/null
  python3 -B -m unittest scripts.test_portable
  echo "✓ jpao: install, recovery, status and the project checker"
else
  echo "- jpao suite skipped: no Rust toolchain or JPAO_CLI here (CI's engine job runs it)"
fi

# 5e. The cloudflare-supabase schema fingerprint and ledger on a real Postgres (scripts/test-fingerprint-sql.sh). With no
#     Postgres it says it did not run; Check makes it required when the database templates change.
scripts/test-fingerprint-sql.sh
# 5f. The code scan's rules on their samples and on hostile projects, with the real scanner (scripts/test_sast.py). It
#     needs Python 3.12 and the package index, or says it did not run; on GitHub, Check's own job runs and requires it.
if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "- guard:sast-rules runs in Check's sast job"; else python3 scripts/test_sast.py; fi
# 5g. The smoke test refuses a site without its security headers (scripts/test_smoke_headers.py).
python3 scripts/test_smoke_headers.py
git config --global init.defaultBranch main >/dev/null 2>&1 || true
for A in adapters/stack/*/; do
  for P in lightweight standard advanced; do
    T="$(mktemp -d)/acme"
    "$A/new-project.sh" "$T" "Acme" acme.example me acme-bot --profile "$P" --description "Self-test." > "$T.log" 2>&1 || { tail -40 "$T.log"; exit 1; }
    grep -E "^# (pass|fail)|^Ran [0-9]+ tests|^OK$" "$T.log" | tr '\n' ' ' || true
    python3 scripts/validate.py --project "$T" > /dev/null || python3 scripts/validate.py --project "$T"
    (cd "$T" && node scripts/playbook-drift.mjs --playbook "$ROOT/$A" | tail -1)
    grep -q '@me' "$T/SECURITY.md" && ! grep -q '{{' "$T/SECURITY.md" || { echo "SECURITY.md isn't filled in ($(basename "$A"), $P)"; exit 1; }
    echo "✓ guard:scaffold ($(basename "$A"), $P)"
    # As after the last setup step: the shipped settings file and the comparison's step pass with the guard on.
    [ "$P" = standard ] || continue
    (cd "$T" && python3 - <<'PY'
import datetime, json
for f, change in (("config/platform.json", lambda d: [b.update(date=datetime.date.today().isoformat()) for b in d["byHand"]]), (".playbook.json", lambda d: d["optIns"].update(platformDrift=True))):
    d = json.load(open(f)); change(d); json.dump(d, open(f, "w"), indent=2)
PY
    if [ -f tests/platform-drift.test.mjs ]; then node --test tests/platform-drift.test.mjs; else python3 -B -m unittest tests.test_platform_drift; fi) > "$T.log" 2>&1 || { tail -40 "$T.log"; exit 1; }
    ! grep -qE "^# skipped [1-9]|skipped=" "$T.log" || { echo "guard:platform-drift skipped with its key on"; exit 1; }
    echo "✓ guard:platform-drift on, with the shipped file ($(basename "$A"))"
  done
  # Onboarding: --adopt brings in a repository the playbook didn't make, without overwriting its files.
  F="$(mktemp -d)/existing"; mkdir -p "$F/src"; echo "# Existing" > "$F/README.md"; echo "print('hi')" > "$F/src/main.py"
  node "$A/scaffold.mjs" "$F" --adopt --profile lightweight --name Existing --domain existing.example --owner me --bot existing-bot > "$F.log" 2>&1 || { cat "$F.log"; exit 1; }
  [ "$(cat "$F/README.md")" = "# Existing" ] || { echo "--adopt overwrote README.md"; exit 1; }
  python3 scripts/validate.py --project "$F" > /dev/null || python3 scripts/validate.py --project "$F"
  (cd "$F" && node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --json | python3 -c "import json,sys; r=json.load(sys.stdin)['rows']; bad=[x['dest'] for x in r if x['status'] in ('upgrade','new','conflict','merges cleanly','missing')]; sys.exit(f'adopted repo has pending playbook files: {bad}' if bad else 0)")
  echo "✓ adopt ($(basename "$A")): $(head -1 "$F.log" | sed 's/.*: //')"
done

# 6b. The AI adapters' files (ADR-0002 rules 2 and 3): every adapter scaffolds, also from the packaged skill; a second --apply
#     changes nothing; a project's own config is kept; a file that can't be written is named.
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest scripts/test_agent_config.py
echo "✓ guard:scaffold guard:upgrade (AI adapters' files)"

# 7. An upgrade needs only the hand steps it names (ADR-0001 rule 3, REQ-001 AC-5): for each stack, a project scaffolded from the last
#    release tag, with an upgrade fixture (an exception, an open High, a sync workflow the project edited, older
#    migrations), upgrades with its own drift script; its check names each opt-in not set, and passes once each is set or excused, nothing left pending
#    and the project's edit kept. Then a project that edited the same line the upgrade changes must be left pending
#    (a conflict is merged by hand, by design), so the step can't pass by not looking. A missing tag fails; a run past
#    its time limit is reported "did not run", never a pass. Each block runs in a subshell under set -e with nothing
#    after it, so any failing command fails the step.
LAST="$(git tag -l 'v*' --sort=-v:refname | head -1)"
[ -n "$LAST" ] || { echo "guard:upgrade: no release tag in this checkout (fetch tags: git fetch --tags)"; exit 1; }
TMP="$(mktemp -d)"; W="$TMP/released"
git worktree add -q --detach "$W" "$LAST"
trap 'git worktree remove --force "$W" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
limit() { timeout 120 "$@" || { r=$?; [ $r = 124 ] && echo "guard:upgrade: did not run (time limit): $*"; return $r; }; }
for A in adapters/stack/*/; do
  S="$(basename "$A")"
  if [ ! -d "$W/adapters/stack/$S" ]; then echo "- guard:upgrade ($S) skipped: the stack is new since $LAST"; continue; fi
  U="$TMP/$S/upgraded"; mkdir -p "$TMP/$S"
  "$W/adapters/stack/$S/new-project.sh" "$U" "Acme" acme.example me acme-bot --description "Upgrade test." > "$TMP/$S/scaffold.log" 2>&1 || { tail -20 "$TMP/$S/scaffold.log"; echo "guard:upgrade ($S): the $LAST scaffold failed"; exit 1; }
  set +e   # the subshell's own set -e holds only when it isn't the left side of || (bash), so test $? after it
  (
    set -euo pipefail
    cd "$U"
    python3 - "$ROOT/adapters/common/templates/tests/workflow-cases.json" <<'FIX'
import json, os
r = json.load(open(".playbook.json"))
r.pop("optIns", None)   # a project upgraded over the years, which never opted in to anything
r.setdefault("exceptions", []).append({"id": "EX-1", "rule": "security baseline 15", "owner": "me", "reason": "upgrade fixture", "expires": "2099-01-01"})
json.dump(r, open(".playbook.json", "w"), indent=2)
reg = "docs/security/risk-register.md"
assert os.path.exists(reg), "the fixture needs the risk register"
open(reg, "a").write("| R-99 | Upgrade fixture: an open High | A01:2021 | High | Open | 2099-01-01 | — | — | — | Fixture. |\n")
open(".github/workflows/ci.yml", "a").write("# A project's own note at the end of its synced workflow (the upgrade merges it three ways).\n")
if os.path.isdir("db/migrations"):
    open("db/migrations/002_drop_old_column.sql", "w").write("alter table if exists public.settings drop column if exists old_note;\n")
    open("db/migrations/003_lock_new_table.sql", "w").write("create table if not exists public.notes (id bigint primary key);\nalter table public.notes enable row level security;\n")
# Things a project may already have under a name or a word this playbook now uses: a layer test and a decision's status.
open("docs/adr/0099-old-choice.md", "w").write("# ADR-0099: An old choice\n\n**Status:** Deprecated by ADR-0001 (2025-01-01)\n**Review by:** Q3\n")
open("docs/README.md", "a").write("\n- [An old choice](adr/0099-old-choice.md)\n")
if os.path.isfile("package.json"): open("tests/layers.test.mjs", "w").write('import test from "node:test";\ntest("own layer test", () => {});\n')
else: open("tests/test_layers.py", "w").write("import unittest\n\n\nclass Own(unittest.TestCase):\n    def test_own(self):\n        pass\n")
# A workflow of the project's own with its runtime's version written in it: a release never makes it change one (ADR-0004 rule 1).
open(".github/workflows/own-report.yml", "w").write(f"""name: Own report
on: workflow_dispatch
permissions:
  contents: read
jobs:
  report:
    runs-on: ubuntu-slim
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@{'1' * 40} # v5
        with:
          persist-credentials: false
      - uses: actions/setup-python@{'2' * 40} # v6
        with:
          python-version: "3.12"
      - run: pip install --require-hashes -r requirements.txt
""")
open("docs/architecture/ci-cd.md", "a").write("\nThe project's own: `own-report.yml`.\n")
# Every bad example of the workflow hardening rules (ADR-0002 rule 9; REQ-007 AC-22) as a workflow of the project's
# own, but for the few an older rule fails with no opt-in.
import sys; cases_file = sys.argv[1]
cases = [c for c in json.load(open(cases_file))["cases"] if c["problems"] and "olderRule" not in c]
want = {}
for n, c in enumerate(cases):
    f = f"own-{n:03}.yml"
    open(f".github/workflows/{f}", "w", encoding="utf-8", newline="").write("\n".join(c["workflow"]))
    want[f] = c["problems"]
json.dump(want, open("../hard.json", "w"))
open("docs/architecture/ci-cd.md", "a").write("\nFixture workflows: " + ", ".join(f"`{f}`" for f in want) + "\n")
FIX
    git add -A
    git -c user.name=t -c user.email=t@example.invalid commit -qm "Upgrade fixture"
    limit node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --apply > ../drift.log 2>&1
    # The changelog's "After upgrading" step for a release whose synced workflows change the SBOM; a project's drift from
    # v3.0.0 on regenerates it itself.
    if [ -f scripts/sbom.mjs ]; then node scripts/sbom.mjs > /dev/null; elif [ -f scripts/sbom.py ]; then python3 scripts/sbom.py > /dev/null; fi
    check() { if [ -f package.json ]; then limit npm run -s check > "$1" 2>&1; else limit bash scripts/check.sh > "$1" 2>&1; fi; }
    # Every opt-in is required (ADR-0001 rule 3): the check names each key the project hasn't set, and nothing else
    # fails. An exception for each passes, and so does setting each as the message says.
    if check ../unset.log; then echo "guard:upgrade: a project with an opt-in not set passed" >> ../unset.log; cat ../unset.log > ../check.log; exit 1; fi
    python3 - "$ROOT/$A/adapter.json" ../unset.log <<'UNSET'
import datetime, json, re, sys
# A key a minor release added isn't required yet: its guard only warns, and the check doesn't ask for it.
import glob
required = re.findall(r'"(\w+)"', re.search(r"REQUIRED = \[(.*?)\]", open(glob.glob("scripts/playbook[-_]guards.*")[0]).read(), re.S).group(1))
want = [k for k in json.load(open(sys.argv[1]))["optIns"] if k in required]; log = open(sys.argv[2]).read(); p = ".playbook.json"; r = json.load(open(p))
unset = [k for k in want if k not in r.get("optIns", {})]
named = set(re.findall(r"optIns\.(\w+) isn't set, and every project sets it", log))
if named != set(unset): sys.exit(f"the check named {sorted(named)}, not {sorted(unset)}")
failed = re.search(r"^# fail (\d+)", log, re.M) or re.search(r"^FAILED \(failures=(\d+)(?!.*errors=)", log, re.M)
if not failed or failed.group(1) != "1": sys.exit("something besides guard:opt-in failed after the upgrade")
warned = [l for l in log.split("\n") if "guard:workflows (warning" in l]
missed = [(f, w) for f, ws in json.load(open("../hard.json")).items() for w in ws if not any(f + ":" in l and w in l for l in warned)]
if missed: sys.exit(f"no warning before workflowHardening is set: {missed}")
json.dump(r, open("../record.json", "w"), indent=2)
until = (datetime.date.today() + datetime.timedelta(days=80)).isoformat()
r["exceptions"] += [{"id": f"EX-{n + 50}", "rule": f"optIns.{k}", "owner": "me", "reason": "not set up yet", "expires": until} for n, k in enumerate(unset) if k != "controlFiles"]
# Many projects have controlFiles on already: a control file that came with a guard still off only warns (ADR-0004 rule 1).
r["optIns"] = {"controlFiles": True}
json.dump(r, open(p, "w"), indent=2)
UNSET
    check ../excused.log || { cat ../excused.log > ../check.log; exit 1; }
    cp ../record.json .playbook.json
    [ -f docs/api/openapi.json ] || node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --seed docs/api/openapi.json > /dev/null
    # The hand steps of the keys that arrive off (the changelog's "After upgrading"; ADR-0004). Until here the project's
    # CODEOWNERS is the released one, so the checks above prove an upgrade needs no edit to it.
    git diff --quiet HEAD -- .github/CODEOWNERS
    rm -f docs/architecture/tech-stack.md tests/layers.test.mjs tests/test_layers.py   # the project's own layer test gives way to the playbook's
    node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --apply > ../drift-again.log 2>&1
    for f in config/architecture.json docs/architecture/tech-stack.md; do node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --seed "$f" > /dev/null; done
    python3 - <<'STEPS'
import glob, json, re
names = [l["name"] for l in json.load(open("config/architecture.json"))["layers"]]
open("docs/architecture/overview.md", "a").write("\n## Parts\n\n" + ", ".join(names) + ".\n")
guard = open(glob.glob("scripts/playbook[-_]guards.*")[0]).read()
paths = re.findall(r'"([^"]+)": "\w+"', re.search(r"CONTROL_FILE_KEYS = \{(.*?)\}", guard, re.S).group(1))
open(".github/CODEOWNERS", "a").write("".join(f"/{p} @me\n" for p in paths))
STEPS
    # contractExamples: the project writes its examples. This fixture never changed the page, so it takes the new template's.
    if grep -q '"contractExamples"' "$ROOT/$A/adapter.json"; then rm docs/api/openapi.json; node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --seed docs/api/openapi.json > /dev/null; fi
    python3 - "$ROOT/$A/adapter.json" <<'SET'
import json, sys
want = json.load(open(sys.argv[1]))["optIns"]; p = ".playbook.json"; r = json.load(open(p)); o = r.setdefault("optIns", {})
for k, v in want.items(): o.setdefault(k, 4 if k == "migrationGuardsFrom" else v)
o["prRecord"] = True   # a project's own choice, off in a new scaffold (ADR-0002 rule 5)
json.dump(r, open(p, "w"), indent=2)
SET
    # The AI tool's config waits for agentLimits (ADR-0002 rule 3; REQ-007 AC-13), and the review record for prRecord (rule 5;
    # REQ-008 AC-1): neither the released drift script nor
    # the new one brought them without the key; the new script with the key brings all of it.
    waiting_files() { ls -d .claude/settings.json .codex tests/agent-limits .github/workflows/pr-record.yml scripts/pr-record.mjs config/pr-record.json tests/*pr[-_]record* 2>/dev/null || true; }
    cp .playbook.json ../with-keys.json; cp ../record.json .playbook.json
    limit node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --apply > /dev/null
    [ -z "$(waiting_files)" ] || { echo "guard:upgrade: files arrived before their opt-in: $(waiting_files)" > ../check.log; exit 1; }
    cp ../with-keys.json .playbook.json
    limits_script="$(ls scripts/agent[-_]limits.*)"
    for f in /.claude/ /.codex/ /.mcp.json /AGENTS.md "/$limits_script"; do echo "$f @me" >> .github/CODEOWNERS; done
    limit node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --apply > ../limits.log 2>&1
    [ -f .claude/settings.json ] && [ -f tests/agent-limits/claude-settings.json ] && [ -f .github/workflows/pr-record.yml ] && [ -f scripts/pr-record.mjs ] && [ -f config/pr-record.json ] || { cp ../limits.log ../check.log; exit 1; }
    printf '\nThe review record: `pr-record.yml`.\n' >> docs/architecture/ci-cd.md   # prRecord's step, or guard:docs fails
    # With workflowHardening set, the same cases fail, and nothing else does; without those workflows the check passes.
    if check ../hard.log; then echo "guard:upgrade: workflows that could be turned against the project passed" >> ../hard.log; cat ../hard.log > ../check.log; exit 1; fi
    python3 - ../hard.log <<'HARD'
import json, re, sys
log = open(sys.argv[1]).read().replace("\\'", "'").replace('\\"', '"')
lines = log.split("\n")
missed = [(f, w) for f, ws in json.load(open("../hard.json")).items() for w in ws if not any(f + ":" in l and w in l for l in lines)]
failed = re.search(r"^# fail (\d+)", log, re.M) or re.search(r"^FAILED \(failures=(\d+)(?!.*errors=)", log, re.M)
if missed or not failed or failed.group(1) != "1": sys.exit(f"with workflowHardening set: not failed {missed}; failures: {failed and failed.group(1)}")
HARD
    rm .github/workflows/own-[0-9]*.yml
    sed -i.bak '/^Fixture workflows:/d' docs/architecture/ci-cd.md && rm docs/architecture/ci-cd.md.bak
    if [ -f scripts/sbom.mjs ]; then node scripts/sbom.mjs > /dev/null; else python3 scripts/sbom.py > /dev/null; fi   # it lists the workflows' actions
    check ../check.log
    node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --json | python3 -c "import json,sys; d=json.load(sys.stdin); sys.exit(f'still pending after --apply: {d[\"pending\"]}' if d['pending'] else 0)"
    grep -q "A project's own note" .github/workflows/ci.yml
    # Rolling back one project's upgrade, as core/process/playbook-versions.md says: revert it, keep the keys the older
    # version knows, and excuse the rest. The older version's own check then passes, against the upgraded base.
    git add -A
    git -c user.name=t -c user.email=t@example.invalid commit -qm "Upgraded, every key set"
    git show HEAD:.playbook.json > ../upgraded.json
    git -c user.name=t -c user.email=t@example.invalid revert --no-commit HEAD
    [ -z "$(waiting_files)" ] || { echo "guard:upgrade: files that came with a key outlived the rollback: $(waiting_files)" > ../check.log; exit 1; }
    python3 - <<'BACK'
import datetime, glob, json, re
known = re.findall(r'(\w+)"?:', re.search(r"OPT_INS = \{(.*?)\}", open(glob.glob("scripts/playbook[-_]guards.*")[0]).read(), re.S).group(1))
was = json.load(open("../upgraded.json"))["optIns"]; r = json.load(open(".playbook.json"))
r["optIns"] = {k: v for k, v in was.items() if k in known}
until = (datetime.date.today() + datetime.timedelta(days=80)).isoformat()
r["exceptions"] += [{"id": f"EX-{n + 70}", "rule": f"optIns.{k}", "owner": "me", "reason": "rolled back", "expires": until} for n, k in enumerate(k for k in was if k not in known)]
json.dump(r, open(".playbook.json", "w"), indent=2)
BACK
    if [ -f scripts/sbom.mjs ]; then node scripts/sbom.mjs > /dev/null; else python3 scripts/sbom.py > /dev/null; fi
    git add -A
    git -c user.name=t -c user.email=t@example.invalid commit -qm "Rolled back"
    PLAYBOOK_BASE="HEAD^1" check ../back.log || { cat ../back.log > ../check.log; echo "guard:upgrade: rolled back to the released version, its own check failed" >> ../check.log; exit 1; }
  ); rc=$?; set -e
  [ $rc = 0 ] || { tail -30 "$TMP/$S/check.log" 2>/dev/null || true; echo "guard:upgrade ($S): the upgraded project failed (see above)"; exit 1; }
  # The negative case: an edit on the very line this version changes must be left pending, not passed over.
  C="$TMP/$S/conflict"
  "$W/adapters/stack/$S/new-project.sh" "$C" "Acme" acme.example me acme-bot > "$TMP/$S/scaffold2.log" 2>&1
  set +e
  (
    set -euo pipefail
    cd "$C"
    python3 - "$ROOT/$A" "$W/adapters/stack/$S" <<'CONFLICT'
import difflib, json, os, sys
# Find a synced file this version changes (released template against this one), and edit the project's copy of the
# line just before a block this version inserts: a three-way merge can't place that without a conflict. Only a line
# with no {{placeholder}}, found once in the project's file, is edited.
pb, was = sys.argv[1], sys.argv[2]
for e in json.load(open(os.path.join(pb, "files.json")))["files"]:
    old_t, new_t = os.path.join(was, "templates", e["src"]), os.path.join(pb, "templates", e["src"])
    if e.get("mode") != "sync" or not os.path.exists(e["dest"]) or not os.path.exists(old_t): continue
    try: a, b, mine = (open(p).read().split("\n") for p in (old_t, new_t, e["dest"]))
    except UnicodeDecodeError: continue
    for o in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if o[0] != "insert" or o[1] == 0: continue
        line = a[o[1] - 1]
        if "{{" in line or not line.strip() or mine.count(line) != 1: continue
        mine[mine.index(line)] = line + ("  # the project's own edit on a line the upgrade changes" if not e["dest"].endswith(".json") else " ")
        open(e["dest"], "w").write("\n".join(mine))
        open("../conflict-file", "w").write(e["dest"])
        sys.exit(0)
open("../conflict-file", "w").write("")
CONFLICT
    git add -A
    git -c user.name=t -c user.email=t@example.invalid commit -qm "Same-line edit"
    limit node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --apply > ../drift2.log 2>&1
    F="$(cat ../conflict-file)"
    if [ -z "$F" ]; then echo "- guard:upgrade ($S): no synced file inserts lines since $LAST, so the conflict case has nothing to edit" > ../conflict-note; exit 0; fi
    node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --json | F="$F" python3 -c "import json,os,sys; d=json.load(sys.stdin); sys.exit(0 if d['pending'] and os.environ['F'] in d['pending']['files'] else f'a same-line edit to {os.environ[\"F\"]} was not left pending')"
  ); rc=$?; set -e
  [ $rc = 0 ] || { echo "guard:upgrade ($S): the conflict case wasn't caught"; exit 1; }
  if [ -s "$TMP/$S/conflict-note" ]; then cat "$TMP/$S/conflict-note"; NOTE="no conflict case (nothing inserted)"; else NOTE="a same-line conflict is left pending ($(cat "$TMP/$S/conflict-file"))"; fi
  echo "✓ guard:upgrade ($S) from $LAST: $(grep -E '^# pass|^Ran [0-9]+ tests' "$TMP/$S/check.log" | tr '\n' ' ')$NOTE"
done
