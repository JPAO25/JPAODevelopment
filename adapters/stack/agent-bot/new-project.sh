#!/usr/bin/env bash
# Scaffold a new scheduled bot, write its SBOM, and run its checks (the new-project skill, agent-bot stack adapter).
#
#   ./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> [extra scaffold.mjs options]
#   <domain> is where the bot's own docs or contact page live; it's used in its user agent and README.
set -euo pipefail
[ $# -ge 5 ] || { sed -n '4,5p' "$0"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$1"; NAME="$2"; DOMAIN="$3"; OWNER="$4"; BOT="$5"; shift 5
node "$HERE/scaffold.mjs" "$T" --name "$NAME" --domain "$DOMAIN" --owner "$OWNER" --bot "$BOT" "$@"
cd "$T"
node scripts/sbom.mjs
git init -q -b main 2>/dev/null || git init -q
npm run check
echo
echo "Placeholders still to fill:"
grep -rno '{{[A-Z_]*}}' . --exclude-dir=.git --exclude-dir=.playbook --exclude-dir=tests --exclude-dir=templates --exclude=.playbook.json | sort -u || echo "  none"
