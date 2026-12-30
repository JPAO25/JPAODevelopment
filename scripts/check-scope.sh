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
# From a variable, never a pipe: grep -q stops at its first match, and the writer it leaves behind would fail the pipe and
# read as "no match". Only a clean "no match" (1) gets the short check.
r=0; grep -qE '^(jpao$|BOOTSTRAP.md$|adapters/stack/|adapters/common/|adapters/ai/|skills/new-project/|scripts/|\.github/workflows/|skills/project-playbook/(VERSION|CHANGELOG\.md)$)' <<< "$files" || r=$?
if [ "$r" = 1 ]; then echo quick; else echo full; fi
