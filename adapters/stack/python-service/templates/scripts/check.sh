#!/usr/bin/env bash
# The one check (core/validation.md): every test, the service's and the playbook's guards. CI runs exactly this.
set -euo pipefail
cd "$(dirname "$0")/.."
# Every test has a time limit and fails by name; quarantined tests are skipped until their entry expires.
PYTHONPATH=src python3 scripts/run_tests.py "$@"
