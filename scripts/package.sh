#!/usr/bin/env bash
# Build one .skill file per skill into dist/ (the Claude adapter: adapters/ai/claude/README.md).
# Each .skill is a zip holding the skill's folder, with everything its contract (skill.json) points to copied inside it
# at the same path it has in this repository, so the skill stands alone:
#   - the core/ paths in its "context" (project: paths belong to the project, not the package), and any in "package";
#   - the adapter files and folders in its "adapters";
#   - index.json and the repository's LICENSE.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
# Keep release binaries (dist/jpao-*) that the release workflow put here; rebuild only the skills.
mkdir -p dist && rm -f dist/*.skill
for d in skills/*/; do
  s="$(basename "$d")"
  tmp="$(mktemp -d)"
  cp -R "skills/$s" "$tmp/$s"
  python3 - "$s" "$tmp/$s" <<'PY'
import json, os, shutil, sys
sid, dest = sys.argv[1], sys.argv[2]
c = json.load(open(f"skills/{sid}/skill.json"))
paths = [p for p in c["context"] if p.startswith("core/")] + c.get("package", []) + c["adapters"] + ["index.json", "LICENSE"]
for p in paths:
    src, out = p.rstrip("/"), os.path.join(dest, p.rstrip("/"))
    if os.path.isdir(src): shutil.copytree(src, out, dirs_exist_ok=True, ignore=shutil.ignore_patterns(".DS_Store"))
    else: os.makedirs(os.path.dirname(out) or ".", exist_ok=True); shutil.copy2(src, out)
PY
  if [ "$s" = new-project ]; then
    cp BOOTSTRAP.md "$tmp/$s/"
    # The Linux build, for agents that set up a repository from the skill alone.
    if [ -f dist/jpao-linux-x86_64 ]; then cp dist/jpao-linux-x86_64 "$tmp/$s/jpao"; fi
  fi
  (cd "$tmp" && zip -qr "$ROOT/dist/$s.skill" "$s" -x '*/.DS_Store')
  rm -rf "$tmp"
  echo "dist/$s.skill"
done
