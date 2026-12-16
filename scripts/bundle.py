"""Build the reproducible offline CLI using only the standard library."""
import hashlib
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'dist/jpao.pyz'
out.parent.mkdir(parents=True, exist_ok=True)
resources = sorted((ROOT / 'scripts/portable').glob('*.py'))
resources.extend([ROOT / 'scripts/portable/workflow.yml', ROOT / 'skills/project-playbook/VERSION',
                  ROOT / 'LICENSE', ROOT / 'BOOTSTRAP.md'])
with zipfile.ZipFile(out, 'w') as archive:
    for src in resources:
        archive.writestr(zipfile.ZipInfo(src.name), src.read_bytes())
print(hashlib.sha256(out.read_bytes()).hexdigest(), out.name)
