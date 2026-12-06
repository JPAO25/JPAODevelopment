#!/usr/bin/env bash
# Which checks a change needs, for the Check workflow: prints "full" or "docs".
#   scripts/check-scope.sh <base> <head>      (Check runs it as HEAD^1 HEAD on the merge commit)
# "docs" when every changed file is documentation: Markdown anywhere, docs/, LICENSE, the issue and pull request
# templates. Then Check runs only the docs and playbook guards (tests/test_docs.py, tests/test_playbook.py) instead of
# the whole of scripts/check.sh. Anything else, or a diff it can't read, is "full".
set -euo pipefail
files="$(git diff --name-only "$1" "$2" 2>/dev/null)" || { echo full; exit 0; }
[ -n "$files" ] || { echo full; exit 0; }
if printf '%s\n' "$files" | grep -qvE '(\.md$|^docs/|^LICENSE$|^\.github/ISSUE_TEMPLATE/|^\.github/pull_request_template\.md$)'; then echo full; else echo docs; fi
