#!/usr/bin/env bash
# Which checks a change needs, for the Check workflow: prints "full" or "docs".
#   scripts/check-scope.sh <base> <head>      (Check runs it as HEAD^1 HEAD on the merge commit)
# "docs" when every changed file is documentation: Markdown anywhere, docs/, LICENSE, the issue and pull request
# templates. Then Check runs only the docs and playbook guards (tests/test_docs.py, tests/test_playbook.py) instead of
# the whole of scripts/check.sh. Anything else, or a diff it can't read, is "full".
set -euo pipefail
# --no-renames: a file moved into the docs counts where it was, too. quotePath: names keep their letters.
files="$(git -c core.quotePath=false diff --no-renames --name-only "$1" "$2" 2>/dev/null)" || { echo full; exit 0; }
[ -n "$files" ] || { echo full; exit 0; }
# From a variable, never a pipe: grep -q stops at its first match, and the writer it leaves behind would fail the pipe and
# read as "no match". Only a clean "no match" (1) gets the short check.
r=0; grep -qvE '(\.md$|^docs/|^LICENSE$|^\.github/ISSUE_TEMPLATE/|^\.github/pull_request_template\.md$)' <<< "$files" || r=$?
if [ "$r" = 1 ]; then echo docs; else echo full; fi
