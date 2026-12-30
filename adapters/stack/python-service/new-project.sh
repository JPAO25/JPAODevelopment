#!/usr/bin/env bash
# Scaffold a new Python service, write its SBOM, and run its check (the new-project skill, python-service stack adapter).
# Needs Node 20+ to scaffold (the shared engine) and Python 3.11+ for the project itself.
#
#   ./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> [extra scaffold.mjs options]
set -euo pipefail
[ $# -ge 5 ] || { sed -n '5,6p' "$0"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$1"; NAME="$2"; DOMAIN="$3"; OWNER="$4"; BOT="$5"; shift 5
node "$HERE/scaffold.mjs" "$T" --name "$NAME" --domain "$DOMAIN" --owner "$OWNER" --bot "$BOT" "$@"
cd "$T"
python3 scripts/sbom.py
git init -q -b main 2>/dev/null || git init -q
bash scripts/check.sh
echo
echo "Placeholders still to fill:"
grep -rno '{{[A-Z_]*}}' . --exclude-dir=.git --exclude-dir=.playbook --exclude-dir=tests --exclude-dir=templates --exclude=.playbook.json | sort -u || echo "  none"
