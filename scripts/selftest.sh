#!/usr/bin/env bash
# The playbook's own check: versions match, links and paths resolve, and a freshly scaffolded project passes its checks.
#
#   ./scripts/selftest.sh           everything (what Release runs before publishing)
#   ./scripts/selftest.sh --quick   steps 1-4 only, in seconds, no Node: for changes that can't affect the scaffold
set -euo pipefail
QUICK=0; [ "${1:-}" = "--quick" ] && QUICK=1
cd "$(dirname "$0")/.."
ROOT="$PWD"

# 1. One version for the family.
a="$(cat skills/project-playbook/VERSION)"; b="$(cat skills/new-project/VERSION)"
[ "$a" = "$b" ] || { echo "VERSION differs: project-playbook $a, new-project $b"; exit 1; }
grep -q "^## v$a\$" skills/project-playbook/CHANGELOG.md || { echo "CHANGELOG.md has no section for v$a"; exit 1; }
grep -q "playbook v$a\|v$a" skills/project-playbook/SKILL.md || { echo "project-playbook SKILL.md doesn't name v$a"; exit 1; }
echo "✓ version $a"

# 2. Every skill has a SKILL.md with a name that matches its folder, and a description.
for d in skills/*/; do
  s="$(basename "$d")"
  n="$(sed -n 's/^name: *"\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' "$d/SKILL.md" | head -1)"
  [ "$n" = "$s" ] || { echo "$d/SKILL.md: name '$n' isn't '$s'"; exit 1; }
  grep -q '^description: ' "$d/SKILL.md" || { echo "$d/SKILL.md has no description"; exit 1; }
done
echo "✓ skills"

# 3. Links in the skills, docs/ and the top-level pages resolve, and backticked paths in project-playbook exist; files.json lists only templates that exist.
python3 - <<'PY'
import re, os, glob, json, sys
bad = []
for f in glob.glob('skills/**/*.md', recursive=True) + glob.glob('docs/**/*.md', recursive=True) + glob.glob('*.md'):
    if '/templates/' in f: continue
    s = re.sub(r'```.*?```', '', open(f).read(), flags=re.S)
    for u in re.findall(r'\]\(([^)\s]+)\)', s):
        if re.match(r'(https?|mailto|#)', u): continue
        if not os.path.exists(os.path.normpath(os.path.join(os.path.dirname(f), u.split('#')[0]))): bad.append(f'{f}: link {u}')
for f in glob.glob('skills/project-playbook/**/*.md', recursive=True):
    for p in re.findall(r'`((?:process|design|security|runbooks|diagrams)/[\w./-]+\.\w+)`', open(f).read()):
        if not os.path.exists(os.path.join('skills/project-playbook', p)): bad.append(f'{f}: path {p}')
fj = json.load(open('skills/new-project/files.json'))['files']
for e in fj:
    if not os.path.exists(os.path.join('skills/new-project/templates', e['src'])): bad.append(f"files.json: no template {e['src']}")
    if e['mode'] not in ('sync', 'seed'): bad.append(f"files.json: {e['src']} mode {e['mode']}")
tmpl = {os.path.relpath(p, 'skills/new-project/templates') for p in glob.glob('skills/new-project/templates/**/*', recursive=True) if os.path.isfile(p)}
for missing in sorted(tmpl - {e['src'] for e in fj}): bad.append(f'files.json: template not listed: {missing}')
if bad: print('\n'.join(bad)); sys.exit(1)
PY
echo "✓ links, paths, files.json"

# 4. Project-independent: no names, handles or secrets.
if grep -rniE "sleigh ?list|jpao25|agent-program" skills; then echo "a project name or handle is in the skills"; exit 1; fi
echo "✓ project-independent"

# 5. A fresh scaffold passes its own checks, and drift reports it current.
if [ "$QUICK" = 1 ]; then echo "- scaffold skipped (--quick)"; exit 0; fi
T="$(mktemp -d)/acme"
git config --global init.defaultBranch main >/dev/null 2>&1 || true
skills/new-project/new-project.sh "$T" "Acme" acme.example me acme-bot --description "Self-test." > "$T.log" 2>&1 || { tail -40 "$T.log"; exit 1; }
grep -E "^# (pass|fail)" "$T.log"
(cd "$T" && node scripts/playbook-drift.mjs --playbook "$ROOT/skills/new-project" | tail -1)
echo "✓ scaffold"
