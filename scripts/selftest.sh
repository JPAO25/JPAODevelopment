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
#    core/ and adapters/ paths in the skills); each stack adapter's files.json lists exactly the templates that exist.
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
        roots = ['', os.path.dirname(f)] + (['/'.join(f.split('/')[:3]), '/'.join(f.split('/')[:3]) + '/templates'] if f.startswith('adapters/') else []) + glob.glob('adapters/stack/*') + glob.glob('adapters/stack/*/templates')
        if not any(os.path.exists(os.path.join(r, p.rstrip('/'))) for r in roots): bad.append(f'{f}: path {p}')
for a in glob.glob('adapters/stack/*/'):
    fj = json.load(open(os.path.join(a, 'files.json')))['files']
    t = os.path.join(a, 'templates')
    for e in fj:
        if not os.path.exists(os.path.join(t, e['src'])): bad.append(f"{a}files.json: no template {e['src']}")
        if e['mode'] not in ('sync', 'seed'): bad.append(f"{a}files.json: {e['src']} mode {e['mode']}")
    tmpl = {os.path.relpath(p, t) for p in glob.glob(t + '/**/*', recursive=True) if os.path.isfile(p)}
    for missing in sorted(tmpl - {e['src'] for e in fj}): bad.append(f'{a}files.json: template not listed: {missing}')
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
echo "✓ guard:guard-checks registries and the Enforced-by grammar catch their fixtures"

# 5c. Wrong claims stay fixed (ADR-0001 rule 2, REQ-001's list W-1 to W-12): the old text of each fixed claim is absent,
#     and no runbook or skill names a Release input the Release workflow doesn't have. Release A's later pull requests
#     add W-1, W-2, W-5, W-11 and W-12 here as they make each claim true.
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
absent("W-9", r"Top 10 \(2021\)|ASVS (?!5\.0)", everything)
# Lowercase snake_case names the release docs use that aren't workflow inputs (functions, settings, columns).
RELEASE_NAMES_NOT_INPUTS = {"set_setting", "read_guard", "app_metadata", "event_drops"}
inputs = {m for f in glob.glob("adapters/stack/*/templates/github/workflows/release.yml")
          for m in re.findall(r"^      (\w+):\s*$", open(f).read(), re.M)}
for f in ["skills/release/SKILL.md"] + glob.glob("adapters/stack/*/templates/docs/runbooks/release.md") + glob.glob("adapters/stack/*/skills/release.md"):
    for n, line in enumerate(open(f), 1):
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
git config --global init.defaultBranch main >/dev/null 2>&1 || true
for A in adapters/stack/*/; do
  for P in lightweight standard advanced; do
    T="$(mktemp -d)/acme"
    "$A/new-project.sh" "$T" "Acme" acme.example me acme-bot --profile "$P" --description "Self-test." > "$T.log" 2>&1 || { tail -40 "$T.log"; exit 1; }
    grep -E "^# (pass|fail)|^Ran [0-9]+ tests|^OK$" "$T.log" | tr '\n' ' ' || true
    python3 scripts/validate.py --project "$T" > /dev/null || python3 scripts/validate.py --project "$T"
    (cd "$T" && node scripts/playbook-drift.mjs --playbook "$ROOT/$A" | tail -1)
    echo "✓ guard:scaffold ($(basename "$A"), $P)"
  done
  # Onboarding: --adopt brings in a repository the playbook didn't make, without overwriting its files.
  F="$(mktemp -d)/existing"; mkdir -p "$F/src"; echo "# Existing" > "$F/README.md"; echo "print('hi')" > "$F/src/main.py"
  node "$A/scaffold.mjs" "$F" --adopt --profile lightweight --name Existing --domain existing.example --owner me --bot existing-bot > "$F.log" 2>&1 || { cat "$F.log"; exit 1; }
  [ "$(cat "$F/README.md")" = "# Existing" ] || { echo "--adopt overwrote README.md"; exit 1; }
  python3 scripts/validate.py --project "$F" > /dev/null || python3 scripts/validate.py --project "$F"
  (cd "$F" && node scripts/playbook-drift.mjs --playbook "$ROOT/$A" --json | python3 -c "import json,sys; r=json.load(sys.stdin)['rows']; bad=[x['dest'] for x in r if x['status'] in ('upgrade','new','conflict','merges cleanly','missing')]; sys.exit(f'adopted repo has pending playbook files: {bad}' if bad else 0)")
  echo "✓ adopt ($(basename "$A")): $(head -1 "$F.log" | sed 's/.*: //')"
done
