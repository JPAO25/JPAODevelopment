#!/usr/bin/env bash
# Which self-test a change needs: prints "full" or "quick".
# Full when anything that can change a scaffolded project changed: a stack adapter or an AI adapter (templates, scaffold, files.json,
# VERSION), the new-project skill, the scripts, the workflows, or project-playbook's VERSION and CHANGELOG. Everything else
# (README, docs/, the other skills' text, community files, issue templates) gets the quick checks: versions, skill
# names, links and paths, nothing project-specific.
#   check-scope.sh <base> <head>        e.g. check-scope.sh HEAD^1 HEAD on a pull request's merge commit
set -euo pipefail
# --no-renames: a file moved into the docs counts where it was, too. quotePath: names keep their letters.
files="$(git -c core.quotePath=false diff --no-renames --name-only "$1" "$2")" || { echo full; exit 0; }   # can't tell: run everything
[ -n "$files" ] || { echo quick; exit 0; }
# Counted, never searched with -q: a search that stops at its first match fails the pipe, which read as "no match" and
# gave a code change the short check. Now only a count of exactly 0 gets it; a count that fails is empty, so it doesn't.
n="$(printf '%s\n' "$files" | grep -cE '^"?(jpao$|BOOTSTRAP.md$|adapters/stack/|adapters/common/|adapters/ai/|skills/new-project/|scripts/|\.github/workflows/|skills/project-playbook/(VERSION|CHANGELOG\.md)$)')" || true
if [ "$n" = 0 ]; then echo quick; else echo full; fi
