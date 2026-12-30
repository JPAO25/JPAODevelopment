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
# Counted, never searched with -q: a search that stops at its first match fails the pipe, which read as "no match" and
# gave a code change the short check. Now only a count of exactly 0 gets it; a count that fails is empty, so it doesn't.
n="$(printf '%s\n' "$files" | grep -cvE '(\.md$|^docs/|^LICENSE$|^\.github/ISSUE_TEMPLATE/|^\.github/pull_request_template\.md$)')" || true
if [ "$n" = 0 ]; then echo docs; else echo full; fi
