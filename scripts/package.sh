#!/usr/bin/env bash
# Build one .skill file (a zip with the skill's folder inside, plus the repository's LICENSE) per skill into dist/.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
for d in skills/*/; do
  s="$(basename "$d")"
  (cd skills && zip -qr "../dist/$s.skill" "$s" -x '*/.DS_Store')
  tmp="$(mktemp -d)"; mkdir -p "$tmp/$s" && cp LICENSE "$tmp/$s/LICENSE" && (cd "$tmp" && zip -q "$OLDPWD/dist/$s.skill" "$s/LICENSE"); rm -rf "$tmp"
  echo "dist/$s.skill"
done
