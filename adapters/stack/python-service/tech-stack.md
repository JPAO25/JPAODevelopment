# Python service: the stack

| Part | Choice | Why |
|---|---|---|
| Runtime | Python 3.11+, standard library only | Nothing to install or patch beyond Python; `tomllib` reads `pyproject.toml` |
| HTTP | A WSGI app (`src/service/app.py`) | Runs under any WSGI server in production and `wsgiref` locally |
| Rules | `src/service/logic.py`, pure functions | Validation, paging and limits tested without a server |
| Tests and guards | `unittest`, run by `scripts/check.sh` | No test framework to pin; the playbook's guards live beside the service's tests |
| Dependencies | Pinned with `==` in `pyproject.toml`, none at first | Every dependency is a decision; the SBOM lists each |
| Logs | The logging module, JSON per line, with the request ID | Searchable, no request bodies or secrets |

## The one check

`bash scripts/check.sh` runs every test under `tests/` through `scripts/run_tests.py`: the service's tests and the playbook's guards (the record, docs, workflows, engineering, SBOM, dependencies, risk register, quarantine). Each test has a time limit and fails by name, and quarantined tests are skipped until their entry expires. CI runs exactly that.

## Declined, and why

| Option | Why not |
|---|---|
| A web framework from the start | A dependency to pin and patch before there's a need; adopt one by ADR when an endpoint needs it |
| A separate test runner | `unittest` does what the guards need, with nothing to install |

## Interface docs

`docs/api/openapi.json` (OpenAPI 3.1) describes every interface: each route, tagged external or internal, and every outside host the code calls. `guard:openapi` keeps it matched to the code: it reads the routes from `src/service/app.py`'s syntax tree and fails on a route check it can't read; hosts the code builds at run time go in `OUTBOUND_HOSTS`. Read it locally with `node scripts/api-docs.mjs`, which serves Swagger UI from the `tools/api-docs/` lockfile on 127.0.0.1 only (install it once with `npm ci --prefix tools/api-docs --ignore-scripts`).
