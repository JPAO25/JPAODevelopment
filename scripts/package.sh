#!/usr/bin/env bash
# Build one .skill file (a zip with the skill's folder inside) per skill into dist/.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
for d in skills/*/; do
  s="$(basename "$d")"
  (cd skills && zip -qr "../dist/$s.skill" "$s" -x '*/.DS_Store')
  echo "dist/$s.skill"
done
