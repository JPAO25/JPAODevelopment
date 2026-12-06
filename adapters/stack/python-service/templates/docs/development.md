# Development

- **The check:** `bash scripts/check.sh` runs every test. Run it before every push.
- **A new endpoint:** write its contract row in `docs/architecture/overview.md` first, put its rules in `src/service/logic.py` with tests, then wire it in `src/service/app.py` with a behaviour test for each error code.
- **A dependency:** an ADR or a tech-stack note first, pinned with `==` in `pyproject.toml`, then `python3 scripts/sbom.py` and commit `sbom.cdx.json`.
- **Run locally:** `PYTHONPATH=src python3 -m service 8000`.
