#!/usr/bin/env bash
# Scaffold a new project, build it, and run its checks (the new-project skill).
#
#   ./new-project.sh <target-dir> "<Project Name>" <domain> <github-owner> <bot-login> [extra scaffold.mjs options]
#   e.g. ./new-project.sh ~/Developer/acme "Acme" acme.app my-github-name acme-bot --data-path /data/items.json
set -euo pipefail
[ $# -ge 5 ] || { sed -n '4,5p' "$0"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$1"; NAME="$2"; DOMAIN="$3"; OWNER="$4"; BOT="$5"; shift 5
node "$HERE/scaffold.mjs" "$T" --name "$NAME" --domain "$DOMAIN" --owner "$OWNER" --bot "$BOT" "$@"
cd "$T"
node scripts/build.mjs
node scripts/sbom.mjs
git init -q -b main 2>/dev/null || git init -q
npm run check
echo
echo "Placeholders still to fill:"
grep -rno '{{[A-Z_]*}}' . --exclude-dir=.git --exclude-dir=.playbook --exclude-dir=tests --exclude-dir=templates --exclude=.playbook.json | sort -u || echo "  none"
