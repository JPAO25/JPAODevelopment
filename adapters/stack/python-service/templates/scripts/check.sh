#!/usr/bin/env bash
# The one check (core/validation.md): every test, the service's and the playbook's guards. CI runs exactly this.
set -euo pipefail
cd "$(dirname "$0")/.."
PYTHONPATH=src python3 -m unittest discover -s tests -t . "$@"
